import { money } from "./format";
import type { CompanyProfile, Contract, FactKey } from "./model";

/** Đọc hồ sơ năng lực hoặc bảng dán từ Excel thành số liệu công ty. Chỉ là đề xuất, người dùng xem lại rồi mới lưu. */
export type MoneyFact = Extract<FactKey, "avg_revenue" | "net_worth" | "credit">;
export type FoundContract = Pick<Contract, "name" | "nature" | "value" | "year">;
export interface Found { name: string; taxCode: string; address: string; representative: string; facts: Partial<Record<MoneyFact, number>>; /** Các năm đã lấy để tính doanh thu bình quân */ years: number[]; contracts: FoundContract[] }
export interface Intake { one: Found; many: Found[] }

const blank = (): Found => ({ name: "", taxCode: "", address: "", representative: "", facts: {}, years: [], contracts: [] });
const UNIT: Record<string, number> = { "tỷ": 1e9, "tỉ": 1e9, "triệu": 1e6, "tr": 1e6, "nghìn": 1e3, "ngàn": 1e3 };
export const unitHint = (t: string) => (/(?:tỷ|tỉ) đồng/i.test(t) ? 1e9 : /triệu đồng|trđ/i.test(t) ? 1e6 : 1);

function toNumber(raw: string, unit: number): number {
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(raw) && !(unit === 1e9 && /^\d+,\d{3}$/.test(raw))) return Number(raw.replace(/\D/g, ""));
  return Number(raw.replace(/\.(?=.*,)/g, "").replace(",", "."));
}
/** Các số tiền trong một đoạn. hint là đơn vị ghi ở tiêu đề cột hoặc cạnh nhãn. */
export function amounts(text: string, hint = 1): number[] {
  const clean = text.replace(/\d{1,2}[/-]\d{1,2}[/-]\d{4}/g, " ");
  return [...clean.matchAll(/(?<![\d.,/])([1-9]\d*(?:[.,]\d+)*|0[.,]\d+)(?:\s*(tỷ|tỉ|triệu|tr|nghìn|ngàn)(?![\p{L}]))?(?![\d/])/giu)].flatMap((m) => {
    const unit = m[2] ? UNIT[m[2].toLowerCase()] : 1;
    if (unit === 1 && /^(?:19|20)\d{2}$/.test(m[1])) return [];
    const raw = toNumber(m[1], m[2] ? unit : hint);
    // Tiêu đề ghi "triệu đồng" nhưng ô đã là số đồng thì giữ nguyên
    const scale = m[2] ? unit : hint === 1e6 && raw < 1e7 ? 1e6 : hint === 1e9 && raw < 1e5 ? 1e9 : 1;
    const value = Math.round(raw * scale);
    return value >= 1e6 && value < 1e14 ? [value] : [];
  });
}
const yearsIn = (t: string) => [...t.matchAll(/(?<!\d)(?:19|20)\d{2}(?!\d)/g)].map((m) => Number(m[0]));
/** Ô năm có thể là năm, ngày tháng, hoặc số thứ tự ngày của Excel. */
function yearOf(cell: string): number | null {
  const list = yearsIn(cell);
  if (list.length) return list[list.length - 1];
  return /^[34]\d{4}$|^5\d{4}$/.test(cell) ? new Date(Date.UTC(1899, 11, 30) + Number(cell) * 86_400_000).getUTCFullYear() : null;
}

type Column = "name" | "taxCode" | "address" | "representative" | MoneyFact;
const COMPANY_COLUMNS: [Column, RegExp][] = [["taxCode", /mã số (?:thuế|doanh nghiệp)|^mst/i], ["avg_revenue", /doanh thu/i], ["net_worth", /tài sản ròng|vốn chủ/i], ["credit", /nguồn lực|hạn mức|tín dụng/i], ["address", /địa chỉ|trụ sở/i], ["representative", /đại diện|giám đốc/i], ["name", /^(?:tên )?(?:công ty|đối tác|doanh nghiệp|nhà thầu|đơn vị)/i]];
const CONTRACT_COLUMNS: [keyof FoundContract | "skip", RegExp][] = [["skip", /^(?:stt|tt|số|mã)(?:\s|$)|chủ đầu tư|khách hàng/i], ["value", /giá trị|số tiền|^giá/i], ["year", /năm|ngày|thời gian|hoàn thành/i], ["nature", /tính chất|loại|lĩnh vực/i], ["name", /hợp đồng|gói thầu|dự án|công trình|nội dung|^tên/i]];
const TAX = /\d{10}(?:-\d{3})?(?!\d)/;

