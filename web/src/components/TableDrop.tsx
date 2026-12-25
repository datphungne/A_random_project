"use client";
import { useId, useState } from "react";
import { MAX_INTAKE, textOf } from "@/lib/office";

interface Props { title: string; hint: string; example?: string; /** Trả về câu báo kết quả */ onText: (text: string) => string }
/** Nhận một bảng: chọn tệp Excel, CSV hoặc dán thẳng. */
export function TableDrop({ title, hint, example, onText }: Props) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const id = useId();
  const load = async (file?: File) => {
    if (!file) return;
    if (!/\.(xlsx|csv|txt)$/i.test(file.name)) return setNote("Chỉ nhận tệp .xlsx, .csv hoặc .txt.");
    if (file.size > MAX_INTAKE) return setNote("Tệp lớn hơn 20 MB.");
    try { setNote(onText(await textOf(file, setNote))); } catch (e) { console.error(e); setNote("Không đọc được tệp này."); }
  };
  return (
    <details className="cases table-drop"><summary>{title}</summary><div className="ask-body"><p className="fine" id={id}>{hint}</p>
      <label><span>Dán bảng từ Excel</span><textarea rows={4} value={text} aria-describedby={id} placeholder={example} onChange={(e) => setText(e.target.value)} /></label>
      <div className="actions"><button type="button" className="secondary" disabled={!text.trim()} onClick={() => { setNote(onText(text)); setText(""); }}>Đọc bảng này</button>
        <label className="file quiet">Chọn tệp Excel hoặc CSV<input type="file" accept=".xlsx,.csv,.txt" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
      <p role="status" className="fine">{note}</p></div></details>
  );
}
