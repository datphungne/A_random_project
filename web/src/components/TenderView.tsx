"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { evaluate } from "@/lib/evaluate";
import type { Data, Tender } from "@/lib/model";
import { daysUntil, todayIso } from "@/lib/dates";
import { summary } from "@/lib/explain";
import { money } from "@/lib/format";
import { TRIAL_TENDER } from "@/lib/seed";
import { useAccount } from "@/lib/session";
import { useData } from "@/lib/store";
import { Approvals } from "./AskFlow";
import { CheckStep } from "./CheckStep";
import { CriterionPanel } from "./CriterionPanel";
import { DraftStep } from "./DraftStep";
import { Gate } from "./Gate";
import { More } from "./More";
import type { Tab } from "./More";
import { PageView } from "./PageView";
import { PinnedName } from "./PinnedName";
import { RoutePanel } from "./RoutePanel";
import { useTone } from "./Shell";
import { Verdict } from "./Verdict";

const TABS: Tab[] = ["ways", "invite", "ask", "sweep", "dates", "buyer", "versions", "history"];
const STEPS = [{ id: null, label: "Xét điều kiện", short: "Xét" }, { id: "draft", label: "Soạn hồ sơ", short: "Soạn" }, { id: "check", label: "Soát và nộp", short: "Soát, nộp" }] as const;
function Steps({ tender, step }: { tender: Tender; step: string | null }) {
  return <nav className="steps-nav" aria-label="Các bước của gói thầu">{STEPS.map((s, i) => <Link key={s.label} href={`/tender?id=${tender.id}${s.id ? `&step=${s.id}` : ""}`} aria-current={step === s.id ? "step" : undefined}><i aria-hidden="true">{i + 1}</i><span className="long">{s.label}</span><span className="short">{s.short}</span></Link>)}</nav>;
}

function Opened({ data, tender, step, askId, firstTab }: { data: Data; tender: Tender; step: "draft" | "check" | null; askId: string | null; firstTab: Tab | null }) {
  const e = evaluate(data, tender);
  const firstOpen = e.criteria.find((c) => e.scores[c.id] === "blocked") ?? e.criteria.find((c) => e.scores[c.id] !== "met") ?? e.criteria[0];
  const [selected, setSelected] = useState<string | null>(askId ?? firstOpen?.id ?? null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [paper, setPaper] = useState<{ page: number; quote: string } | null>(null);
  const [asking, setAsking] = useState(askId !== null);
  const [tab, setTab] = useState<Tab | null>(askId ? "criterion" : firstTab);
  const [full, setFull] = useState(askId !== null || firstTab !== null);
  const guest = useAccount()?.guest === true;
  const select = (id: string, ask = false) => {
    setSelected(id);
    setFull(true);
    setAsking(ask);
    setTab("criterion");
    // Trên điện thoại phần chi tiết nằm dưới, bấm việc xong phải thấy nó
    requestAnimationFrame(() => document.querySelector(".source")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  // Mở bằng đường dẫn có sẵn mục thì đưa thẳng tới phần vừa chọn
  useEffect(() => {
    if (firstTab || askId) (document.querySelector(askId ? ".ask" : ".more") ?? document.querySelector(".more"))?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [firstTab, askId]);
  const criterion = e.criteria.find((c) => c.id === selected) ?? firstOpen;
  const unsure = !Object.values(e.alone).includes("blocked");
  useTone(e.allMet ? "green" : unsure ? "steel" : "red");
  const openPage = (page: number, quote: string) => { setPaper({ page, quote }); dialog.current?.showModal(); };
  const days = tender.closing ? daysUntil(tender.closing, todayIso()) : null;
  const left = days === null || tender.submittedAt ? null : days < 0 ? "Đã đóng thầu" : `Còn ${days} ngày`;
  const head = <><div className="stage-title"><Link href="/tenders" className="quiet flush">Tất cả gói thầu</Link><p>{tender.name}</p>{left && <span className="days-left">{left}</span>}<Link href={`/import?tender=${tender.id}`} className="quiet">{tender.fileId ? "Nạp bản sửa đổi" : "Nạp hồ sơ PDF"}</Link><Steps tender={tender} step={step} /></div><PinnedName name={tender.name} left={left} /></>;
  const sheet = (
    <dialog ref={dialog} className="sheet" aria-label="Trang gốc" onClose={() => setPaper(null)} onClick={(ev) => { if (ev.target === dialog.current) dialog.current?.close(); }}>
      <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Đóng</button>
      {paper && tender.fileId && <PageView fileId={tender.fileId} page={paper.page} quote={paper.quote} />}
    </dialog>
  );
  if (step) return <main className="page step">{head}{step === "draft" ? <DraftStep data={data} tender={tender} evaluation={e} /> : <CheckStep data={data} tender={tender} evaluation={e} onOpen={openPage} />}{sheet}</main>;
  const director = data.role === "director";
  return (
    <main className="stage work-stage" data-jump={firstTab !== null || askId !== null}>
      {head}
      <Verdict can={e.allMet} unsure={unsure} />
      <div className="stage-sum">{guest && tender.id === TRIAL_TENDER && data.sample && <p className="role">Bạn là {data.company.name}, muốn dự gói {tender.value ? money(tender.value) : ""} này.</p>}<p>{summary(e)}</p></div>
      <div className="stage-main">
        {director && <Approvals tender={tender} />}
        {director && !full ? <button type="button" className="quiet flush see-all" onClick={() => setFull(true)}>Xem từng điều kiện</button> : <>
        <Gate evaluation={e} data={data} tender={tender} selected={tab === "criterion" ? criterion?.id ?? null : null} onSelect={select} />
        <More data={data} tender={tender} evaluation={e} criterion={criterion} tab={tab} onTab={setTab} onSelect={select} onOpen={openPage}>
          {criterion && <CriterionPanel key={criterion.id} data={data} tender={tender} evaluation={e} criterion={criterion} asking={asking} onOpenPage={() => { if (criterion.page) openPage(criterion.page, criterion.quote); }} />}
        </More></>}
      </div>
      <RoutePanel data={data} tender={tender} evaluation={e} onSelect={select} guest={guest} />
      {sheet}
    </main>
  );
}

export function TenderView() {
  const data = useData();
  const params = useSearchParams();
  const id = params.get("id");
  if (!data) return null;
  const tender = data.tenders.find((t) => t.id === id);
  if (!tender) return <main className="page"><div className="empty"><h1>Không tìm thấy gói thầu này</h1><p>Dữ liệu chỉ có trên trình duyệt đã tạo ra nó. <Link href="/tenders">Về danh sách</Link></p></div></main>;
  const step = params.get("step");
  const ask = params.get("ask");
  const tab = TABS.find((t) => t === params.get("tab")) ?? null;
  return <Opened key={`${tender.id}${ask ?? ""}${tab ?? ""}`} data={data} tender={tender} step={step === "draft" || step === "check" ? step : null} askId={ask} firstTab={tab} />;
}
