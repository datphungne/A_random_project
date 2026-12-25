import { quoteMatches } from "../extract";
import type { Criterion } from "../extract";

/** Bước kiểm chéo khi chưa có máy chủ: câu trích phải có thật trên đúng trang, con số phải nằm trong câu trích. */
export function confirmByRule(pages: string[], criteria: Criterion[], ocrPages: number[] = []): Criterion[] {
  return criteria.map((c): Criterion => {
    const set = (review: Criterion["review"], reviewNote: string): Criterion => ({ ...c, review, reviewNote });
    if (c.page !== null && ocrPages.includes(c.page)) return set("none", "Chữ nhận dạng từ ảnh nên có thể sai.");
    if (!quoteMatches(pages, c.page, c.quote)) return set("none", "Câu trích chưa khớp với trang gốc.");
    if (c.op === ">=" && typeof c.value === "number" && !(c.quote.match(/\d[\d.,]*/g) ?? []).some((x) => x.replace(/\D/g, "") === String(c.value))) return set("differ", "Con số không nằm trong câu trích.");
    return { ...c, review: "agree" };
  });
}
