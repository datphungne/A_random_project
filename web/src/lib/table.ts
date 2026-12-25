/** Bảng dán từ Excel hoặc đọc từ tệp: mỗi dòng một hàng, ô ngăn bằng tab. */
import { unitHint } from "./intake";
import { csvToTabs } from "./office";

export const rowsOf = (raw: string) => csvToTabs(raw.normalize("NFC").replace(/\r/g, "")).split("\n").map((l) => l.split("\t").map((c) => c.replace(/\s+/g, " ").trim())).filter((r) => r.some(Boolean));

export interface Table<K extends string> { rows: ((key: K) => string)[]; unit: (key: K) => number }
/** Tìm dòng tiêu đề có đủ các cột bắt buộc; null nếu không nhận ra bảng nào. */
export function readTable<K extends string>(raw: string, rules: [K, RegExp][], required: K[]): Table<K> | null {
  const rows = rowsOf(raw);
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const at = new Map<K, number>();
    rows[i].forEach((c, k) => { const key = rules.find(([id, r]) => !at.has(id) && r.test(c))?.[0]; if (key) at.set(key, k); });
    if (!required.every((k) => at.has(k))) continue;
    return { rows: rows.slice(i + 1).map((r) => (key: K) => r[at.get(key) ?? -1] ?? ""), unit: (key) => unitHint(rows[i][at.get(key) ?? -1] ?? "") };
  }
  return null;
}
export function numberIn(text: string): number | null {
  const raw = /\d[\d.,]*/.exec(text)?.[0].replace(/[.,]$/, "");
  if (!raw) return null;
  const n = Number(/^\d{1,3}(?:[.,]\d{3})+$/.test(raw) ? raw.replace(/\D/g, "") : raw.replace(/\.(?=.*,)/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
/** Ngày kiểu 05/01/2027, 2027-01-05, hoặc số thứ tự ngày của Excel. */
export function dateIn(text: string): string | null {
  const vn = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(text), iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const day = iso ? iso[0] : vn ? `${vn[3]}-${vn[2].padStart(2, "0")}-${vn[1].padStart(2, "0")}` : /^[45]\d{4}(?:[.,]\d+)?$/.test(text) ? new Date(Date.UTC(1899, 11, 30) + parseInt(text, 10) * 86_400_000).toISOString().slice(0, 10) : null;
  // 31/02 bị Date tự đẩy sang tháng sau, nên so lại
  return day && !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day ? day : null;
}
