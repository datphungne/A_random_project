import { z } from "./zod";

const Fact = z.union([z.boolean(), z.number(), z.array(z.string())]);
export const CriterionSchema = z.object({
  id: z.string(), field: z.string(), name: z.string(), op: z.enum(["true", ">=", ">", "in"]), value: Fact,
  jv: z.enum(["total", "each", "each_share"]), page: z.number().nullable(), quote: z.string(),
  /** agree: bước kiểm chéo khớp; person: người dùng đã đối chiếu; differ, none: chưa được ghi Đạt */
  review: z.enum(["agree", "person", "differ", "none"]).optional(), reviewNote: z.string().optional(),
  canAsk: z.boolean().optional(), nature: z.string().optional(), sinceYear: z.number().optional(),
});
const ContractSchema = z.object({ id: z.string(), name: z.string(), nature: z.string(), value: z.number(), year: z.number(), verified: z.boolean() });
/** Tệp gốc nằm trong IndexedDB; ở đây chỉ giữ thông tin. target: mã số liệu, mã hợp đồng, hoặc "other". */
const DocSchema = z.object({ id: z.string(), target: z.string(), name: z.string(), fileId: z.string(), type: z.string(), expires: z.string().nullable(), addedAt: z.string() });
const PersonSchema = z.object({ id: z.string(), name: z.string(), job: z.string(), certificate: z.string(), expires: z.string().nullable(), years: z.number() });
const GearSchema = z.object({ id: z.string(), name: z.string(), count: z.number(), owned: z.boolean() });
const ProductSchema = z.object({ id: z.string(), name: z.string(), spec: z.string(), unit: z.string(), price: z.number().nullable() });
export const CompanySchema = z.object({
  id: z.string(), name: z.string(),
  facts: z.object({ no_failed_contract: z.boolean(), tax_done: z.boolean(), warranty: z.boolean(), net_worth: z.number(), avg_revenue: z.number(), credit: z.number() }).partial(),
  verified: z.array(z.string()), contracts: z.array(ContractSchema),
  docs: z.array(DocSchema).default([]), taxCode: z.string().default(""), address: z.string().default(""), representative: z.string().default(""),
  people: z.array(PersonSchema).default([]), gear: z.array(GearSchema).default([]), products: z.array(ProductSchema).default([]),
});
const VersionSchema = z.object({ id: z.string(), label: z.string(), at: z.string(), criteria: z.array(CriterionSchema) });
export const ASK_STATUSES = ["draft", "pending", "approved", "sent", "accepted", "rejected", "silent"] as const;
const AskSchema = z.object({ status: z.enum(ASK_STATUSES), at: z.string() });
const GuaranteeSchema = z.object({
  amount: z.number().nullable(), words: z.string(), beneficiary: z.string(), bidder: z.string(), validUntil: z.string().nullable(),
  needAmount: z.number().nullable(), needUntil: z.string().nullable(),
});
const ItemSchema = z.object({ id: z.string(), name: z.string(), unit: z.string(), qty: z.number(), productId: z.string().nullable(), price: z.number().nullable() });
export const SourceSchema = z.object({ page: z.number(), text: z.string() });
const TurnSchema = z.object({ id: z.string(), question: z.string(), text: z.string(), sources: z.array(SourceSchema), at: z.string() });
/** Tin mời thầu người dùng nhập từ tệp. Trống doanh thu hoặc hợp đồng nghĩa là tin không ghi. */
export const LeadSchema = z.object({ id: z.string(), name: z.string(), buyer: z.string(), kind: z.enum(["goods", "works", "non_consulting", "consulting", "unknown"]), nature: z.string(), value: z.number().nullable(), closing: z.string().nullable(), revenue: z.number().nullable(), contract: z.number().nullable() });
export const ROLES = ["staff", "director", "viewer"] as const;
const MemberSchema = z.object({ id: z.string(), name: z.string(), email: z.string(), role: z.enum(ROLES), state: z.enum(["invited", "active"]) });
const TenderSchema = z.object({
  id: z.string(), name: z.string(), kind: z.enum(["goods", "works", "non_consulting", "consulting", "unknown"]),
  closing: z.string().nullable(), value: z.number().nullable(), fileId: z.string().nullable(), pageCount: z.number(),
  versions: z.array(VersionSchema).min(1),
  answers: z.record(z.string(), z.boolean()), similar: z.record(z.string(), z.boolean()),
  askReasons: z.record(z.string(), z.string()), letters: z.record(z.string(), z.string()),
  partnerId: z.string().nullable(), share: z.number(), confirmedAt: z.string().nullable(),
  log: z.array(z.object({ at: z.string(), text: z.string() })),
  asks: z.record(z.string(), AskSchema).default({}), buyer: z.string().default(""), meeting: z.string().default(""), price: z.number().nullable().default(null),
  guarantee: GuaranteeSchema.nullable().default(null), signed: z.array(z.string()).default([]),
  submittedAt: z.string().nullable().default(null), result: z.enum(["won", "lost"]).nullable().default(null),
  crew: z.array(z.string()).default([]), items: z.array(ItemSchema).default([]), chat: z.array(TurnSchema).default([]),
  /** Mã lượt đọc trên máy chủ; trống thì hỏi đáp tìm ngay trong trình duyệt */
  analysisId: z.string().nullable().default(null),
});
export const DataSchema = z.object({ company: CompanySchema, partners: z.array(CompanySchema), tenders: z.array(TenderSchema), sample: z.boolean(),
  role: z.enum(ROLES).default("staff"), plan: z.enum(["free", "pro", "business"]).default("free"), credits: z.number().default(0), used: z.number().default(0),
  watch: z.object({ words: z.string(), maxValue: z.number().nullable() }).default({ words: "", maxValue: null }), hiddenLeads: z.array(z.string()).default([]),
  leads: z.array(LeadSchema).default([]), weekly: z.number().int().min(1).max(20).default(5), members: z.array(MemberSchema).default([]), publicAbroad: z.boolean().default(true),
});

export type Person = z.infer<typeof PersonSchema>;
export type Gear = z.infer<typeof GearSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type Turn = z.infer<typeof TurnSchema>;
export type StoredLead = z.infer<typeof LeadSchema>;
export type Role = (typeof ROLES)[number];
export type Member = z.infer<typeof MemberSchema>;
export type Contract = z.infer<typeof ContractSchema>;
export type CompanyProfile = z.infer<typeof CompanySchema>;
export type CompanyDoc = z.infer<typeof DocSchema>;
export type AskStatus = (typeof ASK_STATUSES)[number];
export type Guarantee = z.infer<typeof GuaranteeSchema>;
export type FactKey = keyof CompanyProfile["facts"];
export type Version = z.infer<typeof VersionSchema>;
export type Tender = z.infer<typeof TenderSchema>;
export type Data = z.infer<typeof DataSchema>;

export const newId = () => crypto.randomUUID().slice(0, 8);
export const blankCompany = (id: string, name: string): CompanyProfile => ({ id, name, facts: {}, verified: [], contracts: [], docs: [], taxCode: "", address: "", representative: "", people: [], gear: [], products: [] });
export const currentVersion = (t: Tender): Version => t.versions[t.versions.length - 1];
export const KIND_LABEL: Record<Tender["kind"], string> = { goods: "Hàng hóa", works: "Xây lắp", non_consulting: "Phi tư vấn", consulting: "Tư vấn", unknown: "Chưa rõ loại" };
