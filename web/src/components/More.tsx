"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { askDates, daysUntil, showDate, todayIso } from "@/lib/dates";
import type { Evaluation } from "@/lib/evaluate";
import { inviteHash } from "@/lib/invite";
import type { Criterion } from "@/lib/extract";
import { stillShort } from "@/lib/explain";
import { money } from "@/lib/format";
import type { Data, Tender } from "@/lib/model";
import { deleteFile } from "@/lib/pdf";
import { SAMPLE_FILE } from "@/lib/seed";
import { update, updateTender } from "@/lib/store";
import { AskDossier } from "./AskDossier";
import type { OpenPage } from "./AskDossier";
import { Buyer } from "./Buyer";
import { CopyLink } from "./InvitePage";
import { describeAction, pickPartner } from "./RoutePanel";
import { Network } from "./Network";
import { Sweep } from "./Sweep";
import { Versions } from "./Versions";

export type Tab = "criterion" | "ways" | "invite" | "ask" | "sweep" | "dates" | "buyer" | "versions" | "history";
const SOON_DAYS = 7;

function Dates({ tender }: { tender: Tender }) {
  const today = todayIso();
  const dates = tender.closing && tender.value ? askDates(tender.closing, tender.value) : null;
  return (
    <div className="dates">
      <label><span>Đóng thầu</span><input type="date" value={tender.closing ?? ""} onChange={(e) => updateTender(tender.id, (t) => ({ ...t, closing: e.target.value || null }))} /></label>
      <label><span>Giá gói (triệu đồng)</span><input type="number" min={0} value={tender.value === null ? "" : tender.value / 1e6} onChange={(e) => updateTender(tender.id, (t) => ({ ...t, value: Number(e.target.value) > 0 ? Number(e.target.value) * 1e6 : null }))} /></label>
      {dates ? <><p data-late={dates.recommended < today}><span>Nên hỏi trước</span> <b>{showDate(dates.recommended)}</b></p>
        <p data-late={dates.last < today}><span>Hạn hỏi cuối</span> <b>{showDate(dates.last)}</b> <span>(chưa trừ ngày lễ)</span></p></> : <p className="fine">Nhập đủ ngày và giá để tính hạn hỏi.</p>}
    </div>
  );
}

