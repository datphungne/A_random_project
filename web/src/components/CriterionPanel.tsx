"use client";
import Link from "next/link";
import { useState } from "react";
import { eligibleContracts, isCompanyField, looksSimilar, needsReview } from "@/lib/evaluate";
import type { Evaluation } from "@/lib/evaluate";
import { gapOf } from "@/lib/explain";
import type { Criterion } from "@/lib/extract";
import { FIELD_GLOSS } from "@/lib/glossary";
import { money } from "@/lib/format";
import type { CompanyProfile, Data, FactKey, Tender } from "@/lib/model";
import { confirmSource, updateTender } from "@/lib/store";
import { Ask } from "./AskFlow";

function have(c: Criterion, data: Data, tender: Tender, e: Evaluation): string[] {
  const need = c.value as number;
  const best = (p: CompanyProfile) => Math.max(0, ...eligibleContracts(p, c).filter((k) => tender.similar[k.id]).map((k) => k.value));
  const undecided = (p: CompanyProfile) => best(p) === 0 && eligibleContracts(p, c).some((k) => tender.similar[k.id] === undefined);
  if (c.field === "largest_similar_contract") {
    if (undecided(data.company)) return ["Chưa xác nhận hợp đồng nào là tương tự"];
    if (!e.partner) return [money(best(data.company))];
    const part = c.jv === "each_share" ? tender.share / 100 : 1;
    const rest = c.jv === "each_share" ? 1 - tender.share / 100 : 1;
    return [`${data.company.name} có ${money(best(data.company))}, cần ${money(need * part)}`, undecided(e.partner) ? `${e.partner.name}: chưa xác nhận hợp đồng tương tự` : `${e.partner.name} có ${money(best(e.partner))}, cần ${money(need * rest)}`];
  }
  const show = (p: CompanyProfile) => {
    const v = p.facts[c.field as FactKey];
    const text = v === undefined ? "chưa khai" : typeof v === "number" ? money(v) : v ? "có" : "không";
    return `${text}${v !== undefined && !p.verified.includes(c.field) ? ", chưa xem giấy gốc" : ""}`;
  };
  return e.partner ? [`${data.company.name}: ${show(data.company)}`, `${e.partner.name}: ${show(e.partner)}`] : [show(data.company).replace(/^./, (x) => x.toUpperCase())];
}

function SimilarPicker({ company, tender, c }: { company: CompanyProfile; tender: Tender; c: Criterion }) {
  const pool = eligibleContracts(company, c);
  const set = (id: string, value: boolean) => updateTender(tender.id, (t) => ({ ...t, similar: { ...t.similar, [id]: value } }));
  return (
    <fieldset className="similar"><legend>Hợp đồng nào của {company.name} là tương tự?</legend>
      {pool.length === 0 && <p className="fine">Không có hợp đồng nào{c.sinceYear ? ` từ năm ${c.sinceYear}` : ""} trong <Link href="/vault">kho năng lực</Link>.</p>}
      {pool.map((k) => {
        const answer = tender.similar[k.id];
        return <div key={k.id}><span><b>{k.name}</b> {money(k.value)}, {k.year}{answer === undefined && looksSimilar(k.nature, c.nature) ? ". Có vẻ tương tự" : ""}</span>
          <span className="yesno"><button type="button" aria-pressed={answer === true} onClick={() => set(k.id, true)}>Tương tự</button><button type="button" aria-pressed={answer === false} onClick={() => set(k.id, false)}>Không</button></span></div>;
      })}
    </fieldset>
  );
}

interface Props { data: Data; tender: Tender; evaluation: Evaluation; criterion: Criterion; asking: boolean; onOpenPage: () => void }

export function CriterionPanel({ data, tender, evaluation: e, criterion: c, asking, onOpenPage }: Props) {
  const status = e.scores[c.id];
  const companyField = isCompanyField(c.field);
  const answer = (value: boolean) => updateTender(tender.id, (t) => ({ ...t, answers: { ...t.answers, [c.id]: value } }));
  // Chỉ tính lúc mở, để danh sách không tự gập khi đang chọn dở
  const [undecided] = useState(() => gapOf(c, e, data, tender)?.kind === "similar");
  const hasPage = Boolean(c.page && tender.fileId);
  return (
    <section className="source" data-status={status}>
      <div className="source-text"><h2>{c.name}</h2>{!c.page && <p className="source-origin">Chưa có trang nguồn</p>}
        <blockquote>{c.quote || "Chưa có câu trích."}</blockquote>
        {FIELD_GLOSS[c.field] && <p className="source-gloss">Nghĩa là: {FIELD_GLOSS[c.field]}</p>}
        {hasPage && <button type="button" className="quiet flush" onClick={onOpenPage}>Mở trang gốc</button>}</div>
      <dl>{c.op === ">=" && <div><dt>Cần</dt><dd>{money(c.value as number)}</dd></div>}{companyField && <div><dt>Hiện có</dt>{have(c, data, tender, e).map((line) => <dd key={line}>{line}</dd>)}</div>}</dl>
      <div className="source-work">
        {needsReview(c) && <div className="source-check"><p>{c.reviewNote || "Hai bước đọc chưa khớp nhau."} Chưa đối chiếu thì chưa ghi Đạt.</p><button type="button" className="secondary" onClick={() => confirmSource(tender.id, c.id, true)}>Đúng như trang gốc</button></div>}
        {c.field === "largest_similar_contract" && <details className="pick" open={undecided}><summary>{undecided ? "Chọn hợp đồng tương tự" : "Đổi hợp đồng tương tự"}</summary><SimilarPicker company={data.company} tender={tender} c={c} />{e.partner && <SimilarPicker company={e.partner} tender={tender} c={c} />}</details>}
        {!companyField && <div className="yesno-line"><span>Công ty mình đáp ứng yêu cầu này không?</span><span className="yesno"><button type="button" aria-pressed={tender.answers[c.id] === true} onClick={() => answer(true)}>Có</button><button type="button" aria-pressed={tender.answers[c.id] === false} onClick={() => answer(false)}>Không</button></span></div>}
        {companyField && status === "unclear" && c.field !== "largest_similar_contract" && <p>Số liệu này nằm trong <Link href="/vault">kho năng lực</Link>.</p>}
        {(e.alone[c.id] === "blocked" || tender.letters[c.id] !== undefined) && !e.open && <Ask key={`${c.id}${asking}`} c={c} tender={tender} data={data} open={asking || tender.letters[c.id] !== undefined} />}
      </div>
    </section>
  );
}
