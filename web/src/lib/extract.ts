// Trích tiêu chí năng lực từ chữ trong hồ sơ theo mẫu, bằng quy tắc. Không gọi AI.
import type { Rule } from "./unlock";

export type FieldId = "no_failed_contract" | "tax_done" | "net_worth" | "avg_revenue" | "credit" | "largest_similar_contract" | "warranty";
export interface Criterion extends Rule {
  name: string;
  page: number | null;
  quote: string;
  /** Tính chất hợp đồng tương tự và mốc năm hoàn thành, nếu có */
  nature?: string;
  sinceYear?: number;
  review?: "agree" | "person" | "differ" | "none";
  reviewNote?: string;
}
export type TenderKind = "goods" | "works" | "non_consulting" | "consulting" | "unknown";
export interface Extraction {
  name: string | null;
  kind: TenderKind;
  criteria: Criterion[];
  /** Câu có yêu cầu bắt buộc trong phần đánh giá nhưng chưa gắn với tiêu chí nào */
  leftovers: { page: number; text: string }[];
  /** Các trang gần như không có chữ, nhiều khả năng là bản scan */
  scannedPages: number[];
}

const MIN_CHARS = 40;

/** Bỏ ký hiệu chú thích như (7) và khác biệt khoảng trắng; giữ nguyên chữ và số khác. */
export function normalize(text: string): string {
  return text.normalize("NFC").replace(/-\n/g, "-").replace(/\(\d{1,2}\)/g, " ").replace(/\s+/g, " ").replace(/\s+([.,;:])/g, "$1").trim();
}

/** Bỏ dấu mà giữ nguyên độ dài, để vị trí khớp vẫn chỉ đúng chỗ trong chữ gốc. */
const fold = (text: string) => [...text].map((c) => (c === "đ" ? "d" : c === "Đ" ? "D" : (c.normalize("NFD")[0] ?? c))).join("");
/** Chữ nhận dạng từ ảnh hay sai dấu nên so khớp không phân biệt dấu. */
const finder = (loose: boolean) => (pattern: RegExp, text: string) => (loose ? new RegExp(fold(pattern.source), pattern.flags).exec(fold(text)) : pattern.exec(text));

interface Detector {
  field: FieldId;
  name: string;
  op: Rule["op"];
  jv: Rule["jv"];
  pattern: RegExp;
}

const MONEY = "([\\d.]{5,}) ?(?:Đ?VND|đồng|VNĐ)";
const DETECTORS: Detector[] = [
  { field: "no_failed_contract", name: "Không bỏ dở hợp đồng", op: "true", jv: "each",
    pattern: /nhà thầu không có hợp đồng[^.]*?không hoàn thành do lỗi của nhà thầu/i },
  { field: "tax_done", name: "Đã nộp thuế", op: "true", jv: "each", pattern: /Đã thực hiện nghĩa vụ kê khai thuế,? nộp thuế[^.]*/i },
  { field: "net_worth", name: "Tài sản ròng dương", op: ">", jv: "each", pattern: /Giá trị tài sản ròng của nhà thầu[^.]*?phải dương/i },
  { field: "avg_revenue", name: "Doanh thu bình quân hằng năm", op: ">=", jv: "total",
    pattern: new RegExp(`Doanh thu bình quân hằng năm(?:(?!Doanh thu bình quân).){0,320}?tối thiểu là:? ?${MONEY}`, "i") },
  { field: "credit", name: "Nguồn lực tài chính cho gói thầu", op: ">=", jv: "total",
    pattern: new RegExp(`(?:tài sản có khả năng thanh khoản cao|yêu cầu về nguồn lực tài chính)(?:(?!Doanh thu bình quân).){0,420}?giá trị (?:tối thiểu )?là:? ?${MONEY}`, "i") },
  { field: "largest_similar_contract", name: "Hợp đồng tương tự", op: ">=", jv: "each_share",
    pattern: new RegExp(`(?:Có tính chất tương tự[^;]*; ?-? ?)?Có quy mô \\(giá trị\\) tối thiểu:? ?${MONEY}`, "i") },
  { field: "warranty", name: "Khả năng bảo hành, bảo trì", op: "true", jv: "total", pattern: /Nhà thầu phải chứng minh khả năng thực hiện nghĩa vụ bảo hành[^:.]*/i },
];

/** Đọc cột "nhà thầu liên danh" ngay sau yêu cầu trong bảng. */
function jointRule(tail: string, fallback: Rule["jv"]): Rule["jv"] {
  const match = /Phải thỏa mãn yêu cầu này (Không áp dụng|Phải thỏa mãn)/i.exec(tail);
  if (!match) return fallback;
  if (match[1].toLowerCase() !== "không áp dụng") return "total";
  return /tương đương với phần công việc/i.test(tail.slice(match.index, match.index + 160)) ? "each_share" : "each";
}

function tableSpan(pages: string[], loose: boolean): [number, number] | null {
  const find = finder(loose);
  const start = pages.findIndex((p) => find(/BẢNG TIÊU CHUẨN ĐÁNH GIÁ VỀ NĂNG LỰC/i, p) && find(loose ? /độc ?lập/i : /Nhà thầu liên danh/i, p));
  if (start < 0) return null;
  const notes = pages.findIndex((p, i) => i > start && find(/^(?:\d+ )?Ghi chú:/i, p));
  return [start, notes < 0 ? Math.min(start + 4, pages.length) : notes];
}

