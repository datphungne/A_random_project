"use client";
import Link from "next/link";
import { useState } from "react";
import { askDates, daysUntil, showDate, todayIso } from "@/lib/dates";
import { evaluate } from "@/lib/evaluate";
import type { Evaluation, Outcome } from "@/lib/evaluate";
import { KIND_LABEL } from "@/lib/model";
import type { Tender } from "@/lib/model";
import { useData } from "@/lib/store";
import { MiniGate } from "./Gate";

export const OUTCOME_LABEL: Record<Outcome, string> = { can: "WE CAN BID", confirm: "Đủ, chờ bạn chốt", check: "Cần kiểm tra", blocked: "CAN’T BID" };
type Filter = "all" | "can" | "fixable" | "check" | "stuck";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tất cả" }, { id: "can", label: "Dự được" }, { id: "fixable", label: "Còn cách" }, { id: "check", label: "Cần kiểm tra" }, { id: "stuck", label: "Chưa có cách" },
];

function group(e: Evaluation): Filter {
  if (e.outcome === "can" || e.outcome === "confirm") return "can";
  if (e.outcome === "check") return "check";
  return e.routes.length ? "fixable" : "stuck";
}

function Deadline({ tender, blocked }: { tender: Tender; blocked: boolean }) {
  if (!tender.closing) return <span className="row-date">Chưa có ngày đóng thầu</span>;
  const left = daysUntil(tender.closing, todayIso());
  if (left < 0) return <span className="row-date">Đã đóng thầu {showDate(tender.closing)}</span>;
  const ask = blocked && tender.value ? askDates(tender.closing, tender.value).recommended : null;
  return <span className="row-date"><b>Còn {left} ngày</b>{`Đóng thầu ${showDate(tender.closing)}`}{ask && ask >= todayIso() && <span>Nên hỏi trước {showDate(ask)}</span>}</span>;
}

function Row({ tender, evaluation: e }: { tender: Tender; evaluation: Evaluation }) {
  const route = e.outcome === "blocked" && e.routes[0];
  return (
    <li>
      <Link href={`/tender?id=${tender.id}`} className="row" data-outcome={e.outcome}>
        <MiniGate evaluation={e} />
        <span className="row-main"><b>{tender.name}</b><span>{KIND_LABEL[tender.kind]}{tender.pageCount ? `, ${tender.pageCount} trang` : ""}</span></span>
        <span className="row-route"><b className="row-outcome">{tender.result === "won" ? "Trúng thầu" : tender.result === "lost" ? "Không trúng" : tender.submittedAt ? "Đã nộp" : OUTCOME_LABEL[e.outcome]}</b>
          <span>{route ? `Còn ${route.actions.length} việc là dự được` : e.outcome === "blocked" ? "Chưa thấy cách nào đủ" : ""}</span></span>
        <Deadline tender={tender} blocked={e.outcome === "blocked"} />
      </Link>
    </li>
  );
}

export function TenderList() {
  const data = useData();
  const [filter, setFilter] = useState<Filter>("all");
  if (!data) return null;
  const rows = data.tenders.map((tender) => ({ tender, evaluation: evaluate(data, tender) }))
    .sort((a, b) => (a.tender.closing ?? "9999").localeCompare(b.tender.closing ?? "9999"));
  const shown = rows.filter((r) => filter === "all" || group(r.evaluation) === filter);
  return (
    <main className="page">
      <div className="page-head"><h1>Gói nào mình dự được?</h1><div className="actions"><Link href="/radar" className="secondary as-link">Săn gói</Link><Link href="/import" className="primary as-link">Thêm hồ sơ mời thầu</Link></div></div>
      {rows.length === 0 ? (
        <div className="empty"><h2>Chưa có gói thầu nào</h2>
          <p>Khai <Link href="/vault">kho năng lực</Link> một lần, rồi thêm tệp PDF hồ sơ mời thầu. Kết quả có sau vài giây.</p></div>
      ) : (
        <>
          <div className="filters" role="group" aria-label="Lọc gói thầu">
            {FILTERS.map((f) => {
              const n = f.id === "all" ? rows.length : rows.filter((r) => group(r.evaluation) === f.id).length;
              return (n > 0 || filter === f.id) && <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label} <span>{n}</span></button>;
            })}
          </div>
          <ul className="rows">{shown.map((r) => <Row key={r.tender.id} {...r} />)}</ul>
          {shown.length === 0 && <p className="fine">Không có gói nào trong nhóm này.</p>}
        </>
      )}
    </main>
  );
}