function columns<T extends string>(cells: string[], rules: [T, RegExp][]): Map<T, number> {
  const out = new Map<T, number>();
  cells.forEach((c, i) => { const key = rules.find(([, r]) => r.test(c))?.[0]; if (key && !out.has(key)) out.set(key, i); });
  return out;
}
const MONEY: MoneyFact[] = ["avg_revenue", "net_worth", "credit"];
/** Dòng tiêu đề không chứa số tiền; nếu có thì đó là dòng dữ liệu có nhãn. */
const isHeader = (cells: string[]) => cells.length > 1 && cells.every((c) => !amounts(c).length && !TAX.test(c));

function companyTable(rows: string[][], at: number): { list: Found[]; end: number } | null {
  const cols = columns(rows[at], COMPANY_COLUMNS);
  if (!isHeader(rows[at]) || !cols.has("name") || cols.size < 2) return null;
  const list: Found[] = [];
  let i = at + 1;
  for (; i < rows.length; i++) {
    const cell = (k: Column) => rows[i][cols.get(k) ?? -1] ?? "";
    if (rows[i].length < 2 || !cell("name")) break;
    const facts = Object.fromEntries(MONEY.flatMap((k) => { const v = amounts(cell(k), unitHint(rows[at][cols.get(k) ?? -1] ?? ""))[0]; return v ? [[k, v]] : []; }));
    // Excel làm rơi số 0 đầu của mã số thuế
    const tax = cell("taxCode").replace(/^(\d{9})$/, "0$1").match(TAX)?.[0] ?? "";
    list.push({ ...blank(), name: cell("name"), taxCode: tax, address: cell("address"), representative: cell("representative"), facts });
  }
  return list.length ? { list, end: i } : null;
}

function contractTable(rows: string[][], at: number, hint: number): { list: FoundContract[]; end: number } | null {
  const cols = columns(rows[at], CONTRACT_COLUMNS);
  if (!isHeader(rows[at]) || !cols.has("name") || !cols.has("value")) return null;
  const unit = unitHint(rows[at][cols.get("value")!]);
  const list: FoundContract[] = [];
  let i = at + 1;
  for (; i < rows.length; i++) {
    const cell = (k: keyof FoundContract) => rows[i][cols.get(k) ?? -1] ?? "";
    const value = amounts(cell("value"), unit === 1 ? hint : unit)[0];
    if (!value || !cell("name")) break;
    list.push({ name: cell("name"), nature: cell("nature"), value, year: yearOf(cell("year")) ?? 0 });
  }
  return list.length ? { list, end: i } : null;
}

const FINANCE = /doanh thu|tài sản|vốn|lợi nhuận|hạn mức|nguồn lực|tín dụng|bảo lãnh|nợ phải trả/i;
/** Dòng kể hợp đồng viết liền: có tên, số tiền và năm. */
function looseContract(line: string): FoundContract | null {
  const value = amounts(line)[0], year = yearOf(line);
  if (!value || !year || FINANCE.test(line)) return null;
  const name = line.replace(/^\s*(?:\d{1,2}[.)]|[-•*+])\s*/, "").replace(/(?:trị giá|giá trị)?[:\s]*\d+(?:[.,]\d+)*\s*(?:tỷ|tỉ|triệu|nghìn)(?:\s*đồng)?|\d{1,3}(?:[.,]\d{3}){2,}\s*(?:đồng|vnđ|vnd|đ)?/giu, " ")
    .replace(/(?:hoàn thành|xong|ký)?\s*(?:trong\s*)?(?:ngày\s*)?(?:năm\s*)?(?:\d{1,2}[/-]){0,2}(?:19|20)\d{2}/giu, " ").replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/(?:\s*[,;:–-])+\s*(?=[,;:]|$)/g, "").trim();
  return name.length >= 8 ? { name, nature: "", value, year } : null;
}

