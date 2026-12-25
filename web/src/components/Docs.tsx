"use client";
import { useState } from "react";
import { save } from "@/lib/biddocs";
import { money } from "@/lib/format";
import { newId } from "@/lib/model";
import type { CompanyDoc, CompanyProfile } from "@/lib/model";
import { moneyIn, ocrImage } from "@/lib/ocr";
import { MAX_BYTES, deleteFile, readFile, readPages, saveFile } from "@/lib/pdf";

export type Edit = (change: (c: CompanyProfile) => CompanyProfile) => void;
const TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];

export const dropDoc = (doc: CompanyDoc, edit: Edit) => {
  edit((c) => ({ ...c, docs: c.docs.filter((d) => d.id !== doc.id) }));
  deleteFile(doc.fileId).catch((e: unknown) => console.error("Không xóa được tệp", e));
};
const patchDoc = (id: string, patch: Partial<CompanyDoc>, edit: Edit) => edit((c) => ({ ...c, docs: c.docs.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
const open = (d: CompanyDoc) => readFile(d.fileId).then((b) => { if (b) save(b, d.name); else window.alert("Không tìm thấy tệp này."); }, (e: unknown) => { console.error(e); window.alert("Chưa mở được tệp. Hãy thử lại."); });

interface Props { company: CompanyProfile; target: string; edit: Edit; label?: string; onValue?: (value: number) => void }
/** Đính bản gốc. Với ô số tiền thì đọc tệp và đưa ra các số tìm thấy để người dùng chọn. */
export function DocBox({ company, target, edit, label = "Đính tệp gốc", onValue }: Props) {
  const [note, setNote] = useState("");
  const [found, setFound] = useState<number[]>([]);
  const docs = company.docs.filter((d) => d.target === target);
  const add = async (file?: File) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) return setNote("Chỉ nhận PDF hoặc ảnh.");
    if (file.size > MAX_BYTES) return setNote("Tệp lớn hơn 60 MB.");
    const fileId = newId();
    try {
      await saveFile(fileId, file);
      edit((c) => ({ ...c, docs: [...c.docs, { id: newId(), target, name: file.name, fileId, type: file.type, expires: null, addedAt: new Date().toISOString() }] }));
      if (!onValue) return setNote("");
      setNote("Đang đọc tệp…");
      const text = file.type === "application/pdf" ? (await readPages(file, () => undefined)).join("\n") : await ocrImage(file);
      const numbers = moneyIn(text);
      setFound(numbers);
      setNote(numbers.length ? "Số tìm thấy trong tệp:" : "Không thấy số tiền nào trong tệp.");
    } catch (e) { console.error(e); setNote("Không đọc được tệp này."); }
  };
  return (
    <div className="docbox">
      {docs.map((d) => <div key={d.id} className="doc-row">{target === "other" ? <label><span>Tên giấy tờ</span><input value={d.name} onChange={(e) => patchDoc(d.id, { name: e.target.value }, edit)} /></label> : null}
        <label><span>Hết hạn</span><input type="date" value={d.expires ?? ""} onChange={(e) => patchDoc(d.id, { expires: e.target.value || null }, edit)} /></label>
        <button type="button" className="quiet flush doc-name" onClick={() => void open(d)}>{target === "other" ? "Tải tệp" : d.name}</button><button type="button" className="quiet danger" aria-label={`Gỡ tệp ${d.name}`} onClick={() => dropDoc(d, edit)}>Gỡ</button></div>)}
      <label className="file quiet flush">{docs.length ? "Thêm tệp" : label}<input type="file" accept={TYPES.join(",")} aria-label={`${label}, ${company.name}, ${target}`} onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {note && <p role="status" className="fine">{note}</p>}
      {onValue && found.length > 0 && <div className="chips">{found.map((n) => <button key={n} type="button" onClick={() => { onValue(n); setFound([]); setNote("Đã điền, hãy đối chiếu lại."); }}>Dùng {money(n)}</button>)}</div>}
    </div>
  );
}
