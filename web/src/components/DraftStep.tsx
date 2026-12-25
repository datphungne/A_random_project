"use client";
import Link from "next/link";
import { useState } from "react";
import { bidDocs, downloadDocs } from "@/lib/biddocs";
import type { BidDoc } from "@/lib/biddocs";
import type { Evaluation } from "@/lib/evaluate";
import type { CompanyProfile, Data, Tender } from "@/lib/model";
import { update, updateTender } from "@/lib/store";
import { CrewPicker, Items } from "./DraftExtras";

/** Tô phần còn trống để nhìn là thấy. */
const Text = ({ t }: { t: string }) => <>{t.split(/(\[[^\]]+\])/).map((x, i) => (x.startsWith("[") ? <mark key={i}>{x}</mark> : x))}</>;
function Preview({ doc }: { doc: BidDoc }) {
  return (
    <article className="doc" aria-label={doc.title}><h2>{doc.title}</h2>
      {doc.blocks.map((b, i) => ("rows" in b ? <div key={i} className="doc-table"><table><tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((t, j) => (k === 0 ? <th key={j} scope="col">{t}</th> : <td key={j}><Text t={t} /></td>))}</tr>)}</tbody></table></div>
        : "h" in b ? <h3 key={i} className="part">{b.h}</h3> : <p key={i}><Text t={b.p} /></p>))}</article>
  );
}

const INFO: { key: "taxCode" | "address" | "representative"; label: string; hint: string }[] = [{ key: "taxCode", label: "Mã số thuế", hint: "10 hoặc 13 số" }, { key: "representative", label: "Người đại diện", hint: "Họ tên người ký" }, { key: "address", label: "Địa chỉ", hint: "Theo giấy đăng ký doanh nghiệp" }];

export function DraftStep({ data, tender, evaluation: e }: { data: Data; tender: Tender; evaluation: Evaluation }) {
  const docs = bidDocs(data, tender, e);
  const [picked, setPicked] = useState(docs[0].id);
  const [note, setNote] = useState("");
  const doc = docs.find((d) => d.id === picked) ?? docs[0];
  const missing = [...new Set(docs.flatMap((d) => d.missing))];
  const edit = (id: string, patch: Partial<CompanyProfile>) => update((d) => ({ ...d, company: d.company.id === id ? { ...d.company, ...patch } : d.company, partners: d.partners.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const download = () => downloadDocs(docs, tender, "Ho-so-du-thau-ban-nhap.docx").then(() => setNote("Đã tạo tệp Word."), (err: unknown) => { console.error(err); setNote("Không tạo được tệp Word."); });
  return (
    <div className="step-grid">
      <section className="step-form"><h1>{missing.length ? `Còn ${missing.length} thông tin cần điền` : "Hồ sơ đã đủ thông tin"}</h1>
        {!e.open && <p className="fine">Phương án chưa chốt, nên bản nháp có thể còn đổi.</p>}
        <p className="fine">Tự lưu khi bạn gõ. Ô vàng bên cạnh được điền theo.</p>
        <div className="edit-grid"><label className="wide"><span>Tên bên mời thầu</span><input value={tender.buyer} placeholder="Ví dụ: Sở Khoa học và Công nghệ" onChange={(ev) => updateTender(tender.id, (t) => ({ ...t, buyer: ev.target.value }))} /></label>
          <label className="wide"><span>Giá dự thầu (đồng)</span><input inputMode="numeric" placeholder="Ví dụ: 1.250.000.000" value={tender.price === null ? "" : tender.price.toLocaleString("vi-VN")} onChange={(ev) => { const n = Number(ev.target.value.replace(/\D/g, "").slice(0, 14)); updateTender(tender.id, (t) => ({ ...t, price: n || null })); }} /></label></div>
        {(e.partner ? [data.company, e.partner] : [data.company]).map((c) => <fieldset key={c.id} className="edit-grid plain"><legend>{c.name}</legend>{INFO.map(({ key, label, hint }) => <label key={key} className={key === "address" ? "wide" : undefined}><span>{label}</span><input value={c[key]} placeholder={hint} onChange={(ev) => edit(c.id, { [key]: ev.target.value })} /></label>)}</fieldset>)}
        <CrewPicker data={data} tender={tender} />
        {missing.some((m) => /Doanh thu|Tài sản|thuế Công|Hợp đồng/.test(m)) && <p className="fine">Số liệu và hợp đồng lấy từ <Link href="/vault">kho năng lực</Link>.</p>}
        <div className="actions"><button type="button" className="secondary" onClick={() => void download()}>{missing.length ? "Tải bản nháp Word" : "Tải hồ sơ Word"}</button><Link href={`/tender?id=${tender.id}&step=check`} className={missing.length ? "secondary as-link" : "primary as-link"}>Sang bước soát</Link></div><p role="status" className="fine">{note}</p>
      </section>
      <section className="step-side"><div className="more-tabs">{docs.map((d) => <button key={d.id} type="button" aria-pressed={d.id === doc.id} data-warn={d.missing.length > 0} onClick={() => setPicked(d.id)}>{d.title}{d.missing.length > 0 && `, thiếu ${d.missing.length}`}</button>)}</div><Preview doc={doc} /></section>
      <Items data={data} tender={tender} />
    </div>
  );
}