function History({ tender }: { tender: Tender }) {
  const router = useRouter();
  const remove = () => {
    if (!window.confirm("Xóa gói thầu này khỏi trình duyệt?")) return;
    const { fileId } = tender;
    update((d) => ({ ...d, tenders: d.tenders.filter((t) => t.id !== tender.id) }));
    if (fileId && fileId !== SAMPLE_FILE) deleteFile(fileId).catch((e: unknown) => console.error("Không xóa được tệp", e));
    router.push("/tenders");
  };
  return (
    <div className="history">
      <p>Đang dùng: <b>{tender.versions[tender.versions.length - 1].label}</b>, trong {tender.versions.length} phiên bản.</p>
      <ol>{[...tender.log].reverse().map((l, i) => <li key={i}><time dateTime={l.at}>{new Date(l.at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}</time> {l.text}</li>)}</ol>
      <button type="button" className="quiet danger" onClick={remove}>Xóa gói thầu</button></div>
  );
}

interface WaysProps { data: Data; tender: Tender; evaluation: Evaluation; onSelect: (id: string, ask?: boolean) => void }
/** Các cách không cần liên danh; cách có liên danh đã nằm trong danh sách đối tác. */
const soloRoutes = (e: Evaluation) => e.routes.slice(1).filter((r) => r.actions.every((a) => a.kind !== "joint_venture"));
const plannedPartner = (e: Evaluation, tender: Tender) => tender.partnerId ?? e.routes[0]?.actions.find((a) => a.kind === "joint_venture")?.target;

function Ways({ data, tender, evaluation: e, onSelect, inviting }: WaysProps & { inviting: boolean }) {
  const options = [...e.options].sort((a, b) => Number(b.range !== null) - Number(a.range !== null));
  return (
    <div className="ways">
      <div className="way-list">
        {options.map(({ partner, range, pending }) => {
          const on = partner.id === tender.partnerId;
          return <button key={partner.id} type="button" aria-pressed={on} data-fit={range !== null} onClick={() => pickPartner(tender, on ? null : partner.id)}>
            <b>{on ? `Đang liên danh với ${partner.name}` : `Liên danh với ${partner.name}`}</b><span>{!range ? `Vẫn thiếu ${stillShort(data, tender, partner.id).join(", ") || "điều kiện"}` : pending ? "Có thể đủ, cần chọn hợp đồng" : `Đủ khi mình làm ${range[0]}-${range[1]}%`}</span></button>;
        })}
        {soloRoutes(e).map((r) => {
          const first = r.actions.find((a) => a.kind === "clarify") ?? r.actions[0];
          return <button key={r.actions.map((a) => a.kind + a.target).join()} type="button" onClick={() => onSelect(first.target, first.kind === "clarify")}><b>{r.actions.map((a) => describeAction(a, e, data)).join(", rồi ")}</b><span>Không cần đối tác</span></button>;
        })}
      </div>
      <p className="fine">{e.wanted && `Tìm đối tác mới: doanh thu từ ${money(e.wanted.revenue)}, hợp đồng tương tự từ ${money(Math.ceil(e.wanted.contract / 1e6) * 1e6)}. `}<Link href="/vault">Thêm đối tác</Link></p>
      <Network data={data} tender={tender} />
      <details className="cases" open={inviting}><summary>Mời đối tác tự điền năng lực</summary><div className="ask-body"><p>Gửi link này. Đối tác điền xong sẽ gửi lại bạn một link trả lời.</p><CopyLink url={`${window.location.origin}/invite#${inviteHash(data, tender)}`} label="Chép link mời" /></div></details>
    </div>
  );
}

interface Props extends WaysProps { criterion?: Criterion; tab: Tab | null; onTab: (tab: Tab | null) => void; onOpen: OpenPage; children: ReactNode }

/** Hàng lựa chọn dưới các cột. Nhãn tự mang thông tin chính, nên không mở ra cũng không lỡ. */
export function More({ criterion, tab, onTab, onOpen, children, ...ways }: Props) {
  const { tender, evaluation: e } = ways;
  const left = tender.closing ? daysUntil(tender.closing, todayIso()) : null;
  const planned = plannedPartner(e, tender);
  const others = e.options.filter((o) => o.range && o.partner.id !== planned).length + soloRoutes(e).length;
  const tabs: { id: Tab; label: string; warn?: boolean; minor?: boolean }[] = [
    ...(criterion ? [{ id: "criterion" as const, label: criterion.page ? `Câu gốc, trang ${criterion.page}` : "Câu gốc" }] : []),
    ...(Object.values(e.alone).includes("blocked") || tab === "ways" || tab === "invite" ? [{ id: "ways" as const, label: others ? `${others} cách khác` : "So sánh đối tác" }] : []),
    { id: "ask", label: "Trợ lý hỏi đáp" }, { id: "sweep", label: "Câu dễ bỏ sót", minor: true },
    { id: "dates", label: left === null ? "Chưa có ngày đóng thầu" : left < 0 ? "Đã đóng thầu" : "Các mốc ngày", warn: left === null || left <= SOON_DAYS, minor: true },
    { id: "buyer", label: "Bên mời thầu", minor: true }, { id: "versions", label: tender.versions.length > 1 ? `So ${tender.versions.length} phiên bản` : "Phiên bản", minor: true }, { id: "history", label: "Nhật ký", minor: true },
  ];
  const shown = tab === "invite" ? "ways" : tab;
  const open = tabs.some((t) => t.id === shown) ? shown : null;
  return (
    <section className="more" aria-label="Thông tin thêm">
      <div className="more-tabs">{tabs.map((t) => <button key={t.id} type="button" data-warn={t.warn} data-minor={t.minor} aria-expanded={open === t.id} aria-controls="more-body" onClick={() => onTab(open === t.id ? null : t.id)}>{t.label}</button>)}</div>
      <div id="more-body" className="more-body" key={open}>
        {open === "criterion" && children}{open === "ways" && <Ways {...ways} inviting={tab === "invite"} />}{open === "ask" && <AskDossier data={ways.data} tender={tender} onOpen={onOpen} />}{open === "sweep" && <Sweep tender={tender} onOpen={onOpen} />}{open === "buyer" && <Buyer tender={tender} />}{open === "dates" && <Dates tender={tender} />}{open === "versions" && <Versions data={ways.data} tender={tender} />}{open === "history" && <History tender={tender} />}
      </div>
    </section>
  );
}
