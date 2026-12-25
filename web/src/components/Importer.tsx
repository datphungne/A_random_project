"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, DragEvent } from "react";
import { ApiError, STAGES, api } from "@/lib/api";
import type { Progress, Stage } from "@/lib/api";
import { confirmByRule } from "@/lib/api/check";
import { needsReview } from "@/lib/evaluate";
import { compareVersions, extract } from "@/lib/extract";
import type { Criterion, Extraction } from "@/lib/extract";
import { money } from "@/lib/format";
import { KIND_LABEL, currentVersion, newId } from "@/lib/model";
import type { Tender } from "@/lib/model";
import { ocrPages } from "@/lib/ocr";
import { MAX_BYTES, fetchSample, saveFile, saveText } from "@/lib/pdf";
import { quotaLeft } from "@/lib/plans";
import { SAMPLE_FILE, blankTender } from "@/lib/seed";
import { update, updateTender, useData } from "@/lib/store";
import { CriterionEditor } from "./CriterionEditor";
import { PageView } from "./PageView";

interface Draft { fileId: string; fileName: string; pages: string[]; found: Extraction; criteria: Criterion[]; ms: number; analysisId: string | null; checker: string }
type Step = { kind: "choose"; error?: string } | { kind: "reading"; progress: Progress } | { kind: "review"; draft: Draft };

function Choose({ error, left, onFile, onSample }: { error?: string; left: number | null; onFile: (f: File) => void; onSample: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); };
  return (
    <div className="drop" data-over={over} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
      <h2>Thả tệp PDF vào đây</h2>
      <p>{api.mode === "browser" ? "Tệp được đọc ngay trong trình duyệt, không gửi đi đâu." : "Hồ sơ mời thầu được đọc trên máy chủ của chúng tôi."}</p>
      <p className="fine">Tối đa {MAX_BYTES / 1024 / 1024} MB, nhận cả bản scan.{left !== null && ` Mỗi gói mới dùng 1 lượt phân tích, bạn còn ${left} lượt.`}</p>
      <div className="actions"><button type="button" className="primary" onClick={() => input.current?.click()}>Chọn tệp PDF</button>
        <button type="button" className="secondary" onClick={onSample}>Dùng hồ sơ thật 171 trang</button></div>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
      {error && <p className="alert" role="alert">{error}</p>}
    </div>
  );
}

const STAGE_LABEL: Record<Stage, { now: string; name: string; note: string }> = {
  read: { name: "Đọc", now: "Đang đọc", note: "Lấy chữ từng trang" }, extract: { name: "Trích", now: "Đang trích tiêu chí", note: "Tìm yêu cầu năng lực kèm trang" },
  confirm: { name: "Kiểm", now: "Đang kiểm chéo", note: "So lại câu trích và con số" }, match: { name: "Đối chiếu", now: "Đang đối chiếu", note: "So với kho năng lực" },
};
function Reading({ progress: { stage, done, total }, onStop }: { progress: Progress; onStop: () => void }) {
  const at = STAGES.indexOf(stage);
  const columns = Math.max(8, Math.ceil(Math.sqrt(total * 4.4)));
  return (
    <div className="reading"><h2 aria-live="polite">{!total ? "Đang mở tệp" : stage === "read" ? `Đã đọc ${done}/${total} trang` : STAGE_LABEL[stage].now}</h2>
      <ol className="stages">{STAGES.map((s, i) => <li key={s} data-state={i < at ? "done" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}><b>{STAGE_LABEL[s].name}</b><span>{STAGE_LABEL[s].note}</span></li>)}</ol>
      {stage === "read" && <div className="pages live" aria-hidden="true" style={{ "--cols": columns } as CSSProperties}>{Array.from({ length: Math.min(total, 600) }, (_, i) => <i key={i} data-read={i < done} />)}</div>}
      <button type="button" className="quiet flush" onClick={onStop}>Dừng lại</button></div>
  );
}