function findCriteria(pages: string[], [start, end]: [number, number], loose: boolean): Criterion[] {
  const find = finder(loose);
  const starts: number[] = [];
  let text = "";
  for (const page of pages.slice(start, end)) {
    starts.push(text.length);
    text += `${page} `;
  }
  const pageAt = (index: number) => start + starts.filter((s) => s <= index).length;
  return DETECTORS.flatMap((d): Criterion[] => {
    const match = find(d.pattern, text);
    if (!match) return [];
    const quote = text.slice(match.index, match.index + match[0].length).trim();
    const tail = text.slice(match.index + match[0].length, match.index + match[0].length + 900);
    const value = match[1] ? Number(match[1].replace(/\D/g, "")) : d.op === "true" ? true : 0;
    const similar = d.field === "largest_similar_contract";
    const kind = similar ? find(/Có tính chất tương tự:? ([^;]+);/i, quote) : null;
    const nature = kind ? quote.slice(kind.index + kind[0].length - kind[1].length - 1, kind.index + kind[0].length - 1) : undefined;
    const since = similar ? find(/từ ngày \d+ tháng \d+ năm (\d{4})/i, text.slice(Math.max(0, match.index - 420), match.index))?.[1] : undefined;
    return [{ id: d.field, field: d.field, name: d.name, op: d.op, value, // Chữ từ ảnh đã tách theo cột nên không dò được ô liên danh cùng hàng: dùng quy tắc của mẫu
      jv: loose ? d.jv : jointRule(tail, d.jv), page: pageAt(match.index), quote,
      ...(nature ? { nature } : {}), ...(since ? { sinceYear: Number(since) } : {}) }];
  });
}

function findLeftovers(pages: string[], span: [number, number], criteria: Criterion[]) {
  const stop = pages.findIndex((p, i) => i > span[1] && /^(?:\d+ )?(?:Phần|Chương) /i.test(p));
  const last = stop < 0 ? Math.min(span[1] + 25, pages.length) : stop;
  return pages.slice(span[1], last).flatMap((text, i) =>
    text.split(/(?<=[.;]) (?=[-A-ZĐÀ-Ỹ(])/).map((s) => s.trim())
      .filter((s) => s.length > 45 && s.length < 420 && /tối thiểu|không được|bị loại|không đạt/i.test(s) && !/[[\]_]/.test(s))
      .filter((s) => !/thông thường|trường hợp nhà thầu|được coi là|coi là|công thức|sử dụng tiêu chí|gian lận|được yêu cầu về/i.test(s))
      .filter((s) => !criteria.some((c) => c.quote.includes(s) || s.includes(c.quote)))
      .map((s) => ({ page: span[1] + i + 1, text: s.replace(/^-? ?/, "").replace(new RegExp(`^${span[1] + i + 1} (?:\\d{1,2} )?`), "") })));
}

function tenderKind(front: string): TenderKind {
  if (/PHI TƯ VẤN/i.test(front)) return "non_consulting";
  if (/XÂY LẮP/i.test(front)) return "works";
  if (/HÀNG HÓA/i.test(front)) return "goods";
  return /TƯ VẤN/i.test(front) ? "consulting" : "unknown";
}

/** loose: hồ sơ có trang nhận dạng từ ảnh */
export function extract(rawPages: string[], loose = false): Extraction {
  const pages = rawPages.map(normalize);
  const front = pages.slice(0, 3).join(" ");
  const name = /Tên gói thầu(?: \([^)]*\))?: ?(.{5,260}?) ?(?:Dự án|Tên dự án|Phát hành|Chủ đầu tư)/i.exec(front)?.[1] ?? null;
  const span = tableSpan(pages, loose);
  const criteria = span ? findCriteria(pages, span, loose) : [];
  return { name, kind: tenderKind(front), criteria, leftovers: span ? findLeftovers(pages, span, criteria) : [],
    scannedPages: pages.flatMap((p, i) => (p.length < MIN_CHARS ? [i + 1] : [])) };
}

/** Câu trích phải khớp nguyên văn với đúng trang (hoặc vắt sang trang sau). */
export function quoteMatches(rawPages: string[], page: number | null, quote: string): boolean {
  if (!page || !quote.trim() || page > rawPages.length) return false;
  const text = [rawPages[page - 1], rawPages[page] ?? ""].map(normalize).join(" ");
  return text.toLowerCase().includes(normalize(quote).toLowerCase());
}

export type ChangeKind = "same" | "changed" | "added" | "removed";
export interface Change { kind: ChangeKind; before?: Criterion; after?: Criterion }

const signature = (c: Criterion) => JSON.stringify([c.op, c.value, c.jv, normalize(c.quote).toLowerCase()]);

/** So hai phiên bản theo trường; chỉ dòng "changed"/"added" cần chấm lại. */
export function compareVersions(before: Criterion[], after: Criterion[]): Change[] {
  const kept = after.map((a): Change => {
    const b = before.find((x) => x.field === a.field);
    return b ? { kind: signature(b) === signature(a) ? "same" : "changed", before: b, after: a } : { kind: "added", after: a };
  });
  const removed = before.filter((b) => !after.some((a) => a.field === b.field)).map((b): Change => ({ kind: "removed", before: b }));
  return [...kept, ...removed];
}
