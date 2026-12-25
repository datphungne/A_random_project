import { normalize } from "./extract";

export interface Passage { page: number; text: string; score: number }
const STOP = new Set("là và của các có được cho trong với theo thì này đó khi hay hoặc nào gì bao nhiêu phải không những một về tại từ đến bị ra sao mình tôi gói thầu".split(" "));
/** Hồ sơ viết tắt còn người hỏi viết đủ, nên đưa về một dạng. */
const words = (t: string) => canonical(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Từ đơn và cặp từ liền nhau, vì nghĩa tiếng Việt thường nằm ở cặp. */
const terms = (t: string) => { const w = words(t); return [...w.filter((x) => !STOP.has(x) && x.length > 1), ...w.slice(1).map((x, i) => `${w[i]} ${x}`).filter((p) => p.split(" ").every((x) => !STOP.has(x)))]; };
const SIZE = 340;
/** Người hỏi thường cần con số cụ thể, không cần dòng trống của biểu mẫu. */
const weigh = (t: string) => (/\d[\d.,]* ?(?:ngày|tháng|năm|giờ|VND|đồng|%)/i.test(t) ? 1.5 : 1) * (/_{2,}|\[ ?ghi/i.test(t) ? 0.4 : 1);

/** Đoạn nêu thẳng "điều cần tìm: ..." hoặc "điều cần tìm là ..." đáng tin hơn đoạn chỉ nhắc tới. */
const states = (keys: string[]) => new RegExp(`${keys.join("[^\\p{L}\\p{N}]+(?:\\p{L}+[^\\p{L}\\p{N}]+){0,2}?")}[^.;:]{0,12}?(?::| là )`, "iu");
const canonical = (t: string) => t.toLowerCase().normalize("NFC").replace(/hồ sơ dự thầu/g, "hsdt").replace(/hồ sơ mời thầu/g, "hsmt");

function split(page: string): string[] {
  const out: string[] = [];
  for (const s of normalize(page).split(/(?<=[.;:]) /)) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + s.length < SIZE) out[out.length - 1] = `${last} ${s}`; else out.push(s);
  }
  return out.filter((s) => s.length > 30);
}

export interface Index { passages: { page: number; text: string; count: Map<string, number>; size: number }[]; df: Map<string, number>; avg: number }
export function buildIndex(pages: string[]): Index {
  const passages = pages.flatMap((p, i) => split(p.trimStart().replace(new RegExp(`^${i + 1}\\s+`), "")).map((text) => {
    const list = terms(text), count = new Map<string, number>();
    for (const t of list) count.set(t, (count.get(t) ?? 0) + 1);
    return { page: i + 1, text, count, size: list.length };
  }));
  const df = new Map<string, number>();
  for (const p of passages) for (const t of p.count.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  return { passages, df, avg: passages.reduce((s, p) => s + p.size, 0) / (passages.length || 1) };
}

/** BM25. Không đoạn nào chứa ít nhất một nửa từ khóa thì trả về rỗng thay vì đoán. */
export function search(index: Index, question: string, limit = 3): Passage[] {
  const q = [...new Set(terms(question))];
  const single = q.filter((t) => !t.includes(" "));
  if (!single.length) return [];
  const stated = states(single);
  const n = index.passages.length;
  /** Bỏ phần đứng trước câu cần đọc, giữ nguyên văn phần còn lại. */
  const focus = (text: string) => {
    const at = stated.exec(canonical(text));
    if (!at || canonical(text).length !== text.length) return text;
    const before = text.slice(0, at.index);
    return text.slice(Math.max(...[" - ", "; ", ". "].map((s) => { const i = before.lastIndexOf(s); return i < 0 ? 0 : i + s.length; }))).replace(/^- /, "");
  };
  return index.passages.filter((p) => single.filter((t) => p.count.has(t)).length * 2 >= single.length)
    .map((p) => ({ page: p.page, text: focus(p.text), score: weigh(p.text) * (stated.test(canonical(p.text)) ? 2 : 1) * q.reduce((s, t) => {
      const f = p.count.get(t) ?? 0, d = index.df.get(t) ?? 0;
      return f ? s + Math.log(1 + (n - d + 0.5) / (d + 0.5)) * ((f * 2.2) / (f + 1.2 * (0.25 + (0.75 * p.size) / index.avg))) : s;
    }, 0) })).sort((a, b) => b.score - a.score).slice(0, limit);
}