/** Trang scan: đọc ngay trên máy, chậm nhưng không gửi tệp đi đâu. */
function Scan({ draft, onRead }: { draft: Draft; onRead: (pages: string[]) => void }) {
  const list = draft.found.scannedPages;
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState("");
  const stop = useRef(false);
  const start = async () => {
    stop.current = false;
    setDone(0); setError("");
    try {
      const pages = await ocrPages(draft.fileId, draft.pages, list, setDone, () => stop.current);
      if (draft.fileId !== SAMPLE_FILE) await saveText(draft.fileId, pages);
      onRead(pages);
    } catch (e) { console.error(e); setDone(null); setError("Không nhận dạng được chữ trong tệp này."); }
  };
  if (done !== null) return <div className="scan"><p role="status">Đang đọc trang scan {Math.min(done + 1, list.length)}/{list.length}</p><progress max={list.length} value={done} /><button type="button" className="quiet" onClick={() => { stop.current = true; }}>Dừng, dùng phần đã đọc</button></div>;
  return <div className="scan"><p>{list.length === 1 ? `Trang ${list[0]} là ảnh, chưa có chữ.` : `${list.length} trang là ảnh, chưa có chữ.`}</p><button type="button" className="secondary" onClick={() => void start()}>Nhận dạng chữ</button>{error && <p role="alert" className="alert">{error}</p>}
    <p className="fine">Mỗi trang mất vài giây. Chữ nhận dạng có thể sai, hãy đối chiếu trang gốc.</p></div>;
}

