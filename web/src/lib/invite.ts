import { z } from "./zod";
import { CriterionSchema, blankCompany } from "./model";
import type { CompanyProfile, Data, Tender } from "./model";
import { currentVersion } from "./model";

/** Lời mời và lời đáp nằm trọn trong phần sau dấu # của link, nên không đi qua máy chủ nào. */
const RequestSchema = z.object({ v: z.literal(1), kind: z.literal("ask"), tenderId: z.string(), tender: z.string().max(400), from: z.string().max(200), closing: z.string().nullable(), criteria: z.array(CriterionSchema.pick({ field: true, name: true, op: true, value: true, jv: true })).max(40) });
const Money = z.number().min(-1e15).max(1e15);
const ReplySchema = z.object({ v: z.literal(1), kind: z.literal("reply"), tenderId: z.string(), tender: z.string().max(400), company: z.object({
  name: z.string().trim().min(1).max(200), taxCode: z.string().max(40), representative: z.string().max(120), address: z.string().max(300),
  facts: z.object({ no_failed_contract: z.boolean(), tax_done: z.boolean(), warranty: z.boolean(), net_worth: Money, avg_revenue: Money, credit: Money }).partial(),
  contracts: z.array(z.object({ id: z.string().max(40), name: z.string().max(300), nature: z.string().max(300), value: Money, year: z.number().int().min(1950).max(2200) })).max(40) }) });
export type InviteRequest = z.infer<typeof RequestSchema>;
export type InviteReply = z.infer<typeof ReplySchema>;

const pack = (value: unknown) => {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
/** null nếu link hỏng hoặc bị sửa sai khuôn. */
export function readInvite(hash: string): InviteRequest | InviteReply | null {
  try {
    const raw = atob(hash.replace(/^#/, "").replace(/-/g, "+").replace(/_/g, "/"));
    return z.union([RequestSchema, ReplySchema]).parse(JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))));
  } catch { return null; }
}
export const inviteHash = (data: Data, t: Tender) => pack({ v: 1, kind: "ask", tenderId: t.id, tender: t.name, from: data.company.name, closing: t.closing,
  criteria: currentVersion(t).criteria.map(({ field, name, op, value, jv }) => ({ field, name, op, value, jv })) } satisfies InviteRequest);
export const replyHash = (r: InviteRequest, c: CompanyProfile) => pack({ v: 1, kind: "reply", tenderId: r.tenderId, tender: r.tender, company: { name: c.name, taxCode: c.taxCode, representative: c.representative, address: c.address, facts: c.facts,
  contracts: c.contracts.map(({ id, name, nature, value, year }) => ({ id, name, nature, value, year })) } } satisfies InviteReply);

/** Số liệu đối tác tự khai luôn ở trạng thái chưa thấy bản gốc, và mã hợp đồng được đặt lại để không trùng. */
export function acceptReply(data: Data, reply: InviteReply, id: string): Data {
  const { contracts, ...info } = reply.company;
  const partner: CompanyProfile = { ...blankCompany(id, info.name), ...info, contracts: contracts.map((k, i) => ({ ...k, id: `${id}-${i}`, verified: false })) };
  return { ...data, partners: [...data.partners, partner], tenders: data.tenders.map((t) => (t.id === reply.tenderId && !t.submittedAt
    ? { ...t, partnerId: id, confirmedAt: null, log: [...t.log, { at: new Date().toISOString(), text: `Nhận năng lực của ${info.name} qua link mời.` }] } : t)) };
}
