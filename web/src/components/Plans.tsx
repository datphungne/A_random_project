"use client";
import { useState } from "react";
import { save } from "@/lib/biddocs";
import { todayIso } from "@/lib/dates";
import type { Data } from "@/lib/model";
import { PLANS, quotaLeft } from "@/lib/plans";
import { onServer } from "@/lib/session";
import { exportData, importData, update } from "@/lib/store";

export function Plans({ data }: { data: Data }) {
  const pick = (plan: Data["plan"]) => update((d) => ({ ...d, plan }));
  return (
    <section className="account-block"><h2>Còn {quotaLeft(data)} lượt phân tích hồ sơ</h2><p className="sim"><b>Mô phỏng</b> Chọn gói để thử, không thu tiền.</p>
      <div className="way-list plan-list">{(Object.keys(PLANS) as Data["plan"][]).map((k) => <button key={k} type="button" aria-pressed={data.plan === k} onClick={() => pick(k)}><b>{PLANS[k].name}</b><span>{PLANS[k].price}</span><span>{PLANS[k].yearly ? `${PLANS[k].limit} hồ sơ một năm` : "Phân tích thử 1 hồ sơ"}</span></button>)}</div>
      <button type="button" className="secondary" onClick={() => update((d) => ({ ...d, credits: d.credits + 1 }))}>Mua lẻ 1 hồ sơ, 500.000đ</button></section>
  );
}
export function Backup() {
  const [note, setNote] = useState("");
  const restore = async (file?: File) => {
    if (!file || !window.confirm("Thay toàn bộ dữ liệu hiện tại bằng bản sao lưu này?")) return;
    try { importData(await file.text()); setNote("Đã khôi phục."); } catch (e) { console.error(e); setNote("Tệp này không phải bản sao lưu hợp lệ."); }
  };
  return (
    <section className="account-block"><h2>Sao lưu dữ liệu</h2><p>{onServer() ? "Dữ liệu nằm trên máy chủ." : "Dữ liệu chỉ nằm trên máy này."} Bản sao lưu không gồm tệp PDF.</p>
      <div className="actions"><button type="button" className="secondary" onClick={() => save(new Blob([exportData()], { type: "application/json" }), `we-can-bid-${todayIso()}.json`)}>Tải bản sao lưu</button>
        <label className="file quiet">Khôi phục từ tệp<input type="file" accept="application/json,.json" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} /></label></div><p role="status" className="fine">{note}</p></section>
  );
}