function Review({ draft, existing, onPages, left }: { draft: Draft; existing: Tender | null; onPages: (pages: string[]) => void; left: number }) {
  const router = useRouter();
  const [criteria, setCriteria] = useState(draft.criteria);
  const [active, setActive] = useState<string | null>(draft.criteria[0]?.id ?? null);
  const [name, setName] = useState(existing?.name ?? draft.found.name ?? draft.fileName.replace(/\.pdf$/i, ""));
  const [closing, setClosing] = useState(existing?.closing ?? "");
  const [value, setValue] = useState(existing?.value ? String(existing.value / 1e6) : "");
  const current = criteria.find((c) => c.id === active);
  const changes = existing ? compareVersions(currentVersion(existing).criteria, criteria) : [];
  const leftovers = draft.found.leftovers.filter((l) => !criteria.some((c) => c.quote === l.text));
  const scanned = draft.found.scannedPages.length;
  const replace = (next: Criterion) => setCriteria(criteria.map((c) => (c.id === next.id ? next : c)));
  // Người dùng tự sửa hoặc tự thêm thì chính họ là người đối chiếu
  const edit = (next: Criterion) => replace({ ...next, review: "person" });
  const waiting = criteria.filter(needsReview).length;
  const add = (text = "", page: number | null = null) => {
    const id = `tu-them-${newId()}`;
    setCriteria([...criteria, { id, field: id, name: text ? `${text.slice(0, 48).trim()}…` : "Tiêu chí mới", op: "true", value: true, jv: "total", page, quote: text, review: "person" }]);
    setActive(id);
  };
  const save = () => {
    const at = new Date().toISOString();
    const base = { closing: closing || null, value: Number(value) > 0 ? Number(value) * 1e6 : null, fileId: draft.fileId, pageCount: draft.pages.length, analysisId: draft.analysisId };
    if (existing) {
      const touched = changes.filter((c) => c.kind !== "same").map((c) => (c.after ?? c.before)!);
      const drop = new Set(touched.map((c) => c.id));
      updateTender(existing.id, (t) => ({ ...t, ...base, name, confirmedAt: null,
        answers: Object.fromEntries(Object.entries(t.answers).filter(([id]) => !drop.has(id))),
        askReasons: Object.fromEntries(Object.entries(t.askReasons).filter(([id]) => !drop.has(id))),
        versions: [...t.versions, { id: newId(), label: `Bản sửa ${t.versions.length}`, at, criteria }] }),
      touched.length ? `Nạp bản sửa đổi, chấm lại: ${touched.map((c) => c.name).join(", ")}.` : "Nạp bản sửa đổi, không tiêu chí nào thay đổi.");
      router.push(`/tender?id=${existing.id}`);
      return;
    }
    const id = newId();
    const edited = compareVersions(draft.criteria, criteria).filter((c) => c.kind !== "same").map((c) => (c.after ?? c.before)!.name);
    update((d) => ({ ...d, used: d.used + 1, tenders: [...d.tenders, { ...blankTender(id), ...base, name, kind: draft.found.kind, versions: [{ id: newId(), label: "Bản gốc", at, criteria }],
      log: [{ at, text: `Đọc ${draft.pages.length} trang, trích ${criteria.length} tiêu chí${waiting ? `, ${waiting} chưa đối chiếu` : ""}.${edited.length ? ` Đã sửa tay: ${edited.join(", ")}.` : ""}` }] }] }));
    router.push(`/tender?id=${id}`);
  };
  return (
    <div className="review">
      <section>
        <p className="review-sum">{criteria.length ? `Đọc ${draft.pages.length} trang trong ${(draft.ms / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giây. ${waiting ? `${waiting} tiêu chí chưa khớp nguồn, cần bạn xem.` : `Cả ${criteria.length} tiêu chí đã được ${draft.checker === "Quy tắc" ? "kiểm chéo bằng quy tắc" : `${draft.checker} xác nhận`}. Bạn vẫn nên xem lại trước khi chấm.`}` : "Không tìm thấy bảng tiêu chuẩn năng lực theo mẫu. Bạn có thể tự thêm tiêu chí bên dưới."}</p>
        {scanned > 0 && <Scan draft={draft} onRead={onPages} />}
        {existing && <div className="changes"><h2>So với bản trước</h2><ul>{changes.map((c) => { const it = (c.after ?? c.before)!; return <li key={it.id} data-kind={c.kind}><b>{it.name}</b><span>{{ same: "Giữ nguyên", changed: "Đã đổi, sẽ chấm lại", added: "Mới thêm", removed: "Đã bỏ" }[c.kind]}</span></li>; })}</ul></div>}
        <div className="edit-grid head">
          <label className="wide"><span>Tên gói thầu</span><textarea rows={2} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label><span>Ngày đóng thầu</span><input type="date" value={closing} onChange={(e) => setClosing(e.target.value)} /></label>
          <label><span>Giá gói thầu (triệu đồng)</span><input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} /></label>
          <p className="fine wide">Loại gói: {KIND_LABEL[existing?.kind ?? draft.found.kind]}. Ngày và giá thường nằm trong thông báo mời thầu, không có trong tệp hồ sơ.</p>
        </div>
        <ol className="crit-list">
          {criteria.map((c) => {
            const ok = !needsReview(c);
            return (
              <li key={c.id} data-active={c.id === active}>
                <button type="button" aria-expanded={c.id === active} onClick={() => setActive(c.id === active ? null : c.id)}>
                  <b>{c.name}</b><span>{c.op === ">=" ? `Từ ${money(c.value as number)}` : "Phải đáp ứng"}</span>
                  <em data-ok={ok}>{c.review === "person" ? "Bạn đã đối chiếu" : ok ? `Khớp trang ${c.page}` : "Cần bạn xem"}</em></button>
                {c.id === active && !ok && <div className="source-check"><p>{c.reviewNote}</p><button type="button" className="secondary" onClick={() => edit(c)}>Đúng như trang gốc</button></div>}
                {c.id === active && <CriterionEditor criterion={c} onChange={edit} onRemove={() => { setCriteria(criteria.filter((x) => x.id !== c.id)); setActive(null); }} />}
              </li>
            );
          })}
        </ol>
        <button type="button" className="quiet" onClick={() => add()}>Tự thêm tiêu chí</button>
        {leftovers.length > 0 && (
          <details className="leftovers" open><summary>{leftovers.length} câu khác có thể là yêu cầu bắt buộc</summary>
            <ul>{leftovers.map((l, i) => <li key={i}><p><b>Trang {l.page}</b> {l.text}</p><button type="button" className="quiet" onClick={() => add(l.text, l.page)}>Thêm</button></li>)}</ul></details>
        )}
        <div className="save"><button type="button" className="primary big" disabled={!criteria.length || !name.trim() || (!existing && left === 0)} onClick={save}>{existing ? "Áp dụng bản sửa và chấm lại" : "Chấm gói này"}</button>{waiting > 0 && <p className="fine">{waiting} tiêu chí chưa đối chiếu sẽ ghi Chưa rõ, không ghi Đạt.</p>}{!existing && left === 0 && <p>Hết lượt phân tích. <Link href="/account">Chọn gói dùng</Link></p>}</div>
      </section>
      <aside>{current?.page && current.page <= draft.pages.length ? <PageView fileId={draft.fileId} page={current.page} quote={current.quote} /> : <p className="fine">Chọn một tiêu chí có số trang để xem trang gốc.</p>}</aside>
    </div>
  );
}

