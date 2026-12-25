// Bộ quy tắc dùng chung cho máy chủ, đóng gói bằng `npm run build:rules` thành backend/rules/rules.mjs.
// Đọc một yêu cầu JSON từ stdin, trả một kết quả JSON ra stdout.
import { evaluate } from "./evaluate";
import { mask, unmask } from "./mask";
import { DataSchema } from "./model";
import type { AskStatus, Data, Tender } from "./model";
import { notices } from "./notices";
import { preflight } from "./preflight";
import { recheck } from "./recheck";

/** Đã qua bước giám đốc duyệt. */
const PASSED: AskStatus[] = ["approved", "sent", "accepted", "rejected", "silent"];
const passed = (t: Tender | undefined, id: string) => PASSED.includes(t?.asks[id]?.status ?? "draft");
const findTender = (data: Data, id: string) => { const t = data.tenders.find((x) => x.id === id); if (!t) throw new Error("Không có gói thầu này"); return t; };

const OPS = {
  /** Kiểm khuôn, chấm lại kết luận, và báo việc nào cần giám đốc, dòng nhật ký nào mới. */
  check({ data: raw, old: rawOld, now }: { data: unknown; old: unknown; now: string }) {
    const parsed = DataSchema.safeParse(raw);
    if (!parsed.success) return { error: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
    const old = rawOld ? DataSchema.parse(rawOld) : null;
    // Vai đang xem là của từng người, không lưu chung cho cả đội
    const data = { ...recheck(parsed.data, now), role: "staff" as const };
    const before = (id: string) => old?.tenders.find((t) => t.id === id);
    return {
      data,
      needsDirector: data.tenders.some((t) => Object.keys(t.asks).some((id) => passed(t, id) && (!passed(before(t.id), id) || before(t.id)?.letters[id] !== t.letters[id]))),
      log: [...data.tenders.flatMap((t) => { const known = new Set(before(t.id)?.log.map((l) => `${l.at}|${l.text}`)); return t.log.filter((l) => !known.has(`${l.at}|${l.text}`)).map((l) => `${t.name}: ${l.text}`); }),
        ...(old?.tenders.filter((o) => !data.tenders.some((t) => t.id === o.id)).map((o) => `Xóa gói ${o.name}.`) ?? [])],
    };
  },
  approve({ data: raw, tenderId, criterionId, now }: { data: unknown; tenderId: string; criterionId: string; now: string }) {
    const data = DataSchema.parse(raw), tender = findTender(data, tenderId);
    if (tender.asks[criterionId]?.status !== "pending") return { error: "Văn bản này không còn chờ duyệt." };
    const next: Tender = { ...tender, asks: { ...tender.asks, [criterionId]: { status: "approved", at: now } }, log: [...tender.log, { at: now, text: "Giám đốc duyệt văn bản hỏi bằng mã." }] };
    return { data: { ...data, tenders: data.tenders.map((t) => (t.id === tenderId ? next : t)) }, title: tender.name };
  },
  notices: ({ data, today }: { data: unknown; today: string }) => notices(DataSchema.parse(data), today),
  evaluate({ data: raw, tenderId, today }: { data: unknown; tenderId: string; today: string }) {
    const data = DataSchema.parse(raw), tender = findTender(data, tenderId), e = evaluate(data, tender);
    return { outcome: e.outcome, open: e.open, alone: e.alone, scores: e.scores, routes: e.routes, options: e.options.map((o) => ({ partnerId: o.partner.id, range: o.range, pending: o.pending })), checks: preflight(data, tender, e, today) };
  },
  mask: ({ text }: { text: string }) => mask(text),
  unmask: (masked: { text: string; map: Record<string, string> }) => ({ text: unmask(masked) }),
};
export type Request = { op: keyof typeof OPS } & Record<string, unknown>;
export const run = ({ op, ...input }: Request): unknown => (OPS[op] as (x: never) => unknown)(input as never);
