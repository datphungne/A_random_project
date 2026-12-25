import type { Evaluation } from "./evaluate";
import { isCompanyField } from "./evaluate";
import { crewIssues } from "./crew";
import { showDate } from "./dates";
import { total } from "./items";
import type { CompanyProfile, Data, Guarantee, Tender } from "./model";
import { numberToWords, wordsToNumber } from "./words";

/** fatal: có thể khiến hồ sơ bị loại ngay; fix: còn bổ sung được nhưng nên xong trước khi nộp. */
export type Level = "fatal" | "fix" | "ok";
export interface Check { id: string; level: Level; title: string; detail: string; /** Chỉ là chưa điền, chưa phải sai */ blank?: boolean }
export const blankGuarantee = (): Guarantee => ({ amount: null, words: "", beneficiary: "", bidder: "", validUntil: null, needAmount: null, needUntil: null });

const same = (a: string, b: string) => { const n = (t: string) => t.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); return n(a) === n(b); };
const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đồng`;
export const missingPapers = (company: CompanyProfile, today: string) => ({
  noFile: company.contracts.filter((k) => !company.docs.some((d) => d.target === k.id)).map((k) => k.name || "Hợp đồng chưa đặt tên"),
  expired: company.docs.filter((d) => d.expires && d.expires < today),
});

function guaranteeChecks(tender: Tender, names: string[]): Check[] {
  const g = tender.guarantee ?? blankGuarantee();
  const make = (id: string, title: string, bad: string | null, ok = "Khớp"): Check => ({ id, title, level: bad ? "fatal" : "ok", detail: bad ?? ok, blank: bad !== null && /^Chưa nhập/.test(bad) });
  if (g.amount === null) return [make("g-amount", "Bảo lãnh dự thầu", "Chưa nhập số tiền trên bảo lãnh.")];
  const read = wordsToNumber(g.words);
  return [
    make("g-words", "Số tiền bằng số và bằng chữ", !g.words.trim() ? "Chưa nhập phần chữ." : read === null ? "Không đọc được phần chữ, hãy kiểm tra chính tả."
      : read !== g.amount ? `Phần số là ${vnd(g.amount)} nhưng phần chữ đọc ra ${vnd(read)}. Phần chữ đúng: “${numberToWords(g.amount)}”.` : null),
    make("g-need", "Mức bảo lãnh", g.needAmount === null ? "Chưa nhập mức hồ sơ yêu cầu." : g.amount < g.needAmount ? `Thiếu ${vnd(g.needAmount - g.amount)} so với yêu cầu.` : null, "Đủ mức"),
    make("g-until", "Hiệu lực bảo lãnh", !g.validUntil || !g.needUntil ? "Chưa nhập ngày hiệu lực hoặc ngày hồ sơ yêu cầu." : g.validUntil < g.needUntil ? `Hết hiệu lực ngày ${showDate(g.validUntil)}, trong khi hồ sơ đòi tới ${showDate(g.needUntil)}.` : null, "Đủ thời hạn"),
    make("g-buyer", "Đơn vị thụ hưởng", !tender.buyer.trim() ? "Chưa nhập tên bên mời thầu ở bước Soạn hồ sơ." : !same(g.beneficiary, tender.buyer) ? `Bảo lãnh ghi “${g.beneficiary || "trống"}”, bên mời thầu là “${tender.buyer}”.` : null),
    make("g-bidder", "Tên nhà thầu trên bảo lãnh", !g.bidder.trim() ? "Chưa nhập tên nhà thầu." : !names.some((n) => same(g.bidder, n)) ? `Bảo lãnh ghi “${g.bidder}”, không khớp với ${names.map((n) => `“${n}”`).join(" hoặc ")}.` : null),
  ];
}

export function preflight(data: Data, tender: Tender, e: Evaluation, today: string): Check[] {
  const team = e.partner ? [data.company, e.partner] : [data.company];
  // Liên danh có thể ghi tên liên danh, hoặc từng thành viên tùy hồ sơ
  const names = e.partner ? [`Liên danh ${data.company.name} và ${e.partner.name}`, ...team.map((c) => c.name)] : [data.company.name];
  const out: Check[] = [
    { id: "met", blank: !e.open, title: "Điều kiện dự thầu", level: e.open ? "ok" : "fatal", detail: e.open ? "Đủ và đã chốt phương án" : e.allMet ? "Đủ điều kiện nhưng chưa chốt phương án." : "Còn điều kiện chưa đạt." },
    { id: "price", blank: !tender.price, title: "Giá dự thầu", level: tender.price && tender.value && tender.price <= tender.value ? "ok" : tender.price && !tender.value ? "fix" : "fatal",
      detail: !tender.price ? "Chưa nhập giá dự thầu." : !tender.value ? "Chưa có giá gói thầu để so." : tender.price > tender.value ? `Vượt giá gói thầu ${vnd(tender.price - tender.value)}.` : "Không vượt giá gói thầu" },
    ...guaranteeChecks(tender, names),
  ];
  if (e.partner) out.push({ id: "jv", title: "Thỏa thuận liên danh", level: tender.signed.includes("jv") ? "ok" : "fatal", blank: !tender.signed.includes("jv"), detail: tender.signed.includes("jv") ? "Đã ký" : "Chưa đánh dấu đã ký." });
  out.push({ id: "letter", title: "Đơn dự thầu", level: tender.signed.includes("bid") ? "ok" : "fatal", blank: !tender.signed.includes("bid"), detail: tender.signed.includes("bid") ? "Đã ký" : "Chưa đánh dấu đã ký." });
  if (tender.crew.length) {
    const issues = crewIssues(data, tender, today);
    out.push({ id: "crew", title: "Nhân sự chủ chốt", level: issues.length ? "fix" : "ok", detail: issues.map((i) => i.text).join(" ") || "Không trùng gói khác, chứng chỉ còn hạn" });
  }
  if (tender.items.length && tender.price) {
    const sum = total(tender.items);
    out.push({ id: "items", title: "Bảng giá và giá dự thầu", level: sum === tender.price ? "ok" : "fatal", detail: sum === tender.price ? "Khớp nhau" : `Bảng giá cộng ra ${vnd(sum)}, đơn dự thầu ghi ${vnd(tender.price)}.` });
  }
  for (const c of team) {
    const { noFile, expired } = missingPapers(c, tender.closing ?? today);
    const used = e.criteria.filter((x) => isCompanyField(x.field) && x.field !== "largest_similar_contract" && !c.docs.some((d) => d.target === x.field)).map((x) => x.name.toLowerCase());
    const lack = [...used, ...noFile];
    out.push({ id: `docs-${c.id}`, title: `Bản gốc của ${c.name}`, level: lack.length ? "fix" : "ok", detail: lack.length ? `Chưa đính ${lack.length} tệp: ${lack.join(", ")}.` : "Đã đính đủ" });
    if (expired.length) out.push({ id: `exp-${c.id}`, title: `Giấy tờ hết hạn của ${c.name}`, level: "fix", detail: expired.map((d) => `${d.name} (${showDate(d.expires!)})`).join(", ") });
  }
  return out;
}
/** Nơi sửa, nếu không nằm ngay trên màn soát. */
export function fixAt(c: Check, tender: Tender): { label: string; href: string } | null {
  if (c.level === "ok") return null;
  if (c.id === "met") return { label: "Về bước xét", href: `/tender?id=${tender.id}` };
  if (["price", "crew", "items"].includes(c.id) || (c.id === "g-buyer" && !tender.buyer.trim())) return { label: "Về bước soạn", href: `/tender?id=${tender.id}&step=draft` };
  return /^(docs|exp)-/.test(c.id) ? { label: "Mở kho năng lực", href: "/vault" } : null;
}
/** Tách ô chưa điền khỏi chỗ sai thật: cả hai đều chặn nộp nhưng người dùng cần nghe khác nhau. */
export const blockers = (checks: Check[]) => {
  const fatal = checks.filter((c) => c.level === "fatal");
  return { wrong: fatal.filter((c) => !c.blank), blank: fatal.filter((c) => c.blank) };
};
export const blockerText = (checks: Check[]) => {
  const { wrong, blank } = blockers(checks);
  return wrong.length ? `${wrong.length} lỗi có thể bị loại` : blank.length ? `Còn ${blank.length} mục phải xong` : "Không còn lỗi khiến bị loại";
};
export const canSubmit = (checks: Check[]) => !checks.some((c) => c.level === "fatal");
