/** Một từ nhận dạng được: chữ, mép trái, mép phải, mép trên. */
export type Word = [text: string, x0: number, x1: number, y: number];
const BUCKET = 4, MIN_GAP = 12, NOISE = /^[|_—–\-~=.,:;'"”“]+$/;

/** Các khe dọc gần như không có chữ, chính là đường kẻ cột của bảng. */
function gaps(lines: Word[][]): number[] {
  const right = Math.max(...lines.flat().map((w) => w[2]));
  const cover = new Array<number>(Math.ceil(right / BUCKET) + 1).fill(0);
  for (const line of lines) for (const b of new Set(line.flatMap((w) => { const from = Math.floor(w[1] / BUCKET); return Array.from({ length: Math.floor(w[2] / BUCKET) - from + 1 }, (_, i) => from + i); }))) cover[b] += 1;
  const limit = Math.max(1, lines.length * 0.13);
  const out: number[] = [];
  let start = -1;
  cover.forEach((n, b) => {
    if (n > limit) { if (start > 0 && (b - start) * BUCKET >= MIN_GAP) out.push(((b + start) / 2) * BUCKET); start = -1; }
    else if (start < 0) start = b;
  });
  return out;
}

/** Đọc bảng theo từng cột thay vì cắt ngang qua các ô. Trang chữ thường thì giữ nguyên thứ tự dòng. */
export function readColumns(raw: Word[][]): string {
  const lines = raw.map((l) => l.filter((w) => !NOISE.test(w[0]))).filter((l) => l.length);
  if (!lines.length) return "";
  const plain = (list: Word[][]) => list.map((l) => l.map((w) => w[0]).join(" ")).join("\n");
  const cuts = gaps(lines);
  if (cuts.length < 3) return plain(lines);
  const columnOf = (w: Word) => cuts.filter((c) => c < (w[1] + w[2]) / 2).length;
  const top = lines.findIndex((l) => new Set(l.map(columnOf)).size >= 4);
  const body = lines.slice(Math.max(0, top)).flat();
  const columns = Array.from({ length: cuts.length + 1 }, (_, k) => body.filter((w) => columnOf(w) === k).map((w) => w[0]).join(" "));
  return [plain(lines.slice(0, Math.max(0, top))), ...columns].filter(Boolean).join("\n");
}