export function Importer() {
  const data = useData();
  const tenderId = useSearchParams().get("tender");
  const existing = data?.tenders.find((t) => t.id === tenderId) ?? null;
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  async function read(file: Blob, fileName: string, sample: boolean) {
    if (!sample && file.type !== "application/pdf" && !/\.pdf$/i.test(fileName)) return setStep({ kind: "choose", error: "Tệp này không phải PDF." });
    if (file.size > MAX_BYTES) return setStep({ kind: "choose", error: "Tệp lớn hơn 60 MB." });
    running.current?.abort();
    const control = new AbortController();
    running.current = control;
    setStep({ kind: "reading", progress: { stage: "read", done: 0, total: 0 } });
    try {
      const began = performance.now();
      const { pages, analysisId, checker, ...found } = await api.analyze(file, (progress) => { if (!control.signal.aborted) setStep({ kind: "reading", progress }); }, control.signal);
      const ms = performance.now() - began;
      const fileId = sample ? SAMPLE_FILE : newId();
      if (!sample) await saveFile(fileId, file);
      if (control.signal.aborted) return;
      const manual = existing ? currentVersion(existing).criteria.filter((c) => c.field.startsWith("tu-them-")) : [];
      setStep({ kind: "review", draft: { fileId, fileName, pages, found, criteria: [...found.criteria, ...manual], ms, analysisId, checker } });
    } catch (error) {
      if (control.signal.aborted) return;
      console.error(error);
      if (error instanceof ApiError) return setStep({ kind: "choose", error: error.message });
      const locked = error instanceof Error && error.name === "PasswordException";
      setStep({ kind: "choose", error: locked ? "Tệp có mật khẩu. Hãy gỡ mật khẩu rồi thử lại." : "Không đọc được tệp này. Tệp có thể bị hỏng." });
    }
  }
  const readSample = () => fetchSample().then((b) => read(b, "ho-so-mau.pdf", true)).catch((e: unknown) => { console.error(e); setStep({ kind: "choose", error: "Không tải được hồ sơ mẫu." }); });

  return (
    <main className="page">
      <Link href={existing ? `/tender?id=${existing.id}` : "/tenders"} className="quiet flush">{existing ? "Về gói thầu" : "Tất cả gói thầu"}</Link>
      <div className="page-head"><h1>{existing ? "Nạp bản sửa đổi" : "Thêm hồ sơ mời thầu"}</h1></div>
      {step.kind === "choose" && <Choose error={step.error} left={data && !existing ? quotaLeft(data) : null} onFile={(f) => void read(f, f.name, false)} onSample={() => void readSample()} />}
      {step.kind === "reading" && <Reading progress={step.progress} onStop={() => { running.current?.abort(); setStep({ kind: "choose" }); }} />}
      {step.kind === "review" && <Review key={step.draft.pages.join("").length} draft={step.draft} existing={existing} left={data ? quotaLeft(data) : 0} onPages={(pages) => { const found = extract(pages, true); setStep({ kind: "review", draft: { ...step.draft, analysisId: null, checker: "Quy tắc", pages, found, criteria: confirmByRule(pages, found.criteria, step.draft.found.scannedPages) } }); }} />}
    </main>
  );
}
