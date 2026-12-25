import list from "./precedents.json";

export interface Precedent { id: number; tender: string; context: string; rule: string; grounds: string; result: string; url: string }
export const PRECEDENTS: Precedent[] = list;

/** Dấu hiệu nên hỏi, suy từ 26 tiêu chí thật từng bị phản ánh. Người dùng vẫn là người quyết định có hỏi hay không. */
const SIGNS: { reason: string; test: RegExp }[] = [
  { reason: "Giới hạn theo công năng, trong khi kết cấu và cấp công trình tương đương", test: /công trình (?:văn hóa|tín ngưỡng|giáo dục|y tế|thể thao|trường học)/i },
  { reason: "Nêu tên nhãn hiệu hoặc hãng cụ thể", test: /\b(?:hãng|nhãn hiệu|model)\b(?! sản xuất)/i },
  { reason: "Đòi giấy phép bán hàng của hãng với hàng hóa thông dụng", test: /(?:giấy phép|giấy ủy quyền|thư ủy quyền) bán hàng/i },
  { reason: "Chỉ nhận một chuyên ngành hẹp", test: /(?:chuyên ngành|chỉ nhận)(?!.*(?:hoặc|liên quan|tương đương)).*(?:bảo hộ lao động|máy xây dựng|trắc địa)/i },
];
export const REASONS = [...SIGNS.map((s) => s.reason), "Mức yêu cầu có vẻ cao hơn quy mô gói thầu"];
export const suggestReason = (quote: string) => (/^không yêu cầu/i.test(quote.trim()) ? null : SIGNS.find((s) => s.test.test(quote))?.reason ?? null);

const STOP = new Set("phải trong hoặc các của được loại trên theo thuộc công trình thầu nhà".split(" "));
const words = (t: string) => new Set(t.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w)));
export function similarCases(quote: string, limit = 2): Precedent[] {
  const need = words(quote);
  const score = (p: Precedent) => { const has = words(p.rule); const hit = [...need].filter((w) => has.has(w)).length; return hit < 3 ? 0 : hit / Math.sqrt(need.size * has.size); };
  return PRECEDENTS.map((p) => ({ p, s: score(p) })).filter((x) => x.s >= 0.3).sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.p);
}
