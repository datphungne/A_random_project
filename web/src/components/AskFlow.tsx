"use client";
import Link from "next/link";
import { useState } from "react";
import type { Criterion } from "@/lib/extract";
import { downloadDocx, draftLetter } from "@/lib/letter";
import type { AskStatus, Data, Tender } from "@/lib/model";
import { currentVersion } from "@/lib/model";
import { REASONS, similarCases, suggestReason } from "@/lib/precedents";
import { call, post } from "@/lib/api/http";
import { currentAccount, onServer } from "@/lib/session";
import { fixedRole, syncDown, syncUp, update, updateTender } from "@/lib/store";
import { z } from "@/lib/zod";

const StartedSchema = z.object({ mailed: z.boolean(), code: z.string().nullable() });

const setRole = (role: Data["role"]) => update((d) => ({ ...d, role }));
const move = (tender: Tender, c: Criterion, status: AskStatus, note: string) =>
  updateTender(tender.id, (t) => ({ ...t, asks: { ...t.asks, [c.id]: { status, at: new Date().toISOString() } } }), `${note}: ${c.name.toLowerCase()}.`);
const RESULT: Record<string, string> = { "sửa": "đã được sửa", "sửa một phần": "được sửa một phần", "giữ nguyên": "bị giữ nguyên" };

function Cases({ quote }: { quote: string }) {
  const cases = similarCases(quote);
  if (!cases.length) return null;
  return <details className="cases"><summary>{cases.length} vụ thật tương tự</summary><ul>{cases.map((p) => <li key={p.id}><a href={p.url} target="_blank" rel="noopener noreferrer">{p.tender}</a>, {RESULT[p.result] ?? p.result}. “{p.rule}”</li>)}</ul></details>;
}

/** Từ lúc trình duyệt tới lúc có trả lời: mỗi trạng thái chỉ có một việc tiếp theo. */
function Progress({ c, tender, status }: { c: Criterion; tender: Tender; status: AskStatus }) {
  if (status === "draft") return <button type="button" className="primary" onClick={() => move(tender, c, "pending", "Trình giám đốc duyệt văn bản hỏi")}>Trình giám đốc duyệt</button>;
  if (status === "pending") return <div className="ask-state"><p><b>Đang chờ giám đốc duyệt.</b></p>{!fixedRole(currentAccount()) && <button type="button" className="secondary" onClick={() => setRole("director")}>Xem với vai giám đốc</button>}</div>;
  if (status === "approved") return <div className="ask-state"><p><b>Giám đốc đã duyệt.</b> Tải về rồi tự gửi trên hệ thống đấu thầu.</p><button type="button" className="primary" onClick={() => move(tender, c, "sent", "Đã gửi văn bản hỏi")}>Tôi đã gửi</button></div>;
  if (status === "sent") return <div className="ask-state"><p><b>Đã gửi.</b> Bên mời thầu trả lời thế nào?</p><div className="actions">
    <button type="button" className="secondary" onClick={() => move(tender, c, "accepted", "Bên mời thầu đồng ý sửa")}>Đồng ý sửa</button><button type="button" className="secondary" onClick={() => move(tender, c, "rejected", "Bên mời thầu giữ nguyên")}>Giữ nguyên</button><button type="button" className="quiet" onClick={() => move(tender, c, "silent", "Bên mời thầu không trả lời")}>Không trả lời</button></div></div>;
  if (status === "accepted") return <div className="ask-state"><p><b>Được sửa.</b> Nạp hồ sơ mới để chấm lại.</p><Link href={`/import?tender=${tender.id}`} className="primary as-link">Nạp bản sửa đổi</Link></div>;
  return <div className="ask-state"><p><b>{status === "rejected" ? "Yêu cầu giữ nguyên." : "Không có trả lời."}</b> Cách này không còn được tính là đường gỡ.</p><button type="button" className="quiet" onClick={() => move(tender, c, "draft", "Soạn lại văn bản hỏi")}>Hỏi lại lần nữa</button></div>;
}

