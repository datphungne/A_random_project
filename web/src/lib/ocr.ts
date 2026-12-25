"use client";
import { readColumns } from "./columns";
import type { Word } from "./columns";
import { pageImage } from "./pdf";

/** Nhận dạng chữ bằng Tesseract ngay trong trình duyệt. Có máy chủ thì thay bằng VNPT SmartReader. */
async function openWorker() {
  const { createWorker, OEM } = await import("tesseract.js");
  const at = (path: string) => new URL(path, window.location.origin).href;
  return createWorker("vie", OEM.LSTM_ONLY, { workerPath: at("/ocr/worker.min.js"), corePath: at("/ocr"), langPath: at("/ocr"), workerBlobURL: false });
}
export async function ocrPages(fileId: string, pages: string[], numbers: number[], onPage: (done: number) => void, stopped: () => boolean): Promise<string[]> {
  const worker = await openWorker();
  try {
    let out = pages;
    for (const [i, n] of numbers.entries()) {
      if (stopped()) break;
      const { data } = await worker.recognize(await pageImage(fileId, n), {}, { blocks: true });
      const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => l.words.map((w): Word => [w.text, w.bbox.x0, w.bbox.x1, w.bbox.y0]))));
      out = out.map((t, k) => (k === n - 1 ? readColumns(lines) : t));
      onPage(i + 1);
    }
    return out;
  } finally { await worker.terminate(); }
}
export async function ocrImage(image: Blob): Promise<string> {
  const worker = await openWorker();
  try { return (await worker.recognize(image)).data.text; } finally { await worker.terminate(); }
}
/** Các số tiền có trong giấy tờ, lớn trước, để người dùng chọn thay vì gõ lại. */
export function moneyIn(text: string): number[] {
  const found = [...text.matchAll(/(?<![\d.,])[1-9]\d{0,2}(?:[.,]\d{3}){2,}(?!\d)/g)].map((m) => Number(m[0].replace(/\D/g, "")));
  return [...new Set(found)].filter((n) => n >= 1e6 && n < 1e14).sort((a, b) => b - a).slice(0, 4);
}
