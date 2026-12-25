"use client";
import Link from "next/link";
import { todayIso } from "@/lib/dates";
import type { Evaluation } from "@/lib/evaluate";
import type { Data, Guarantee, Tender } from "@/lib/model";
import { blankGuarantee, blockerText, blockers, canSubmit, fixAt, preflight } from "@/lib/preflight";
import type { Check } from "@/lib/preflight";
import { updateTender } from "@/lib/store";
import { Answers, useDossier } from "./AskDossier";
import type { OpenPage } from "./AskDossier";

const MARK = { fatal: "✕", fix: "!", ok: "✓", blank: "…" } as const;
function List({ items, tender }: { items: Check[]; tender: Tender }) {
  return <ul className="checks">{items.map((c) => { const level = c.level === "fatal" && c.blank ? "blank" : c.level, fix = fixAt(c, tender); return <li key={c.id} data-level={level}><i aria-hidden="true">{MARK[level]}</i><div><b>{c.title}</b><span>{c.detail}</span></div>{fix && <Link href={fix.href}>{fix.label}</Link>}</li>; })}</ul>;
}

function Submitted({ tender }: { tender: Tender }) {
  const set = (result: "won" | "lost" | null, note: string) => updateTender(tender.id, (t) => ({ ...t, result }), note);
  return <div className="done"><h2>{tender.result === "won" ? "Trúng thầu" : tender.result === "lost" ? "Không trúng lần này" : "Đã nộp hồ sơ"}</h2>
    {tender.result ? <p>{tender.result === "won" ? <>Làm xong nhớ thêm hợp đồng này vào <Link href="/vault">kho năng lực</Link>.</> : "Phương án và hồ sơ vẫn được giữ để dùng lại."}</p>
      : <><p>Có kết quả thì ghi lại ở đây.</p><div className="actions"><button type="button" className="secondary" onClick={() => set("won", "Kết quả: trúng thầu.")}>Trúng thầu</button><button type="button" className="secondary" onClick={() => set("lost", "Kết quả: không trúng.")}>Không trúng</button></div></>}
    <button type="button" className="quiet flush" onClick={() => updateTender(tender.id, (t) => ({ ...t, submittedAt: null, result: null }), "Mở lại hồ sơ sau khi đánh dấu đã nộp.")}>Mở lại để sửa</button></div>;
}

export function CheckStep({ data, tender, evaluation: e, onOpen }: { data: Data; tender: Tender; evaluation: Evaluation; onOpen: OpenPage }) {
  const checks = preflight(data, tender, e, todayIso());
  const of = (level: Check["level"]) => checks.filter((c) => c.level === level);
  const [fix, ok] = [of("fix"), of("ok")];
  const { wrong, blank } = blockers(checks);
  const g = tender.guarantee ?? blankGuarantee();
  const { state, ask } = useDossier(tender);
  const set = (patch: Partial<Guarantee>) => updateTender(tender.id, (t) => ({ ...t, guarantee: { ...(t.guarantee ?? blankGuarantee()), ...patch } }));
  const amount = (key: "amount" | "needAmount", label: string, hint: string) => <label><span>{label}</span><input inputMode="numeric" placeholder={hint} value={g[key] === null ? "" : g[key].toLocaleString("vi-VN")} onChange={(ev) => set({ [key]: Number(ev.target.value.replace(/\D/g, "").slice(0, 14)) || null })} /></label>;
  const text = (key: "words" | "beneficiary" | "bidder", label: string, hint: string) => <label className="wide"><span>{label}</span><input value={g[key]} placeholder={hint} onChange={(ev) => set({ [key]: ev.target.value })} /></label>;
  const date = (key: "validUntil" | "needUntil", label: string) => <label><span>{label}</span><input type="date" value={g[key] ?? ""} onChange={(ev) => set({ [key]: ev.target.value || null })} /></label>;
  const sign = (id: string, label: string) => <label className="proof"><input type="checkbox" checked={tender.signed.includes(id)} onChange={() => updateTender(tender.id, (t) => ({ ...t, signed: t.signed.includes(id) ? t.signed.filter((x) => x !== id) : [...t.signed, id] }))} /><span>{label}</span></label>;
  if (tender.submittedAt) return <div className="step-grid"><Submitted tender={tender} /></div>;
  return (
    <div className="step-grid check-grid">
      <section className="step-form"><h1>{blockerText(checks)}</h1><p className="fine">Tự lưu khi bạn gõ.</p>
        <fieldset className="edit-grid plain"><legend>Chép từ thư bảo lãnh</legend>{amount("amount", "Số tiền bằng số (đồng)", "Ví dụ: 19.500.000")}{date("validUntil", "Hiệu lực đến")}{text("words", "Số tiền bằng chữ", "Mười chín triệu năm trăm nghìn đồng")}{text("beneficiary", "Đơn vị thụ hưởng", "Đúng tên bên mời thầu")}{text("bidder", "Tên nhà thầu", "Đúng tên trong đơn dự thầu")}</fieldset>
        <fieldset className="edit-grid plain"><legend>Hồ sơ mời thầu yêu cầu</legend>{amount("needAmount", "Mức bảo lãnh (đồng)", "Ví dụ: 19.500.000")}{date("needUntil", "Hiệu lực ít nhất đến")}</fieldset>
        {tender.fileId && <button type="button" className="quiet flush" onClick={() => void ask("Giá trị và hiệu lực bảo đảm dự thầu")}>Tìm hai mức này trong hồ sơ</button>}
        <Answers state={state} onOpen={onOpen} />
        <div className="signs">{sign("bid", "Đơn dự thầu đã ký")}{e.partner && sign("jv", "Thỏa thuận liên danh đã ký")}</div>
      </section>
      <section className="step-side" aria-live="polite">
        {wrong.length + blank.length > 0 && <div className="must"><h2>Phải xong mới được nộp</h2>{wrong.length > 0 && <List items={wrong} tender={tender} />}{blank.length > 0 && <List items={blank} tender={tender} />}</div>}
        {fix.length > 0 && <><h2>Nên bổ sung, không chặn nộp</h2><List items={fix} tender={tender} /></>}
        {ok.length > 0 && <details className="cases"><summary>{ok.length} mục đã ổn</summary><List items={ok} tender={tender} /></details>}
        <button type="button" className="primary big" disabled={!canSubmit(checks)} onClick={() => updateTender(tender.id, (t) => ({ ...t, submittedAt: new Date().toISOString() }), "Đánh dấu đã nộp hồ sơ dự thầu.")}>Tôi đã nộp hồ sơ</button>
        {!canSubmit(checks) && <p className="fine">Nút này mở khi xong hết các mục phía trên cùng.</p>}
        <p className="fine">Bạn tự nộp trên hệ thống đấu thầu, ứng dụng không nộp thay.</p>
      </section>
    </div>
  );
}