export function Ask({ c, tender, data, open }: { c: Criterion; tender: Tender; data: Data; open: boolean }) {
  const reason = tender.askReasons[c.id] ?? "";
  const letter = tender.letters[c.id];
  const status = tender.asks[c.id]?.status ?? "draft";
  const hint = suggestReason(c.quote);
  const [note, setNote] = useState("");
  const setReason = (text: string) => updateTender(tender.id, (t) => ({ ...t, askReasons: { ...t.askReasons, [c.id]: text } }));
  const setLetter = (text: string) => updateTender(tender.id, (t) => ({ ...t, letters: { ...t.letters, [c.id]: text } }));
  const write = () => setLetter(draftLetter(data.company.name, tender, c, reason));
  const copy = () => navigator.clipboard.writeText(letter).then(() => setNote("Đã chép"), () => setNote("Trình duyệt không cho chép, hãy bôi đen và chép tay"));
  const download = () => downloadDocx(letter, `De-nghi-lam-ro-${c.id}.docx`).then(() => setNote("Đã tạo tệp Word"), (e: unknown) => { console.error(e); setNote("Không tạo được tệp Word"); });
  const locked = status !== "draft";
  return (
    <details className="ask" open={open}><summary>{hint ? "Có dấu hiệu nên hỏi chủ đầu tư" : "Yêu cầu này vô lý? Hỏi chủ đầu tư"}</summary><div className="ask-body">
      {!locked && <><label><span>Căn cứ để hỏi</span><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Vì sao tiêu chí này cần được làm rõ?" /></label>
        {!hint && !reason && <div className="chips">{REASONS.map((r) => <button key={r} type="button" onClick={() => setReason(r)}>{r}</button>)}</div>}
        {hint && hint !== reason && <button type="button" className="quiet flush wrap" onClick={() => setReason(hint)}>Dùng gợi ý: {hint}</button>}</>}
      <Cases quote={c.quote} />
      {letter === undefined ? <button type="button" className="primary" disabled={!reason.trim()} onClick={write}>Soạn văn bản hỏi</button> : (
        <><label><span>{locked ? "Văn bản" : "Văn bản, hãy đọc lại trước khi trình"}</span><textarea rows={locked ? 5 : 11} readOnly={locked} value={letter} onChange={(e) => setLetter(e.target.value)} /></label>
          <Progress c={c} tender={tender} status={status} />
          <div className="actions"><button type="button" className="quiet flush" onClick={() => void download()}>Tải tệp Word</button><button type="button" className="quiet" onClick={() => void copy()}>Chép</button>
            {!locked && <button type="button" className="quiet" onClick={write}>Soạn lại</button>}
            {(status === "pending" || status === "approved") && <button type="button" className="quiet" onClick={() => move(tender, c, "draft", "Mở lại văn bản để sửa")}>Sửa văn bản</button>}<span role="status" className="fine">{note}</span></div></>)}
    </div></details>
  );
}

function Approve({ tender, c }: { tender: Tender; c: Criterion }) {
  const [code, setCode] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [mailed, setMailed] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const real = onServer(), ids = { tenderId: tender.id, criterionId: c.id };
  const attempt = async (work: () => Promise<void>) => { setBusy(true); setError(""); try { await work(); } catch (e) { console.error(e); setError(e instanceof Error ? e.message : "Có lỗi, hãy thử lại."); } setBusy(false); };
  const ask = () => attempt(async () => { await syncUp(); const made = await post("/approvals", ids, StartedSchema); setMailed(made.mailed); setCode(made.code ?? ""); });
  const confirm = () => attempt(async () => { await syncUp(); await call("/approvals/confirm", "POST", { ...ids, code: typed }); await syncDown(); });
  const start = () => (real ? void ask() : setCode(String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0")));
  const wrong = !real && typed !== code;
  if (code === null) return <div className="actions"><button type="button" className="primary" disabled={busy} onClick={start}>Duyệt</button><button type="button" className="secondary" onClick={() => move(tender, c, "draft", "Giám đốc trả lại văn bản hỏi")}>Trả lại để sửa</button>{error && <p role="alert" className="alert">{error}</p>}</div>;
  return (
    <form className="otp" onSubmit={(e) => { e.preventDefault(); if (real) void confirm(); else if (typed === code) move(tender, c, "approved", "Giám đốc duyệt văn bản hỏi"); }}>
      {mailed ? <p>Đã gửi mã tới email của bạn. Mã dùng trong 5 phút.</p> : <p className="sim"><b>Mô phỏng</b> {real ? "Máy chủ chưa nối email nên hiện mã tại đây." : "Bản thật gửi mã tới email giám đốc."} Mã của bạn: {code}</p>}
      <label><span>Nhập mã 6 số</span><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} /></label>
      <button type="submit" className="primary" disabled={busy || typed.length < 6 || wrong}>Xác nhận duyệt</button>{error && <p role="alert" className="fine">{error}</p>}{typed.length === 6 && wrong && <p role="alert" className="fine">Mã chưa đúng.</p>}
    </form>
  );
}

/** Giám đốc chỉ thấy thứ cần quyết định; chi tiết nằm sau một nút. */
export function Approvals({ tender }: { tender: Tender }) {
  const waiting = currentVersion(tender).criteria.filter((c) => tender.asks[c.id]?.status === "pending");
  return (
    <section className="approvals"><h2>{waiting.length ? `${waiting.length} văn bản chờ bạn duyệt` : "Không có gì chờ duyệt"}</h2>
      {waiting.map((c) => <article key={c.id}><h3>Hỏi về {c.name.toLowerCase()}</h3><p>{tender.askReasons[c.id]}</p>
        <details><summary>Đọc văn bản</summary><p className="letter">{tender.letters[c.id]}</p></details><Approve tender={tender} c={c} /></article>)}
      {!fixedRole(currentAccount()) && <button type="button" className="quiet flush" onClick={() => setRole("staff")}>Về vai nhân viên</button>}
    </section>
  );
}