/** Phần sau nhãn; before giữ đoạn giữa nhãn và dấu hai chấm, nơi hay ghi năm và đơn vị. */
function after(line: string, label: RegExp): { before: string; rest: string } | null {
  const m = label.exec(line);
  if (!m) return null;
  const tail = line.slice(m.index + m[0].length), cut = tail.search(/[:\t]/);
  return cut < 0 ? { before: "", rest: tail } : { before: tail.slice(0, cut), rest: tail.slice(cut + 1) };
}
const tidy = (t: string) => t.replace(/\s+/g, " ").replace(/^[\s:.-]+|[\s;,.]+$/g, "").trim();

/** Trong bảng đã ghi đơn vị, ô "2024" là số tiền chứ không phải năm. */
const rowAmounts = (rest: string, hint: number) => rest.split("\t").flatMap((c) => (rest.includes("\t") && hint > 1 && /^(?:19|20)\d{2}$/.test(c.trim()) ? [Number(c) * hint] : amounts(c, hint)));

function profile(lines: string[], unit: number): Found {
  let hint = unit;
  const out = blank();
  const revenue = new Map<number, number>();
  let header: number[] = [];
  for (const line of lines) {
    const all = yearsIn(line);
    if (all.length > 1 && !amounts(line).length && !FINANCE.test(line)) { header = all; hint = unitHint(line) === 1 ? unit : unitHint(line); }
    const text = (key: "name" | "address" | "representative", label: RegExp) => { const hit = after(line, label); if (!out[key] && hit && /[:\t]/.test(line)) out[key] = tidy(hit.rest.split("\t")[0]); };
    text("name", /^\W*tên (?:công ty|nhà thầu|doanh nghiệp|đơn vị)/iu);
    text("address", /^\W*(?:địa chỉ|trụ sở)/iu);
    text("representative", /^\W*(?:người )?đại diện/iu);
    out.taxCode ||= after(line, /mã số (?:thuế|doanh nghiệp)|\bmst\b/i)?.rest.match(TAX)?.[0] ?? (/mã số|\bmst\b/i.test(line) ? line.match(TAX)?.[0] ?? "" : "");
    const read = (label: RegExp) => { const hit = after(line, label); return hit && { ...hit, list: rowAmounts(hit.rest, unitHint(line) === 1 ? hint : unitHint(line)) }; };
    const pair = (list: number[]) => (header.length === list.length ? list.map((v, i) => [header[i], v] as const) : null);
    const latest = (list: number[]) => pair(list)?.reduce((a, b) => (b[0] > a[0] ? b : a))[1] ?? (list.length === 1 ? list[0] : undefined);
    const income = read(/doanh thu/i);
    if (income?.list.length) {
      const own = yearsIn(income.before);
      if (/bình quân|trung bình/i.test(line)) out.facts.avg_revenue ??= income.list[0];
      else if (own.length === 1) revenue.set(own[0], income.list[0]);
      else pair(income.list)?.forEach(([y, v]) => revenue.set(y, v));
    }
    const worth = read(/tài sản ròng|vốn chủ sở hữu/i);
    if (worth?.list.length) out.facts.net_worth ??= latest(worth.list);
    const credit = read(/nguồn lực tài chính|hạn mức tín dụng/i);
    if (credit?.list.length) out.facts.credit ??= latest(credit.list);
  }
  if (!out.name) out.name = tidy(lines.find((l) => /^\s*công ty (?:tnhh|cổ phần|cp|hợp danh|tư nhân)/i.test(l) && l.length < 120)?.split("\t")[0] ?? "");
  const last = [...revenue].sort((a, b) => b[0] - a[0]).slice(0, 3);
  if (out.facts.avg_revenue === undefined && last.length === 3) return { ...out, years: last.map(([y]) => y).reverse(), facts: { ...out.facts, avg_revenue: Math.round(last.reduce((s, [, v]) => s + v, 0) / 3) } };
  return out;
}

