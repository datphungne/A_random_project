"use client";
import type JSZip from "jszip";
import { newId } from "./model";
import { ocrImage, ocrPages } from "./ocr";
import { deleteFile, readPages, saveFile } from "./pdf";

export const OFFICE_ACCEPT = ".pdf,.docx,.xlsx,.csv,.txt,image/png,image/jpeg,image/webp";
export const MAX_INTAKE = 20 * 1024 * 1024;
const MAX_XML = 40 * 1024 * 1024, MAX_ROWS = 2000, MAX_SCAN_PAGES = 5;

async function xmlOf(zip: JSZip, path: string): Promise<Document | null> {
  const file = zip.file(path);
  if (!file) return null;
  const text = await file.async("string");
  if (text.length > MAX_XML) throw new Error("Tệp quá lớn");
  return new DOMParser().parseFromString(text, "application/xml");
}
const all = (node: Document | Element, name: string) => [...node.getElementsByTagNameNS("*", name)];
const textIn = (node: Element) => all(node, "t").map((t) => t.textContent ?? "").join("");
const colIndex = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function readXlsx(zip: JSZip): Promise<string> {
  const shared = await xmlOf(zip, "xl/sharedStrings.xml");
  const strings = shared ? all(shared, "si").map(textIn) : [];
  const value = (c: Element) => {
    const v = all(c, "v")[0]?.textContent ?? "", type = c.getAttribute("t");
    if (type === "s") return strings[Number(v)] ?? "";
    if (type === "inlineStr") return textIn(c);
    // Số thập phân đổi sang dấu phẩy, đúng cách viết tiếng Việt
    return type === "str" || v === "" || Number.isNaN(Number(v)) ? v : String(Number(v)).replace(".", ",");
  };
  const out: string[] = [];
  for (const path of Object.keys(zip.files).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p)).sort()) {
    const sheet = await xmlOf(zip, path);
    if (!sheet) continue;
    for (const row of all(sheet, "row").slice(0, MAX_ROWS)) {
      const cells: string[] = [];
      for (const c of all(row, "c")) { const at = colIndex(c.getAttribute("r") ?? "A1"); if (at < 60) { while (cells.length < at) cells.push(""); cells[at] = value(c).replace(/\s+/g, " "); } }
      out.push(cells.join("\t"));
    }
  }
  return out.join("\n");
}

async function readDocx(zip: JSZip): Promise<string> {
  const body = await xmlOf(zip, "word/document.xml");
  if (!body) throw new Error("Thiếu nội dung Word");
  const out: string[] = [];
  const walk = (node: Element) => {
    for (const child of [...node.children]) {
      if (child.localName === "p") out.push(textIn(child));
      else if (child.localName === "tr") out.push([...child.children].filter((c) => c.localName === "tc").map((c) => all(c, "p").map(textIn).join(" ").trim()).join("\t"));
      else walk(child);
    }
  };
  walk(body.documentElement);
  return out.join("\n");
}

/** CSV của Excel tiếng Việt ngăn bằng dấu chấm phẩy, bản tiếng Anh bằng dấu phẩy. */
export function csvToTabs(text: string): string {
  if (text.includes("\t")) return text;
  const first = text.split("\n", 1)[0], sep = first.split(";").length > first.split(",").length || !first.includes(",") ? ";" : ",";
  let quoted = false, out = "";
  for (const c of text.replace(/^\uFEFF/, "")) {
    if (c === '"') quoted = !quoted;
    else out += c === sep && !quoted ? "\t" : c === "\n" && quoted ? " " : c;
  }
  return out;
}

async function readPdf(file: File, onNote: (note: string) => void): Promise<string> {
  const pages = await readPages(file, (done, total) => onNote(`Đang đọc trang ${done}/${total}…`));
  const scanned = pages.flatMap((t, i) => (t.trim().length < 40 ? [i + 1] : [])).slice(0, MAX_SCAN_PAGES);
  if (!scanned.length) return pages.join("\n");
  const id = newId();
  await saveFile(id, file);
  try {
    onNote(`Đang nhận dạng chữ ${scanned.length} trang scan…`);
    return (await ocrPages(id, pages, scanned, (n) => onNote(`Đang nhận dạng chữ ${n}/${scanned.length} trang…`), () => false)).join("\n");
  } finally { await deleteFile(id); }
}

/** Lấy chữ từ tệp người dùng đưa, ngay trong trình duyệt. Ô trong bảng ngăn bằng dấu tab. */
export async function textOf(file: File, onNote: (note: string) => void): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return readPdf(file, onNote);
  if (file.type.startsWith("image/")) { onNote("Đang nhận dạng chữ trong ảnh…"); return ocrImage(file); }
  if (ext === "csv") return csvToTabs(await file.text());
  if (ext === "txt") return file.text();
  const { default: Zip } = await import("jszip");
  const zip = await Zip.loadAsync(await file.arrayBuffer());
  return ext === "xlsx" ? readXlsx(zip) : readDocx(zip);
}
