import type { Criterion } from "./extract";
import { currentVersion } from "./model";
import type { CompanyProfile, Data, FactKey, Tender } from "./model";
import { findRoutes, isAllMet, jointRange, score, scoreRule } from "./unlock";
import type { Company, Fact, Route, Scores } from "./unlock";

const SIMILAR = "largest_similar_contract";
const COMPANY_FIELDS = new Set(["no_failed_contract", "tax_done", "net_worth", "avg_revenue", "credit", "warranty", SIMILAR]);
export const isCompanyField = (field: string) => COMPANY_FIELDS.has(field);

/** Bước kiểm chéo chưa khớp và chưa có người đối chiếu: chưa được ghi Đạt. */
export const needsReview = (c: Criterion) => c.review === "differ" || c.review === "none";

/** Hợp đồng còn tính được theo mốc năm của hồ sơ. */
export const eligibleContracts = (company: CompanyProfile, c: Criterion) => company.contracts.filter((k) => !c.sinceYear || k.year >= c.sinceYear);

/** Chỉ hợp đồng được người dùng xác nhận là tương tự mới được tính. */
function similarContract(company: CompanyProfile, tender: Tender, c: Criterion): { fact?: Fact; verified: boolean } {
  const pool = eligibleContracts(company, c);
  const chosen = pool.filter((k) => tender.similar[k.id] === true);
  const top = (list: typeof pool) => Math.max(0, ...list.map((k) => k.value));
  const proven = top(chosen.filter((k) => k.verified));
  if (proven >= (c.value as number)) return { fact: proven, verified: true };
  if (pool.some((k) => tender.similar[k.id] === undefined)) return { verified: false };
  return { fact: top(chosen), verified: top(chosen) === proven };
}

export function toEngine(company: CompanyProfile, tender: Tender, criteria: Criterion[], isLead: boolean): Company {
  const entries = criteria.flatMap((c): [string, Fact | undefined, boolean][] => {
    if (c.field === SIMILAR) {
      const { fact, verified } = similarContract(company, tender, c);
      return [[c.field, fact, verified && !needsReview(c)]];
    }
    if (isCompanyField(c.field)) return [[c.field, company.facts[c.field as FactKey], company.verified.includes(c.field) && !needsReview(c)]];
    return [[c.field, isLead ? tender.answers[c.id] : false, !needsReview(c)]];
  });
  return { facts: Object.fromEntries(entries.filter(([, fact]) => fact !== undefined).map(([k, fact]) => [k, fact as Fact])),
    unverified: entries.filter(([, , verified]) => !verified).map(([k]) => k) };
}

export interface Bar { who: string; level: number }
/** pending: còn hợp đồng chưa được xác nhận là tương tự nên khoảng tỷ lệ chưa chắc */
export interface PartnerOption { partner: CompanyProfile; range: [number, number] | null; pending: boolean }
export type Outcome = "can" | "confirm" | "check" | "blocked";
export interface Evaluation {
  criteria: Criterion[];
  /** Điểm khi đi một mình và điểm theo phương án đang chọn */
  alone: Scores;
  scores: Scores;
  bars: Record<string, Bar[]>;
  partner: CompanyProfile | null;
  options: PartnerOption[];
  routes: Route[];
  tried: number;
  allMet: boolean;
  open: boolean;
  outcome: Outcome;
  /** Đối tác cần có tối thiểu, khi đi liên danh có thể giúp */
  wanted: { revenue: number; contract: number } | null;
}

const LEVEL = { met: 1, unclear: 0.62, blocked: 0.34 } as const;