export function intake(raw: string): Intake {
  const lines = raw.normalize("NFC").replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const rows = lines.map((l) => l.split("\t").map((c) => c.replace(/\s+/g, " ").trim()));
  const hint = unitHint(lines.find((l) => /đơn vị(?: tính)?\s*:|đvt/i.test(l)) ?? "");
  const many: Found[] = [], contracts: FoundContract[] = [], rest: string[] = [];
  for (let i = 0; i < rows.length;) {
    const firms = companyTable(rows, i), jobs = firms ? null : contractTable(rows, i, hint);
    if (firms) many.push(...firms.list);
    if (jobs) contracts.push(...jobs.list);
    const loose = firms || jobs ? null : looseContract(lines[i]);
    if (loose) contracts.push(loose);
    else if (!firms && !jobs) rest.push(lines[i]);
    i = firms?.end ?? jobs?.end ?? i + 1;
  }
  return { one: { ...profile(rest, hint), contracts }, many };
}
export const isEmpty = (f: Found) => !f.name && !f.taxCode && !f.address && !f.representative && !Object.keys(f.facts).length && !f.contracts.length;

export const EXAMPLE = `Tên công ty: Công ty TNHH Giải pháp Mẫu
Mã số thuế: 0100000000
Địa chỉ: Số 1 phố Mẫu, Hà Nội
Người đại diện: Nguyễn Văn Mẫu
Doanh thu năm 2023: 1,6 tỷ
Doanh thu năm 2024: 1,9 tỷ
Doanh thu năm 2025: 2,2 tỷ
Vốn chủ sở hữu: 900 triệu
Tên hợp đồng\tTính chất\tGiá trị (triệu đồng)\tNăm hoàn thành
Gia hạn bản quyền phần mềm văn phòng\tbản quyền phần mềm\t950\t2025
Nâng cấp phòng máy trường học\tthiết bị tin học\t620\t2024`;

export interface Item { id: string; label: string; value: string; old?: string }
const INFO = [["name", "Tên công ty"], ["taxCode", "Mã số thuế"], ["address", "Địa chỉ"], ["representative", "Người đại diện"]] as const;
const FACT_LABEL: Record<MoneyFact, string> = { avg_revenue: "Doanh thu bình quân", net_worth: "Tài sản ròng", credit: "Nguồn lực tài chính" };
const known = (c: CompanyProfile, k: FoundContract) => c.contracts.some((x) => x.name.trim().toLowerCase() === k.name.trim().toLowerCase() && x.value === k.value);

/** Những mục đọc được mà khác với số liệu đang có. */
export function itemsOf(f: Found, c: CompanyProfile): Item[] {
  return [
    ...INFO.flatMap(([k, label]): Item[] => (f[k] && f[k] !== c[k] ? [{ id: k, label, value: f[k], old: c[k] || undefined }] : [])),
    ...MONEY.flatMap((k): Item[] => { const v = f.facts[k], old = c.facts[k]; return v !== undefined && v !== old ? [{ id: k, label: FACT_LABEL[k], value: money(v) + (k === "avg_revenue" && f.years.length ? ` (bình quân ${f.years.join(", ")})` : ""), old: old === undefined ? undefined : money(old) }] : []; }),
    ...f.contracts.flatMap((k, i): Item[] => (known(c, k) ? [] : [{ id: `k${i}`, label: k.name, value: `${money(k.value)}, ${k.year || "chưa rõ năm"}` }])),
  ];
}
/** Điền các mục đã chọn (null là tất cả). Số tự đọc luôn ở trạng thái chưa thấy bản gốc. */
export function applyFound(c: CompanyProfile, f: Found, ids: string[] | null, id: () => string): CompanyProfile {
  const on = itemsOf(f, c).map((i) => i.id).filter((x) => !ids || ids.includes(x));
  const info = Object.fromEntries(INFO.filter(([k]) => on.includes(k)).map(([k]) => [k, f[k]]));
  const money = MONEY.filter((k) => on.includes(k));
  const added = f.contracts.filter((_, i) => on.includes(`k${i}`)).map((k) => ({ ...k, year: k.year || new Date().getFullYear(), id: id(), verified: false }));
  return { ...c, ...info, facts: { ...c.facts, ...Object.fromEntries(money.map((k) => [k, f.facts[k]])) }, verified: c.verified.filter((v) => !money.some((k) => k === v)), contracts: [...c.contracts, ...added] };
}
