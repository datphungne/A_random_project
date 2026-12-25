"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { showDate } from "@/lib/dates";
import { money } from "@/lib/format";
import { acceptReply, readInvite, replyHash } from "@/lib/invite";
import type { InviteReply, InviteRequest } from "@/lib/invite";
import { blankCompany, newId } from "@/lib/model";
import { update, useData } from "@/lib/store";
import { Contracts, Facts } from "./Vault";

export function CopyLink({ url, label }: { url: string; label: string }) {
  const [note, setNote] = useState("");
  return <div className="copy"><input readOnly aria-label="Link" value={url} onFocus={(e) => e.target.select()} /><button type="button" className="primary" onClick={() => navigator.clipboard.writeText(url).then(() => setNote("Đã chép"), () => setNote("Hãy bôi đen và chép tay"))}>{label}</button><span role="status" className="fine">{note}</span></div>;
}

function Fill({ request }: { request: InviteRequest }) {
  const [company, setCompany] = useState(blankCompany("moi", ""));
  const [agree, setAgree] = useState(false);
  const ready = agree && company.name.trim();
  return (
    <main className="page invite"><div className="page-head"><h1>{request.from} mời bạn liên danh</h1></div>
      <p className="review-sum">Gói {request.tender}{request.closing ? `, đóng thầu ${showDate(request.closing)}` : ""}.</p>
      <details className="cases"><summary>Gói này đòi {request.criteria.length} điều kiện</summary><ul>{request.criteria.map((c, i) => <li key={i}>{c.name}{c.op === ">=" ? `: từ ${money(c.value as number)}` : ""}</li>)}</ul></details>
      <section className="company"><label className="company-name"><span>Tên công ty bạn</span><input value={company.name} maxLength={200} onChange={(e) => setCompany({ ...company, name: e.target.value })} /></label>
        <Facts company={company} edit={(f) => setCompany(f)} plain /><Contracts company={company} edit={(f) => setCompany(f)} plain /></section>
      <label className="proof"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>Tôi đồng ý chia sẻ số liệu này với {request.from}, chỉ cho gói này</span></label>
      {ready ? <><p>Gửi link này lại cho {request.from}:</p><CopyLink url={`${window.location.origin}/invite#${replyHash(request, company)}`} label="Chép link trả lời" /></> : <p className="fine">Điền tên công ty và đồng ý chia sẻ để tạo link trả lời.</p>}
      <p className="fine">Số liệu nằm trong chính link, ai có link đều xem được. Chỉ gửi cho {request.from}.</p>
    </main>
  );
}

function Receive({ reply }: { reply: InviteReply }) {
  const data = useData();
  const router = useRouter();
  const { company } = reply;
  const tender = data?.tenders.find((t) => t.id === reply.tenderId);
  const accept = () => { update((d) => acceptReply(d, reply, newId())); router.push(tender ? `/tender?id=${tender.id}` : "/vault"); };
  return (
    <main className="page invite"><div className="page-head"><h1>{company.name} đã trả lời</h1></div>
      <p className="review-sum">Cho gói {reply.tender}.</p>
      <ul className="points">{company.facts.avg_revenue !== undefined && <li><b>Doanh thu</b> {money(company.facts.avg_revenue)}</li>}{company.contracts.map((k) => <li key={k.id}><b>Hợp đồng</b> {k.name}, {money(k.value)}, {k.year}</li>)}</ul>
      {!data ? <p>Hãy <Link href="/login">đăng nhập</Link> rồi mở lại link này để nhận.</p> : <><button type="button" className="primary" onClick={accept}>{tender ? "Nhận và thử liên danh" : "Nhận vào kho đối tác"}</button><p className="fine">Đây là số tự khai. Bạn vẫn cần xem bản gốc.</p></>}
    </main>
  );
}

export function InvitePage() {
  const [content, setContent] = useState<InviteRequest | InviteReply | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setContent(readInvite(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  if (content === undefined) return <main className="loading">Đang mở…</main>;
  if (!content) return <main className="page"><div className="empty"><h1>Link mời không đọc được</h1><p>Link có thể bị cắt khi gửi. Hãy xin lại link đầy đủ.</p></div></main>;
  return content.kind === "ask" ? <Fill request={content} /> : <Receive reply={content} />;
}
