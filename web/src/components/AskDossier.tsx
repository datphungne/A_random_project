"use client";
import Link from "next/link";
import { useState } from "react";
import { SAMPLE_MEETING, digest } from "@/lib/meeting";
import type { Data, Tender } from "@/lib/model";
import { pagesOf } from "@/lib/pdf";
import { buildIndex, search } from "@/lib/search";
import type { Passage } from "@/lib/search";
import { updateTender } from "@/lib/store";
import { Conversation } from "./Conversation";

export type OpenPage = (page: number, quote: string) => void;
type State = { kind: "idle" | "busy" } | { kind: "done"; question: string; found: Passage[] } | { kind: "error"; text: string };

/** Tìm đoạn khớp nhất trong tệp gốc, không tự viết câu trả lời. Dùng ở bước soát; hỏi đáp nhiều lượt nằm ở Conversation. */
export function useDossier(tender: Tender) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const ask = async (question: string) => {
    if (!question.trim()) return;
    setState({ kind: "busy" });
    try {
      const pages = tender.fileId ? await pagesOf(tender.fileId) : [];
      setState({ kind: "done", question, found: search(buildIndex(pages), question) });
    } catch (e) {
      console.error(e);
      setState({ kind: "error", text: e instanceof Error ? e.message : "Không đọc được hồ sơ." });
    }
  };
  return { state, ask };
}
export function Answers({ state, onOpen }: { state: State; onOpen: OpenPage }) {
  if (state.kind === "busy") return <p role="status" className="fine">Đang tìm trong hồ sơ…</p>;
  if (state.kind === "error") return <p role="alert" className="alert">{state.text}</p>;
  if (state.kind !== "done") return null;
  if (!state.found.length) return <p role="status">Không thấy đoạn nào trong hồ sơ nói về việc này. Thử từ khác.</p>;
  return <ol className="answers" aria-live="polite">{state.found.map((p, i) => <li key={i}><p>{p.text}</p><button type="button" className="quiet flush" onClick={() => onOpen(p.page, p.text)}>Mở trang {p.page}</button></li>)}</ol>;
}

function Meeting({ tender }: { tender: Tender }) {
  const points = digest(tender.meeting);
  const set = (meeting: string) => updateTender(tender.id, (t) => ({ ...t, meeting }));
  const load = (f?: File) => { if (f) f.text().then(set, (e: unknown) => console.error(e)); };
  return (
    <details className="cases"><summary>{points.length ? `Họp tiền đấu thầu: ${points.length} điều cần nhớ` : "Có biên bản họp tiền đấu thầu?"}</summary>
      <div className="ask-body"><label><span>Dán biên bản hoặc bản gỡ băng</span><textarea rows={5} value={tender.meeting} onChange={(e) => set(e.target.value)} /></label>
        <div className="actions"><label className="file quiet flush">Mở tệp .txt<input type="file" accept=".txt,text/plain" onChange={(e) => load(e.target.files?.[0])} /></label>{!tender.meeting && <button type="button" className="quiet" onClick={() => set(SAMPLE_MEETING)}>Dùng biên bản mẫu</button>}</div>
        {points.length > 0 && <ul className="points">{points.map((p, i) => <li key={i}><b>{p.kind}</b> {p.text}</li>)}</ul>}
        <p className="fine">Bản có máy chủ sẽ tự gỡ băng ghi âm bằng VNPT SmartVoice.</p></div></details>
  );
}

export function AskDossier({ data, tender, onOpen }: { data: Data; tender: Tender; onOpen: OpenPage }) {
  return (
    <div className="dossier">
      <Conversation data={data} tender={tender} onOpen={onOpen} />
      {!tender.fileId && <p className="fine">Gói này chưa có tệp hồ sơ. <Link href={`/import?tender=${tender.id}`}>Nạp tệp PDF</Link></p>}
      <Meeting tender={tender} />
    </div>
  );
}
