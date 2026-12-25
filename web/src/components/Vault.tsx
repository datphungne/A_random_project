"use client";
import { evaluate } from "@/lib/evaluate";
import type { Outcome } from "@/lib/evaluate";
import { blankCompany, newId } from "@/lib/model";
import type { CompanyProfile, Contract, FactKey } from "@/lib/model";
import { update, useData } from "@/lib/store";
import { DocBox } from "./Docs";
import { GearList, People, Products } from "./Resources";
import { QuickFill } from "./QuickFill";
import type { Edit } from "./Docs";
import { OUTCOME_LABEL } from "./TenderList";

const NUMBERS: { key: FactKey; label: string; hint: string }[] = [
  { key: "avg_revenue", label: "Doanh thu bình quân 3 năm", hint: "Theo báo cáo tài chính" }, { key: "net_worth", label: "Tài sản ròng năm gần nhất", hint: "Tổng tài sản trừ tổng nợ" }, { key: "credit", label: "Nguồn lực tài chính", hint: "Tiền và hạn mức tín dụng dùng được" },
];
const FLAGS: { key: FactKey; label: string; good?: string; bad?: string }[] = [
  { key: "tax_done", label: "Đã kê khai và nộp thuế năm gần nhất" }, { key: "no_failed_contract", label: "Hợp đồng bỏ dở do lỗi của mình", good: "Không có", bad: "Từng có" }, { key: "warranty", label: "Có khả năng bảo hành, bảo trì" },
];

function Proof({ company, field, edit }: { company: CompanyProfile; field: string; edit: Edit }) {
  const on = company.verified.includes(field);
  return <label className="proof"><input type="checkbox" checked={on} disabled={company.facts[field as FactKey] === undefined}
    onChange={() => edit((c) => ({ ...c, verified: on ? c.verified.filter((v) => v !== field) : [...c.verified, field] }))} /><span>Tôi đã xem giấy gốc</span></label>;
}

function setFact(key: FactKey, value: number | boolean | undefined) {
  return (c: CompanyProfile): CompanyProfile => {
    const { [key]: _old, ...rest } = c.facts;
    // Số liệu đổi thì phải đối chiếu lại bản gốc
    return { ...c, facts: value === undefined ? rest : { ...rest, [key]: value }, verified: c.verified.filter((v) => v !== key) };
  };
}

/** plain: đối tác tự điền qua link mời, chưa đính tệp */
export function Facts({ company, edit, plain }: { company: CompanyProfile; edit: Edit; plain?: boolean }) {
  return (
    <div className="facts">
      {NUMBERS.map(({ key, label, hint }) => {
        const v = company.facts[key];
        return <div key={key} className="fact"><label><span>{label}</span><span className="unit"><input type="number" value={typeof v === "number" ? v / 1e6 : ""} onChange={(e) => edit(setFact(key, e.target.value === "" ? undefined : Number(e.target.value) * 1e6))} /> triệu đồng</span></label>
          <p className="fine">{hint}</p>{!plain && <><Proof company={company} field={key} edit={edit} /><DocBox company={company} target={key} edit={edit} onValue={(n) => edit(setFact(key, n))} /></>}</div>;
      })}
      {FLAGS.map(({ key, label, good = "Có", bad = "Không" }) => <div key={key} className="fact"><p>{label}</p>
        <span className="yesno">{[true, false].map((v) => <button key={String(v)} type="button" aria-pressed={company.facts[key] === v} aria-label={`${label}: ${v ? good : bad}`} onClick={() => edit(setFact(key, v))}>{v ? good : bad}</button>)}</span>
        {!plain && <><Proof company={company} field={key} edit={edit} /><DocBox company={company} target={key} edit={edit} /></>}</div>)}
    </div>
  );
}

