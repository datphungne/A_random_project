"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { todayIso } from "@/lib/dates";
import { money } from "@/lib/format";
import { api } from "@/lib/api";
import { newId } from "@/lib/model";
import type { StoredLead } from "@/lib/model";
import { LEAD_EXAMPLE, parseLeads } from "@/lib/leadfile";
import { leadTender, rank } from "@/lib/radar";
import type { Ranked } from "@/lib/radar";
import { hush, speak } from "@/lib/speech";
import { update, useData } from "@/lib/store";
import { TableDrop } from "./TableDrop";

const left = (days: number | null) => (days === null ? "Chưa rõ hạn" : `Còn ${days} ngày`);
const priceOf = (value: number | null) => (value === null ? "chưa ghi giá" : money(value));

export function Radar() {
  const data = useData();
  const router = useRouter();
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(false);
  const [live, setLive] = useState<StoredLead[]>([]);
  useEffect(() => hush, []);
  useEffect(() => { api.leads().then((found) => setLive(found ?? []), (e: unknown) => { console.error(e); setNote("Chưa lấy được tin mời thầu từ máy chủ, đang hiện tin mẫu."); }); }, []);
  if (!data) return null;
  const today = todayIso();
  const fromServer = data.leads.length === 0 && live.length > 0;
  const { picks, skipped } = rank(fromServer ? { ...data, leads: live } : data, today);
  const follow = ({ lead }: Ranked) => {
    const tender = leadTender(lead, today);
    update((d) => ({ ...d, tenders: [...d.tenders, { ...tender, log: [{ at: new Date().toISOString(), text: "Theo dõi từ trang Săn gói." }] }] }));
    router.push(`/tender?id=${lead.id}`);
  };
  const hide = (id: string) => update((d) => ({ ...d, hiddenLeads: [...d.hiddenLeads, id] }));
  const load = (text: string) => {
    const leads = parseLeads(text, newId);
    if (leads.length) update((d) => ({ ...d, leads, hiddenLeads: [] }));
    return leads.length ? `Đã nhập ${leads.length} gói.` : "Không thấy cột tên gói thầu trong bảng này.";
  };
  const read = async () => {
    if (reading) { hush(); setReading(false); return; }
    const text = `Tuần này có ${picks.length} gói đáng làm. ${picks.map((p, i) => `Gói ${i + 1}: ${p.lead.name}, ${priceOf(p.lead.value)}, ${left(p.lead.days).toLowerCase()}. ${p.reason}.`).join(" ")}`;
    const result = await speak(text);
    setReading(result === "ok");
    setNote(result === "ok" ? "" : "Máy này chưa cài giọng đọc tiếng Việt.");
  };
  const item = (r: Ranked, chosen: boolean) => (
    <li key={r.lead.id} data-fit={r.fit}>
      <div><b>{r.lead.name}</b><span>{[r.lead.buyer, priceOf(r.lead.value)].filter(Boolean).join(", ")}</span></div>
      <p className="lead-reason">{r.reason}</p><span className="lead-days">{left(r.lead.days)}</span>
      <div className="lead-act"><button type="button" className={chosen ? "secondary" : "quiet"} onClick={() => follow(r)}>Theo dõi</button>{chosen && <button type="button" className="quiet" aria-label={`Bỏ qua ${r.lead.name}`} onClick={() => hide(r.lead.id)}>Bỏ qua</button>}</div>
    </li>
  );
  return (
    <main className="page">
      <div className="page-head"><h1>{picks.length ? `${picks.length} gói đáng làm tuần này` : "Tuần này chưa có gói phù hợp"}</h1>
        {picks.length > 0 && <button type="button" className="secondary" onClick={() => void read()}>{reading ? "Dừng đọc" : "Đọc cho tôi nghe"}</button>}</div>
      {data.leads.length ? <p>Đang chấm {data.leads.length} gói trong danh sách bạn nhập. <button type="button" className="quiet flush" onClick={() => { if (window.confirm("Bỏ danh sách đã nhập và xem lại tin mẫu?")) update((d) => ({ ...d, leads: [], hiddenLeads: [] })); }}>Bỏ danh sách này</button></p>
        : fromServer ? <p>Đang chấm {live.length} tin mời thầu lấy từ máy chủ.</p>
        : <p className="sim"><b>Tin mẫu</b> Các tin này do nhóm đặt ra. Phần chấm là thật, theo kho năng lực của bạn.</p>}
      <TableDrop title="Chấm danh sách gói của tôi" hint="Bảng cần dòng tiêu đề, có cột tên gói. Có thêm giá, ngày đóng thầu, doanh thu và hợp đồng yêu cầu thì chấm được sát hơn." example={LEAD_EXAMPLE} onText={load} />
      {note && <p role="status" className="fine">{note}</p>}
      <div className="watch">
        <label><span>Chỉ lấy gói có từ</span><input value={data.watch.words} placeholder="phần mềm, nhà cấp III" onChange={(e) => update((d) => ({ ...d, watch: { ...d.watch, words: e.target.value } }))} /></label>
        <label><span>Giá tối đa (triệu đồng)</span><input type="number" min={0} value={data.watch.maxValue === null ? "" : data.watch.maxValue / 1e6} onChange={(e) => update((d) => ({ ...d, watch: { ...d.watch, maxValue: Number(e.target.value) > 0 ? Number(e.target.value) * 1e6 : null } }))} /></label>
        <label className="narrow"><span>Số gói mỗi tuần</span><input type="number" min={1} max={20} value={data.weekly} onChange={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 20) update((d) => ({ ...d, weekly: n })); }} /></label>
      </div>
      {picks.length === 0 && <p>{data.company.contracts.length ? "Nới bộ lọc, hoặc xem các gói đã bỏ qua bên dưới." : "Hãy khai hợp đồng đã làm trong kho năng lực trước."}</p>}
      <ul className="leads">{picks.map((r) => item(r, true))}</ul>
      {skipped.length > 0 && <details className="leftovers"><summary>{skipped.length} gói không nên tốn thời gian, và vì sao</summary><ul className="leads dim">{skipped.map((r) => item(r, false))}</ul></details>}
      {data.hiddenLeads.length > 0 && <button type="button" className="quiet flush" onClick={() => update((d) => ({ ...d, hiddenLeads: [] }))}>Hiện lại {data.hiddenLeads.length} gói đã bỏ qua</button>}
    </main>
  );
}
