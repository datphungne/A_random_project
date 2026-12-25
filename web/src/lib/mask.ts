/** Che dữ liệu cá nhân trước khi văn bản rời hệ thống. Bản máy chủ thêm mô hình nhận tên người; ở đây chỉ nhận tên đứng sau danh xưng. */
const NAME = "\\p{Lu}\\p{L}*(?: \\p{Lu}\\p{L}*){1,4}";
const RULES: [string, RegExp][] = [
  ["EMAIL", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ["CCCD", /(?<!\d|\d\.)\d{12}(?!\d|\.\d)/g],
  ["ĐIỆN_THOẠI", /(?<!\d|\d\.)(?:\+84|0)(?:[ .-]?\d){9}(?![\d])/g],
  ["TÀI_KHOẢN", /(?<=(?:tài khoản|stk)[^\d\n]{0,20})\d{8,16}/giu],
  ["NGƯỜI", new RegExp(`(?<=(?:^|[^\\p{L}])(?:[Ôô]ng|[Bb]à|[Đđ]ại diện|[Gg]iám đốc|[Hh]ọ tên|[Hh]ọ và tên):? )${NAME}`, "gu")],
];
export interface Masked { text: string; map: Record<string, string> }
export function mask(raw: string): Masked {
  const map: Record<string, string> = {}, tags = new Map<string, string>();
  const text = RULES.reduce((t, [label, pattern]) => t.replace(pattern, (hit) => {
    const key = `${label}|${hit}`, old = tags.get(key);
    if (old) return old;
    const tag = `[${label}_${[...tags.keys()].filter((k) => k.startsWith(`${label}|`)).length + 1}]`;
    tags.set(key, tag);
    map[tag] = hit;
    return tag;
  }), raw.normalize("NFC"));
  return { text, map };
}
export const unmask = ({ text, map }: Masked) => Object.entries(map).reduce((t, [tag, value]) => t.replaceAll(tag, value), text);