export function Contracts({ company, edit, plain }: { company: CompanyProfile; edit: Edit; plain?: boolean }) {
  const change = (id: string, patch: Partial<Contract>) => edit((c) => ({ ...c, contracts: c.contracts.map((k) => (k.id === id ? { ...k, ...patch } : k)) }));
  const add = () => edit((c) => ({ ...c, contracts: [...c.contracts, { id: newId(), name: "", nature: "", value: 0, year: new Date().getFullYear(), verified: false }] }));
  return (
    <div className="contracts"><h2 className="sub-h">Hợp đồng đã hoàn thành</h2>
      {company.contracts.map((k) => (
        <div key={k.id} className="contract">
          <label><span>Tên hợp đồng</span><input value={k.name} onChange={(e) => change(k.id, { name: e.target.value })} /></label>
          <label><span>Tính chất</span><input value={k.nature} placeholder="Ví dụ: bản quyền phần mềm" onChange={(e) => change(k.id, { nature: e.target.value })} /></label>
          <label><span>Giá trị (triệu đồng)</span><input type="number" min={0} value={k.value / 1e6 || ""} onChange={(e) => change(k.id, { value: Math.max(0, Number(e.target.value)) * 1e6, verified: false })} /></label>
          <label><span>Năm xong</span><input type="number" min={1990} max={2100} value={k.year} onChange={(e) => change(k.id, { year: Number(e.target.value), verified: false })} /></label>
          {!plain && <label className="proof"><input type="checkbox" checked={k.verified} onChange={(e) => change(k.id, { verified: e.target.checked })} /><span>Tôi đã xem giấy gốc</span></label>}
          <button type="button" className="quiet danger" aria-label={`Xóa hợp đồng ${k.name}`} onClick={() => edit((c) => ({ ...c, contracts: c.contracts.filter((x) => x.id !== k.id) }))}>Xóa</button>
          {!plain && <DocBox company={company} target={k.id} edit={edit} label="Đính tệp hợp đồng" onValue={(n) => change(k.id, { value: n, verified: false })} />}
        </div>))}
      <button type="button" className="secondary" onClick={add}>Thêm hợp đồng</button></div>
  );
}

const Papers = ({ company, edit }: { company: CompanyProfile; edit: Edit }) => (
  <div className="papers"><h2 className="sub-h">Giấy phép, chứng nhận của công ty</h2><p className="fine">Ghi ngày hết hạn để được nhắc trước.</p><DocBox company={company} target="other" edit={edit} label="Thêm giấy tờ" /></div>
);

export function Vault() {
  const data = useData();
  if (!data) return null;
  const editLead: Edit = (change) => update((d) => ({ ...d, company: change(d.company) }));
  const editPartner = (id: string): Edit => (change) => update((d) => ({ ...d, partners: d.partners.map((p) => (p.id === id ? change(p) : p)) }));
  const addPartner = () => update((d) => ({ ...d, partners: [...d.partners, blankCompany(newId(), "Đối tác mới")] }));
  const removePartner = (id: string) => { if (window.confirm("Xóa đối tác này?")) update((d) => ({ ...d, partners: d.partners.filter((p) => p.id !== id), tenders: d.tenders.map((t) => (t.partnerId === id ? { ...t, partnerId: null } : t)) })); };
  const outcomes = data.tenders.map((t) => ({ id: t.id, name: t.name, outcome: evaluate(data, t).outcome as Outcome }));
  return (
    <main className="page vault">
      <div className="page-head"><h1>Kho năng lực</h1><p className="fine">Mọi thay đổi được lưu ngay.</p></div>
      <div className="vault-grid">
        <div>
          <QuickFill data={data} open />
          <section className="company"><label className="company-name"><span>Tên công ty</span><input value={data.company.name} onChange={(e) => editLead((c) => ({ ...c, name: e.target.value }))} /></label>
            <Facts company={data.company} edit={editLead} /><Contracts company={data.company} edit={editLead} /><People company={data.company} edit={editLead} tenders={data.tenders} /><GearList company={data.company} edit={editLead} /><Products company={data.company} edit={editLead} /><Papers company={data.company} edit={editLead} /></section>
          <h2 className="vault-sub">Đối tác liên danh</h2>
          {data.partners.map((p) => (
            <details key={p.id} className="company"><summary>{p.name || "Chưa đặt tên"}</summary>
              <label className="company-name"><span>Tên đối tác</span><input value={p.name} onChange={(e) => editPartner(p.id)((c) => ({ ...c, name: e.target.value }))} /></label>
              <Facts company={p} edit={editPartner(p.id)} /><Contracts company={p} edit={editPartner(p.id)} /><Papers company={p} edit={editPartner(p.id)} />
              <button type="button" className="quiet danger" onClick={() => removePartner(p.id)}>Xóa đối tác</button></details>))}
          <button type="button" className="secondary" onClick={addPartner}>Thêm đối tác</button>
        </div>
        <aside className="impact" aria-live="polite"><h2>Các gói chấm lại ngay</h2>
          {outcomes.length === 0 && <p className="fine">Chưa có gói thầu nào.</p>}
          <ul>{outcomes.map((o) => <li key={o.id} data-outcome={o.outcome}><span>{o.name}</span><b className="row-outcome">{OUTCOME_LABEL[o.outcome]}</b></li>)}</ul></aside>
      </div>
    </main>
  );
}
