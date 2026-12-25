"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ApiError } from "./api/contract";
import { call, raw } from "./api/http";
import { SAMPLE_FILE, SAMPLE_URL } from "./seed";
import { onServer } from "./session";

const DB = "we-can-bid", STORE = "files";
export const MAX_BYTES = 60 * 1024 * 1024;

async function pdfjs() {
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

/** Đăng nhập máy chủ thì tệp nằm trên máy chủ, không để bản sao lại trên máy dùng chung. */
async function upload(id: string, file: Blob): Promise<void> {
  const body = new FormData();
  body.append("file", file, id);
  await raw(`/files/${encodeURIComponent(id)}`, { method: "PUT", body });
}
async function download(id: string): Promise<Blob | undefined> {
  try { return await (await raw(`/files/${encodeURIComponent(id)}`)).blob(); } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}
const putFile = async (id: string, file: Blob): Promise<void> => { if (onServer()) await upload(id, file); else await withStore("readwrite", (s) => s.put(file, id)); };
const takeFile = async (id: string): Promise<Blob | undefined> => (onServer() ? download(id) : (await withStore("readonly", (s) => s.get(id))) as Blob | undefined);
/** Chuyển tệp của bản dùng thử lên tài khoản vừa tạo. */
export async function uploadLocal(ids: string[]): Promise<void> {
  for (const id of ids.flatMap((x) => [x, textKey(x)])) {
    const file = (await withStore("readonly", (s) => s.get(id))) as Blob | undefined;
    if (file) await upload(id, file);
  }
}
export const saveFile = putFile;
export const deleteFile = async (id: string) => {
  if (onServer()) { await call(`/files/${encodeURIComponent(id)}`, "DELETE"); await call(`/files/${encodeURIComponent(textKey(id))}`, "DELETE"); return; }
  await withStore("readwrite", (s) => s.delete(id)); await withStore("readwrite", (s) => s.delete(textKey(id))); };

const cache = new Map<string, Promise<PDFDocumentProxy>>();

async function openBlob(blob: Blob): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  return lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
}
export async function fetchSample(): Promise<Blob> {
  const response = await fetch(SAMPLE_URL);
  if (!response.ok) throw new Error(`Không tải được hồ sơ mẫu (${response.status})`);
  return response.blob();
}
export function openStored(fileId: string): Promise<PDFDocumentProxy> {
  const known = cache.get(fileId);
  if (known) return known;
  const opening = (async () => {
    const blob = fileId === SAMPLE_FILE ? await fetchSample() : await takeFile(fileId);
    if (!blob) throw new Error("Không tìm thấy tệp gốc. Hãy tải lại tệp.");
    return openBlob(blob);
  })();
  cache.set(fileId, opening);
  opening.catch(() => cache.delete(fileId));
  return opening;
}

/** Đọc chữ từng trang; onPage báo tiến độ thật. */
export async function readPages(file: Blob, onPage: (done: number, total: number) => void): Promise<string[]> {
  const doc = await openBlob(file);
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : "") : "")).join(""));
    onPage(i, doc.numPages);
  }
  await doc.loadingTask.destroy();
  return pages;
}

export const readFile = async (id: string) => (id === SAMPLE_FILE ? fetchSample() : takeFile(id));
/** Chữ đã nhận dạng từ trang scan, lưu cạnh tệp gốc. */
const textKey = (fileId: string) => `${fileId}-text`;
export const saveText = (fileId: string, pages: string[]) => putFile(textKey(fileId), new Blob([JSON.stringify(pages)]));
const texts = new Map<string, Promise<string[]>>();
/** Chữ của cả hồ sơ: ưu tiên bản đã nhận dạng từ trang scan, không có thì đọc lại từ PDF. */
export function pagesOf(fileId: string): Promise<string[]> {
  const known = texts.get(fileId);
  if (known) return known;
  const reading = (async () => {
    const saved = fileId === SAMPLE_FILE ? undefined : await takeFile(textKey(fileId));
    if (saved) return JSON.parse(await saved.text()) as string[];
    const file = await readFile(fileId);
    if (!file) throw new Error("Không tìm thấy tệp gốc. Hãy tải lại tệp.");
    return readPages(file, () => undefined);
  })();
  texts.set(fileId, reading);
  reading.catch(() => texts.delete(fileId));
  return reading;
}
/** Vẽ một trang ra canvas rời để nhận dạng chữ. */
export async function pageImage(fileId: string, pageNumber: number, width = 1800): Promise<HTMLCanvasElement> {
  const page = await (await openStored(fileId)).getPage(pageNumber);
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.floor(viewport.width), height: Math.floor(viewport.height) });
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

export interface Box { left: number; top: number; width: number; height: number }

/** Vẽ trang gốc lên canvas và trả về các ô chữ thuộc câu trích. */
export async function renderPage(fileId: string, pageNumber: number, quote: string, canvas: HTMLCanvasElement, cssWidth: number): Promise<Box[]> {
  const lib = await pdfjs();
  const page = await (await openStored(fileId)).getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: cssWidth / base.width });
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width * ratio);
  canvas.height = Math.floor(viewport.height * ratio);
  canvas.style.height = `${viewport.height}px`;
  await page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] }).promise;
  const items = (await page.getTextContent()).items.filter((x) => "str" in x);
  const hits = matchItems(items.map((x) => x.str), quote);
  return items.flatMap((item, i): Box[] => {
    if (!hits.has(i) || !item.str.trim()) return [];
    const m = lib.Util.transform(viewport.transform, item.transform) as number[];
    const height = Math.hypot(m[2], m[3]);
    return [{ left: m[4], top: m[5] - height * 0.86, width: item.width * viewport.scale, height: height * 1.12 }];
  });
}

/** Tìm các mảnh chữ tạo nên câu trích, bỏ qua khoảng trắng và ký hiệu chú thích. */
export function matchItems(items: string[], quote: string): Set<number> {
  const squash = (t: string) => t.normalize("NFC").toLowerCase().replace(/\s+/g, "");
  const chars = items.flatMap((text, i) => [...squash(text)].map((ch) => ({ ch, i })));
  const joined = chars.map((c) => c.ch).join("");
  const drop = new Set<number>();
  for (const m of joined.matchAll(/\(\d{1,2}\)/g)) for (let k = 0; k < m[0].length; k++) drop.add(m.index + k);
  const kept = chars.filter((_, k) => !drop.has(k));
  const text = kept.map((c) => c.ch).join("");
  const target = squash(quote);
  const full = text.indexOf(target);
  const [start, length] = full >= 0 ? [full, target.length] : [text.indexOf(target.slice(0, 40)), 40];
  return start < 0 || !target ? new Set() : new Set(kept.slice(start, start + length).map((c) => c.i));
}
