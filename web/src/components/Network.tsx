"use client";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { call, get } from "@/lib/api/http";
import { money } from "@/lib/format";
import { CompanySchema } from "@/lib/model";
import type { Data, Tender } from "@/lib/model";
import { findPartners } from "@/lib/network";
import { onServer } from "@/lib/session";
import { syncUp, update } from "@/lib/store";
import { z } from "@/lib/zod";

const NetworkSchema = z.object({ listed: z.boolean(), firms: z.array(z.object({ firm: CompanySchema, contact: z.string() })) });
type Listing = z.infer<typeof NetworkSchema>;
const messageOf = (error: unknown) => { if (error instanceof ApiError) return error.message; console.error(error); return error instanceof Error ? error.message : "Có lỗi ngoài dự kiến."; };

/** Gợi ý đối tác ngoài danh sách của mình. Số liệu tự khai nên vào kho ở trạng thái chưa xem giấy gốc. */
export function Network({ data, tender }: { data: Data; tender: Tender }) {
  const real = onServer();
  const [listing, setListing] = useState<Listing | null>(null), [error, setError] = useState("");
  useEffect(() => { if (real) get("/network", NetworkSchema).then(setListing, (e: unknown) => setError(messageOf(e))); }, [real]);
  const found = real && !listing ? [] : findPartners(data, tender, listing?.firms.map((f) => f.firm));
  const contactOf = (id: string) => listing?.firms.find((f) => f.firm.id === id)?.contact;
  const add = ({ firm }: (typeof found)[number]) => update((d) => ({ ...d, partners: [...d.partners, { ...firm, verified: [] }],
    tenders: d.tenders.map((t) => (t.id === tender.id ? { ...t, partnerId: firm.id, confirmedAt: null, log: [...t.log, { at: new Date().toISOString(), text: `Thử liên danh với ${firm.name} từ mạng lưới đối tác.` }] } : t)) }));
  return (
    <details className="cases"><summary>Tìm trong mạng lưới đối tác{found.length > 0 && `, ${found.length} công ty bù đủ`}</summary>
      <div className="ask-body">{real ? <p>Đây là các công ty đồng ý hiện trong mạng lưới. Số liệu do họ tự khai, bạn cần xem giấy gốc.</p> : <p className="sim"><b>Tin mẫu</b> Các công ty này do nhóm đặt ra. Phần tính khớp là thật, theo số tự khai.</p>}
        {error ? <p className="alert" role="alert">{error}</p> : real && !listing ? <p>Đang tìm…</p> : found.length === 0 && <p>Chưa có công ty nào trong mạng lưới bù đủ phần còn thiếu.</p>}
        <ul className="net">{found.map((m) => <li key={m.firm.id}><div><b>{m.firm.name}</b><span>{[`Doanh thu ${money(m.firm.facts.avg_revenue ?? 0)}`, ...m.firm.contracts.slice(0, 1).map((k) => `hợp đồng ${k.nature} ${money(k.value)}`), ...(contactOf(m.firm.id) ? [`liên hệ ${contactOf(m.firm.id)}`] : [])].join(", ")}</span></div><span>Đủ khi mình làm {m.range[0]}-{m.range[1]}%</span><button type="button" className="secondary" onClick={() => add(m)}>Thử đối tác này</button></li>)}</ul></div></details>
  );
}

/** Chủ tài khoản tự quyết định có cho công ty khác tìm thấy mình hay không. */
export function NetworkListing() {
  const [listed, setListed] = useState<boolean | null>(null), [note, setNote] = useState("");
  useEffect(() => { get("/network", NetworkSchema).then((n) => setListed(n.listed), (e: unknown) => setNote(messageOf(e))); }, []);
  const change = async (next: boolean) => {
    try { await syncUp(); await call("/network", next ? "PUT" : "DELETE"); setListed(next); setNote(next ? "Công ty của bạn đã hiện trong mạng lưới." : "Đã rút khỏi mạng lưới."); } catch (e) { setNote(messageOf(e)); }
  };
  return <section className="account-block"><h2>Mạng lưới đối tác</h2>
    <label className="proof"><input type="checkbox" disabled={listed === null} checked={listed ?? false} onChange={(e) => void change(e.target.checked)} /><span>Cho khách hàng khác tìm thấy công ty tôi để mời liên danh</span></label>
    <p className="fine">Họ sẽ thấy tên công ty, số liệu tài chính và cam kết đã khai, loại việc, giá trị và năm của từng hợp đồng, cùng email của bạn. Tên hợp đồng, mã số thuế và giấy tờ không hiện.</p><p role="status" className="fine">{note}</p></section>;
}