function barsOf(c: Criterion, lead: Company, partner: Company | null, share: number, status: Scores[string]): Bar[] {
  const need = typeof c.value === "number" ? c.value : 0;
  const a = lead.facts[c.field];
  const b = partner?.facts[c.field];
  // Đã khai là đạt, chỉ chưa xem giấy: cột chạm vạch, để không trông thiếu hơn cột đang thiếu thật
  if (status === "unclear" && (a === true || (c.op === ">=" && typeof a === "number" && a >= need))) return [{ who: "", level: LEVEL.met }];
  if (c.op !== ">=" || need === 0 || typeof a !== "number" || status === "unclear") return [{ who: "", level: LEVEL[status] }];
  if (c.jv === "total") return [{ who: "", level: (a + (typeof b === "number" ? b : 0)) / need }];
  if (!partner) return [{ who: "", level: a / need }];
  const part = c.jv === "each_share" ? share / 100 : 1;
  const rest = c.jv === "each_share" ? 1 - share / 100 : 1;
  return [{ who: "Mình", level: a / (need * part) }, { who: "Đối tác", level: (typeof b === "number" ? b : 0) / (need * rest) }];
}

function wantedPartner(criteria: Criterion[], alone: Scores, lead: Company): Evaluation["wanted"] {
  const get = (field: string) => criteria.find((c) => c.field === field);
  const revenue = get("avg_revenue"), contract = get(SIMILAR);
  const a = (c?: Criterion) => (c && typeof lead.facts[c.field] === "number" ? (lead.facts[c.field] as number) : 0);
  const helps = criteria.filter((c) => alone[c.id] === "blocked").every((c) => c === revenue || c === contract);
  if (!helps || !criteria.some((c) => alone[c.id] === "blocked")) return null;
  const need = contract ? (contract.value as number) : 0;
  const share = need ? Math.min(99, Math.floor((a(contract) / need) * 100)) : 99;
  if (share < 1) return null;
  return { revenue: revenue ? Math.max(0, (revenue.value as number) - a(revenue)) : 0, contract: alone[SIMILAR] === "blocked" ? need * (1 - share / 100) : need * 0.01 };
}

export function evaluate(data: Data, tender: Tender): Evaluation {
  const criteria = currentVersion(tender).criteria.map((c) => ({ ...c, canAsk: Boolean(tender.askReasons[c.id]?.trim()) && !["rejected", "silent"].includes(tender.asks[c.id]?.status ?? "") }));
  const lead = toEngine(data.company, tender, criteria, true);
  const partners = data.partners.map((p) => ({ id: p.id, company: toEngine(p, tender, criteria, false) }));
  const partner = data.partners.find((p) => p.id === tender.partnerId) ?? null;
  const joint = partners.find((p) => p.id === partner?.id)?.company ?? null;
  const s = tender.share / 100;
  const alone = score(criteria, [lead]);
  const scores = joint ? score(criteria, [lead, joint], [s, 1 - s]) : alone;
  const allMet = criteria.length > 0 && isAllMet(scores);
  const open = allMet && tender.confirmedAt !== null;
  const { routes, tried } = findRoutes(criteria, lead, partners);
  const outcome: Outcome = open ? "can" : allMet ? "confirm" : Object.values(alone).includes("blocked") ? "blocked" : "check";
  return { criteria, alone, scores, partner, allMet, open, outcome, routes, tried, wanted: wantedPartner(criteria, alone, lead),
    options: data.partners.map((p, i) => ({ partner: p, range: jointRange(criteria, lead, partners[i].company),
      pending: criteria.some((c) => c.field === SIMILAR && scoreRule(c, [lead, partners[i].company], [0.5, 0.5]) === "unclear") })),
    bars: Object.fromEntries(criteria.map((c) => [c.id, barsOf(c, lead, joint, tender.share, scores[c.id])])) };
}

/** Gợi ý theo từ chung; người dùng vẫn là người xác nhận. */
export function looksSimilar(contractNature: string, required?: string): boolean {
  if (!required) return false;
  const words = (t: string) => new Set(t.toLowerCase().normalize("NFC").split(/[^\p{L}]+/u).filter((w) => w.length > 2));
  const stop = new Set(["cung", "cấp", "hoặc", "các", "của"]);
  const need = words(required);
  return [...words(contractNature)].filter((w) => need.has(w) && !stop.has(w)).length >= 2;
}
