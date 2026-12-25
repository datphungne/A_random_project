/** Đọc và viết số tiền bằng chữ tiếng Việt, để so phần số với phần chữ trên bảo lãnh. */
const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const VALUE = new Map<string, number>([...DIGITS.map((d, i): [string, number] => [d, i]), ["mốt", 1], ["tư", 4], ["lăm", 5], ["nhăm", 5], ["bẩy", 7]]);
const SCALE = new Map([["nghìn", 1e3], ["ngàn", 1e3], ["triệu", 1e6]]);
const SKIP = new Set(["linh", "lẻ", "và", "chẵn", "vnd", "việt", "nam"]);

/** null nếu có chữ không hiểu được. "Hai tỷ, năm triệu đồng" là 2.005.000.000. */
export function wordsToNumber(text: string): number | null {
  const tokens = text.normalize("NFC").toLowerCase().replace(/[.,;:()/]/g, " ").split(/\s+/).filter(Boolean);
  let total = 0, part = 0, group = 0, digit: number | null = null, seen = false;
  const close = () => { const n = group + (digit ?? 0); group = 0; digit = null; return n; };
  for (const w of tokens) {
    if (w === "đồng") break;
    if (SKIP.has(w)) continue;
    seen = true;
    if (VALUE.has(w)) { if (digit !== null) return null; digit = VALUE.get(w)!; }
    else if (w === "mười") { group += 10; digit = null; }
    else if (w === "mươi" || w === "trăm") { group += (digit ?? 1) * (w === "trăm" ? 100 : 10); digit = null; }
    else if (SCALE.has(w)) part += (close() || 1) * SCALE.get(w)!;
    else if (w === "tỷ" || w === "tỉ") { total += (part + close() || 1) * 1e9; part = 0; }
    else return null;
  }
  return seen ? total + part + close() : null;
}

function three(n: number, full: boolean): string {
  const [h, t, u] = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
  const out = h || full ? [DIGITS[h], "trăm"] : [];
  if (t === 1) out.push("mười"); else if (t) out.push(DIGITS[t], "mươi"); else if (u && out.length) out.push("linh");
  if (u) out.push(u === 1 && t > 1 ? "mốt" : u === 5 && t ? "lăm" : DIGITS[u]);
  return out.join(" ");
}
export function numberToWords(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) return "";
  if (value === 0) return "Không đồng";
  const read = (n: number, lead: boolean): string => {
    if (n >= 1e9) return [read(Math.floor(n / 1e9), lead), "tỷ", n % 1e9 ? read(n % 1e9, true) : ""].filter(Boolean).join(" ");
    const parts: [number, string][] = [[Math.floor(n / 1e6), "triệu"], [Math.floor(n / 1e3) % 1e3, "nghìn"], [n % 1e3, ""]];
    let started = lead;
    return parts.flatMap(([g, unit]) => { if (!g) return []; const s = three(g, started); started = true; return [s, unit]; }).filter(Boolean).join(" ");
  };
  const text = read(value, false);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} đồng`;
}
