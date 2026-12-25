import { eligibleContracts, evaluate, isCompanyField, needsReview } from "./evaluate";
import type { Evaluation } from "./evaluate";
import type { Criterion } from "./extract";
import { money } from "./format";
import type { CompanyProfile, Data, FactKey, Tender } from "./model";
import type { RouteAction } from "./unlock";

const SIMILAR = "largest_similar_contract";

/** Ai đang còn thiếu bằng chứng cho tiêu chí này, và thiếu kiểu gì. */
export function gapOf(c: Criterion, e: Evaluation, data: Data, tender: Tender): { company: CompanyProfile; kind: "undeclared" | "unverified" | "similar" | "source" } | null {
  if (needsReview(c)) return { company: data.company, kind: "source" };
  if (!isCompanyField(c.field)) return null;
  for (const company of e.partner ? [data.company, e.partner] : [data.company]) {
    if (c.field === SIMILAR) {
      const pool = eligibleContracts(company, c);
      if (pool.some((k) => tender.similar[k.id] === undefined || (tender.similar[k.id] && !k.verified))) return { company, kind: "similar" };
    } else if (company.facts[c.field as FactKey] === undefined) return { company, kind: "undeclared" };
    else if (!company.verified.includes(c.field)) return { company, kind: "unverified" };
  }
  return null;
}

/** Số tiền từng bên còn thiếu; rỗng nếu tiêu chí không tính bằng tiền. */
function missing(c: Criterion, e: Evaluation, data: Data, tender: Tender): { who: string; amount: number }[] {
  if (c.op !== ">=" || typeof c.value !== "number") return [];
  const bars = e.bars[c.id];
  const parts = bars.length < 2 ? [1] : c.jv === "each_share" ? [tender.share / 100, 1 - tender.share / 100] : [1, 1];
  const names = bars.length < 2 ? [""] : [data.company.name, e.partner?.name ?? "Đối tác"];
  // Làm tròn lên triệu đồng để không báo "thiếu 0 triệu"
  return bars.flatMap((b, i) => (b.level < 1 ? [{ who: names[i], amount: Math.ceil(((c.value as number) * parts[i] * (1 - b.level)) / 1e6 - 1e-6) * 1e6 }] : []));
}

/** Dòng ngắn dưới mỗi cột: nói thiếu gì, không chỉ nói vướng. */
export function pinNote(c: Criterion, e: Evaluation, data: Data, tender: Tender): string {
  const status = e.scores[c.id];
  if (status === "met") return "Đạt";
  if (status === "blocked") return missing(c, e, data, tender).map((m) => `${m.who ? `${m.who} t` : "T"}hiếu ${money(m.amount)}`).join(", ") || "Chưa đáp ứng";
  const gap = gapOf(c, e, data, tender);
  if (!gap) return "Chưa trả lời";
  return { undeclared: "Chưa khai", unverified: "Chưa xem giấy tờ", similar: "Chưa chọn hợp đồng", source: "Chưa đối chiếu nguồn" }[gap.kind];
}

/** Đang có bao nhiêu và cần bao nhiêu; rỗng nếu điều kiện không tính bằng tiền. */
export function figures(c: Criterion, e: Evaluation): string {
  if (c.op !== ">=" || typeof c.value !== "number") return "";
  const need = `cần ${money(c.value)}`, bars = e.bars[c.id];
  if (e.scores[c.id] === "unclear") return need.replace("c", "C");
  if (bars.length > 1) return `${need.replace("c", "C")}, chia theo phần việc`;
  return `Có ${money(Math.round((bars[0].level * c.value) / 1e6) * 1e6)}, ${need}`;
}

/** Những điều kiện mà liên danh sẽ bù, để thấy một việc gỡ được mấy chỗ thiếu. */
export const coveredByPartner = (e: Evaluation, asked: string[]) => e.criteria.filter((c) => e.alone[c.id] === "blocked" && !asked.includes(c.id)).map((c) => c.name.toLowerCase());

/** Ghép với đối tác này rồi vẫn thiếu gì, tính ở cách chia thiếu ít nhất. */
export function stillShort(data: Data, tender: Tender, partnerId: string): string[] {
  const tries = [10, 20, 30, 40, 50, 60, 70, 80, 90].map((share) => {
    const e = evaluate(data, { ...tender, partnerId, share });
    return e.criteria.filter((c) => e.scores[c.id] === "blocked").map((c) => c.name.toLowerCase());
  });
  return tries.reduce((a, b) => (b.length < a.length ? b : a));
}

/** Một câu ngắn dưới tiêu đề. Tên và số còn thiếu đã nằm ngay dưới từng cột nên không nhắc lại. */
export function summary(e: Evaluation): string {
  const total = e.criteria.length;
  const count = (status: string) => e.criteria.filter((c) => e.scores[c.id] === status).length;
  if (!total) return "Gói này chưa có tiêu chí nào để chấm.";
  if (e.allMet) return `Đủ cả ${total} điều kiện năng lực.`;
  const [short, unclear] = [count("blocked"), count("unclear")];
  if (!short) return `Còn ${unclear} điều kiện cần kiểm tra.`;
  return `Thiếu ${short} trong ${total} điều kiện${unclear ? `, ${unclear} điều cần kiểm tra` : ""}.`;
}

export function describeAction(a: RouteAction, e: Evaluation, data: Data): string {
  const c = e.criteria.find((x) => x.id === a.target), name = c?.name.toLowerCase();
  if (a.kind === "verify") return c && needsReview(c) ? `Đối chiếu trang gốc: ${name}` : `Kiểm tra giấy tờ: ${name}`;
  if (a.kind === "clarify") return `Đề nghị sửa yêu cầu ${name}`;
  return `Liên danh với ${data.partners.find((p) => p.id === a.target)?.name ?? "đối tác"}`;
}
