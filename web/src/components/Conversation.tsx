"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, api } from "@/lib/api";
import { ASSIST_QUESTIONS } from "@/lib/assistant";
import { newId } from "@/lib/model";
import type { Data, Tender } from "@/lib/model";
import { updateTender } from "@/lib/store";
import type { OpenPage } from "./AskDossier";

const KEEP = 30;
const DOSSIER_QUESTIONS = ["Giá trị bảo đảm dự thầu", "Thời gian thực hiện hợp đồng"];

/** Hỏi đáp nhiều lượt. Trợ lý chỉ đọc: không sửa dữ liệu, câu nào cũng kèm trang hoặc nói không thấy. */
export function Conversation({ data, tender, onOpen }: { data: Data; tender: Tender; onOpen: OpenPage }) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const running = useRef<AbortController | null>(null);
  const last = useRef<HTMLLIElement>(null);
  useEffect(() => () => running.current?.abort(), []);
  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || asking) return;
    const control = new AbortController();
    running.current = control;
    setAsking(q); setError(""); setQuestion("");
    try {
      const { text: reply, sources } = await api.ask(data, tender, q, control.signal);
      if (control.signal.aborted) return;
      updateTender(tender.id, (t) => ({ ...t, chat: [...t.chat, { id: newId(), question: q, text: reply, sources, at: new Date().toISOString() }].slice(-KEEP) }));
      requestAnimationFrame(() => last.current?.scrollIntoView({ block: "nearest" }));
    } catch (e) {
      if (control.signal.aborted) return;
      console.error(e);
      setQuestion(q);
      setError(e instanceof ApiError ? e.message : "Chưa trả lời được câu này. Thử lại.");
    } finally { if (!control.signal.aborted) setAsking(null); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(question); };
  const chips = [...ASSIST_QUESTIONS, ...(tender.fileId ? DOSSIER_QUESTIONS : [])];
  return (
    <div className="talk">
      {tender.chat.length > 0 && <ol className="turns" aria-label="Các câu đã hỏi" aria-live="polite">{tender.chat.map((t, i) => (
        <li key={t.id} ref={i === tender.chat.length - 1 ? last : undefined}><p className="turn-q">{t.question}</p><p className="turn-a">{t.text}</p>
          {t.sources.length > 0 && <ul className="turn-src">{t.sources.map((s, k) => <li key={k}><p>{s.text}</p>{tender.fileId && <button type="button" className="quiet flush" onClick={() => onOpen(s.page, s.text)}>Mở trang {s.page}</button>}</li>)}</ul>}</li>))}</ol>}
      {asking && <p role="status" className="fine">Đang tìm câu trả lời cho “{asking}”…</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <form onSubmit={submit}><label><span>Hỏi về gói này{tender.pageCount > 0 && ` hoặc ${tender.pageCount} trang hồ sơ`}</span><input value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} placeholder="Ví dụ: thời gian bảo hành là bao lâu?" /></label><button type="submit" className="primary" disabled={!question.trim() || asking !== null}>Hỏi</button></form>
      <div className="chips">{chips.map((q) => <button key={q} type="button" disabled={asking !== null} onClick={() => void ask(q)}>{q}</button>)}</div>
      <p className="fine">Câu trả lời lấy từ hồ sơ và kết quả chấm, không thấy thì báo không thấy. Trợ lý không sửa dữ liệu.{tender.chat.length > 0 && <button type="button" className="quiet" onClick={() => updateTender(tender.id, (t) => ({ ...t, chat: [] }))}>Xóa hội thoại</button>}</p>
    </div>
  );
}
