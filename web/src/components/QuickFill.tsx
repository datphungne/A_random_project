"use client";
import { useState } from "react";
import type { DragEvent } from "react";
import { money } from "@/lib/format";
import { EXAMPLE, applyFound, intake, isEmpty, itemsOf } from "@/lib/intake";
import type { Found, Intake } from "@/lib/intake";
import { blankCompany, newId } from "@/lib/model";
import type { CompanyProfile, Data } from "@/lib/model";
import { MAX_INTAKE, OFFICE_ACCEPT, textOf } from "@/lib/office";
import { update } from "@/lib/store";

const NEW = "new";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Đoán nơi điền: trùng tên thì điền vào đó; tên lạ mà công ty mình đã có số liệu thì là đối tác mới. */
function guess(data: Data, f: Found): string {
  const known = [data.company, ...data.partners].find((c) => f.name && same(c.name, f.name));
  return known?.id ?? (f.name && Object.keys(data.company.facts).length ? NEW : data.company.id);
}
const put = (d: Data, c: CompanyProfile): Data => (c.id === d.company.id ? { ...d, company: c } : { ...d, partners: d.partners.some((p) => p.id === c.id) ? d.partners.map((p) => (p.id === c.id ? c : p)) : [...d.partners, c] });

function One({ data, found, onDone }: { data: Data; found: Found; onDone: (note: string) => void }) {
  const [target, setTarget] = useState(() => guess(data, found));
  const [off, setOff] = useState<string[]>([]);
  const company = [data.company, ...data.partners].find((c) => c.id === target) ?? blankCompany(NEW, "");
  const items = itemsOf(found, company);
  const picked = items.filter((i) => !off.includes(i.id)).map((i) => i.id);
  const save = () => {
    const base = target === NEW ? blankCompany(newId(), found.name || "Đối tác mới") : company;
    const filled = applyFound(base, found, picked, newId);
    update((d) => put(d, filled));
    onDone(`Đã điền ${picked.length} mục cho ${filled.name}. Mở từng mục để đối chiếu bản gốc.`);
  };
  return <><label className="fill-target"><span>Điền cho</span><select value={target} onChange={(e) => setTarget(e.target.value)}><option value={data.company.id}>{data.company.name} (công ty mình)</option>{data.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value={NEW}>Đối tác mới{found.name && `: ${found.name}`}</option></select></label>
    {items.length ? <ul className="fill-list">{items.map((i) => <li key={i.id}><label className="proof"><input type="checkbox" checked={!off.includes(i.id)} onChange={() => setOff(off.includes(i.id) ? off.filter((x) => x !== i.id) : [...off, i.id])} /><span><b>{i.label}</b> {i.value}{i.old && <small>Đang là {i.old}</small>}</span></label></li>)}</ul> : <p>Mọi mục đọc được đều đã có trong kho.</p>}
    <button type="button" className="primary" disabled={!picked.length} onClick={save}>Điền {picked.length} mục</button></>;
}

function Many({ data, list, onDone }: { data: Data; list: Found[]; onDone: (note: string) => void }) {
  const exists = (f: Found) => [data.company, ...data.partners].some((c) => same(c.name, f.name));
  const fresh = list.filter((f) => !exists(f));
  const save = () => {
    const added = fresh.map((f) => applyFound(blankCompany(newId(), f.name), f, null, newId));
    update((d) => ({ ...d, partners: [...d.partners, ...added] }));
    onDone(`Đã thêm ${added.length} đối tác. Xem trong Kho năng lực, phần Đối tác liên danh.`);
  };
  return <><p><b>Tìm thấy {list.length} công ty.</b>{fresh.length < list.length && ` ${list.length - fresh.length} công ty đã có trong kho nên bỏ qua.`}</p>
    <ul className="fill-list">{fresh.map((f, i) => <li key={`${i}${f.name}`}><b>{f.name}</b> {[f.facts.avg_revenue && `doanh thu ${money(f.facts.avg_revenue)}`, f.facts.net_worth && `tài sản ròng ${money(f.facts.net_worth)}`, f.taxCode && `MST ${f.taxCode}`].filter(Boolean).join(", ")}</li>)}</ul>
    <button type="button" className="primary" disabled={!fresh.length} onClick={save}>Thêm {fresh.length} đối tác</button></>;
}

export function QuickFill({ data, open }: { data: Data; open: boolean }) {
  // Giữ nguyên lúc mở, để khung không tự gập sau khi điền
  const [startOpen] = useState(open);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [found, setFound] = useState<Intake | null>(null);
  const read = (raw: string) => {
    const result = intake(raw);
    const none = isEmpty(result.one) && !result.many.length;
    setFound(none ? null : result);
    setNote(none ? "Không thấy số liệu công ty nào. Thử dán bảng có dòng tiêu đề, hoặc xem bản mẫu." : "");
  };
  const load = async (file?: File) => {
    if (!file || busy) return;
    if (/\.(?:doc|xls)$/i.test(file.name)) return setNote("Tệp Word, Excel đời cũ: hãy lưu lại thành .docx hoặc .xlsx.");
    if (!/\.(?:pdf|docx|xlsx|csv|txt|png|jpe?g|webp)$/i.test(file.name)) return setNote("Chỉ nhận PDF, Word, Excel, CSV hoặc ảnh.");
    if (file.size > MAX_INTAKE) return setNote("Tệp lớn hơn 20 MB.");
    setBusy(true); setFound(null); setNote("Đang đọc tệp…");
    try { read(await textOf(file, setNote)); } catch (e) { console.error(e); setNote("Không đọc được tệp này."); } finally { setBusy(false); }
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); };
  const done = (message: string) => { setFound(null); setText(""); setNote(message); };
  return (
    <details className="company quick" open={startOpen} data-over={over} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <summary>Nhập nhanh từ tệp hoặc Excel</summary>
      <p>Thả hồ sơ năng lực, báo cáo tài chính hoặc bảng nhiều đối tác vào đây. Tệp được đọc trên máy bạn, không gửi đi đâu.</p>
      <div className="actions"><label className="secondary as-link file">Chọn tệp<input type="file" accept={OFFICE_ACCEPT} disabled={busy} aria-label="Chọn tệp để nhập nhanh" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button type="button" className="quiet" onClick={() => { setText(EXAMPLE); read(EXAMPLE); }}>Xem thử với bản mẫu</button></div>
      <label><span>Hoặc dán từ Excel, Word, email</span><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} onPaste={(e) => { const raw = e.clipboardData.getData("text/plain"); if (!text && raw) { e.preventDefault(); setText(raw); read(raw); } }} /></label>
      {text.trim() && !found && <button type="button" className="secondary" onClick={() => read(text)}>Đọc nội dung đã dán</button>}
      {note && <p role="status">{note}</p>}
      {found && <div className="fill-result">{found.many.length > 0 && <Many data={data} list={found.many} onDone={done} />}{!isEmpty(found.one) && <One key={JSON.stringify(found.one)} data={data} found={found.one} onDone={done} />}</div>}
    </details>
  );
}
