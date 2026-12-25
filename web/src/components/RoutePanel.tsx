"use client";
import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import type { Evaluation } from "@/lib/evaluate";
import { coveredByPartner, describeAction, gapOf } from "@/lib/explain";
import type { AskStatus, Data, Tender } from "@/lib/model";
import { confirmSource, update, updateTender } from "@/lib/store";
import type { RouteAction } from "@/lib/unlock";
import { Share } from "./Share";

export { describeAction };

interface Props { data: Data; tender: Tender; evaluation: Evaluation; onSelect: (id: string, ask?: boolean) => void }
type TaskProps = Props & { action: RouteAction };
const keyOf = (a: RouteAction) => `${a.kind}:${a.target}`;
const isDone = (a: RouteAction, e: Evaluation) => (a.kind === "joint_venture"
  ? e.partner?.id === a.target && !Object.values(e.scores).includes("blocked") : a.kind === "verify" ? e.scores[a.target] !== "unclear" : e.scores[a.target] === "met");
export const pickPartner = (tender: Tender, id: string | null) => updateTender(tender.id, (t) => ({ ...t, partnerId: id, confirmedAt: null }));

function VerifyTask({ data, tender, evaluation: e, action, onSelect }: TaskProps) {
  const c = e.criteria.find((x) => x.id === action.target);
  if (!c) return null;
  const gap = gapOf(c, e, data, tender);
  if (!gap) {
    const answer = (value: boolean) => updateTender(tender.id, (t) => ({ ...t, answers: { ...t.answers, [c.id]: value } }));
    return <><p>Công ty mình có đáp ứng không?</p><div className="actions"><button type="button" className="primary" onClick={() => answer(true)}>Có</button><button type="button" className="secondary" onClick={() => answer(false)}>Không</button>
      <button type="button" className="quiet" onClick={() => onSelect(c.id)}>Xem nguyên văn</button></div></>;
  }
  if (gap.kind === "source") return <><p>{c.reviewNote || "Hai bước đọc chưa khớp nhau."} Hãy so câu trích với trang gốc.</p><div className="actions"><button type="button" className="primary" onClick={() => confirmSource(tender.id, c.id, true)}>Đúng như trang gốc</button><button type="button" className="secondary" onClick={() => onSelect(c.id)}>Xem câu gốc</button></div></>;
  if (gap.kind === "similar") return <><p>Chọn hợp đồng cũ nào của {gap.company.name} giống gói này.</p><button type="button" className="primary" onClick={() => onSelect(c.id)}>Chọn hợp đồng</button></>;
  if (gap.kind === "undeclared") return <><p>{gap.company.name} chưa khai số liệu này.</p><Link href="/vault" className="primary as-link">Khai trong kho năng lực</Link></>;
  const { id } = gap.company;
  const seen = <T extends { id: string; verified: string[] }>(p: T): T => (p.id === id ? { ...p, verified: [...p.verified, c.field] } : p);
  return <><p>{gap.company.name} khai là đạt. Bạn đã xem giấy gốc chưa?</p>
    <div className="actions"><button type="button" className="primary" onClick={() => update((d) => ({ ...d, company: seen(d.company), partners: d.partners.map(seen) }))}>Đã xem, đúng</button><Link href="/vault" className="secondary as-link">Chưa có hoặc sai</Link></div></>;
}

function PartnerTask({ tender, evaluation: e, action }: TaskProps) {
  const option = e.options.find((o) => o.partner.id === action.target);
  if (!option) return null;
  if (tender.partnerId !== option.partner.id) return <><p>Cộng năng lực, rồi chia nhau phần việc.</p><button type="button" className="primary" onClick={() => pickPartner(tender, option.partner.id)}>Thử liên danh với {option.partner.name}</button></>;
  return <Share share={tender.share} option={option} onShare={(share) => updateTender(tender.id, (t) => ({ ...t, share }))} />;
}

/** Lỡ bấm nhầm thì gỡ lại được đúng việc đó. */
function undoVerify({ data, tender, evaluation: e, action }: TaskProps): (() => void) | null {
  const c = e.criteria.find((x) => x.id === action.target);
  if (!c) return null;
  if (c.review === "person" && c.reviewNote) return () => confirmSource(tender.id, c.id, false);
  if (tender.answers[c.id] !== undefined) return () => updateTender(tender.id, (t) => ({ ...t, answers: Object.fromEntries(Object.entries(t.answers).filter(([id]) => id !== c.id)) }));
  const owner = [data.company, ...(e.partner ? [e.partner] : [])].find((p) => p.verified.includes(c.field));
  if (!owner) return null;
  const unsee = <T extends { id: string; verified: string[] }>(p: T): T => (p.id === owner.id ? { ...p, verified: p.verified.filter((v) => v !== c.field) } : p);
  return () => update((d) => ({ ...d, company: unsee(d.company), partners: d.partners.map(unsee) }));
}

const ASK_TEXT: Partial<Record<AskStatus, string>> = { pending: "Văn bản đang chờ giám đốc duyệt.", approved: "Giám đốc đã duyệt, chờ bạn gửi.", sent: "Đã gửi, chờ bên mời thầu trả lời.", accepted: "Bên mời thầu đồng ý sửa. Nạp hồ sơ mới để chấm lại." };
function ClarifyTask({ tender, action, onSelect }: TaskProps) {
  const text = ASK_TEXT[tender.asks[action.target]?.status ?? "draft"];
  return <><p>{text ?? "Yêu cầu này có chỗ chưa hợp lý."}</p><button type="button" className={text ? "secondary" : "primary"} onClick={() => onSelect(action.target, true)}>{text ? "Xem văn bản" : "Soạn văn bản hỏi"}</button></>;
}

function Task(props: TaskProps & { index: number; now: boolean }) {
  const { action, evaluation: e, data, index, now } = props;
  const done = isDone(action, e);
  const [opened, setOpened] = useState(false);
  const covers = action.kind === "joint_venture" ? coveredByPartner(e, e.routes[0]?.actions.filter((a) => a.kind === "clarify").map((a) => a.target) ?? []) : [];
  const title = <span>{describeAction(action, e, data)}{covers.length > 0 && <small>Bù {covers.join(" và ")}</small>}</span>;
  // Liên danh đã ổn vẫn để thanh kéo lại, vì người dùng thường muốn thử tiếp
  const show = now || opened || (done && action.kind === "joint_venture");
  const undo = done && action.kind === "verify" ? undoVerify(props) : null;
  const body: Record<RouteAction["kind"], ReactNode> = {
    verify: <VerifyTask {...props} />, joint_venture: <PartnerTask {...props} />,
    clarify: <ClarifyTask {...props} />,
  };
  return (
    <li className="todo" data-state={done ? "done" : now ? "now" : "next"}>
      <h3>{done || now ? <span className="todo-head"><i aria-hidden="true">{done ? "✓" : index + 1}</i>{title}{done && <span className="sr-only"> (xong)</span>}{undo && <button type="button" className="quiet undo" aria-label={`Sửa lại: ${describeAction(action, e, data)}`} onClick={undo}>Sửa lại</button>}</span>
        : <button type="button" className="todo-head" aria-expanded={opened} onClick={() => setOpened(!opened)}><i aria-hidden="true">{index + 1}</i>{title}</button>}</h3>
      {show && (action.kind === "joint_venture" || !done) && <div className="todo-body">{body[action.kind]}</div>}
    </li>
  );
}

export function RoutePanel(props: Props & { guest: boolean }) {
  const { tender, evaluation: e, guest } = props;
  const current = e.routes[0]?.actions ?? [];
  // Nhớ các việc lúc mở trang, để việc đã xong còn hiện dấu tích thay vì biến mất
  const [plan] = useState(current);
  const kept = plan.filter((a) => isDone(a, e) || current.some((x) => keyOf(x) === keyOf(a)));
  const tasks = [...kept, ...current.filter((a) => !kept.some((x) => keyOf(x) === keyOf(a)))];
  const now = tasks.findIndex((a) => !isDone(a, e));
  const confirm = () => updateTender(tender.id, (t) => ({ ...t, confirmedAt: new Date().toISOString() }),
    `Chốt WE CAN BID${e.partner ? `: liên danh với ${e.partner.name}, mình làm ${tender.share}%` : ""}.`);
  if (e.open) return (
    <aside className="panel"><div className="done"><h2>Đã chốt phương án</h2>
      <p>{e.partner ? `Liên danh với ${e.partner.name}, mình làm ${tender.share}%. ` : "Công ty mình tự dự gói này."}</p>
      <Link href={`/tender?id=${tender.id}&step=draft`} className="primary as-link">Soạn hồ sơ dự thầu</Link>
      {guest && <Link href="/import" className="quiet flush">Thử với hồ sơ của bạn</Link>}
      <button type="button" className="quiet flush" onClick={() => updateTender(tender.id, (t) => ({ ...t, confirmedAt: null }), "Bỏ chốt để xem lại.")}>Xem lại phương án</button></div></aside>
  );
  const left = tasks.filter((a) => !isDone(a, e)).length;
  // Đang thử một đối tác không nằm trong đường gỡ ngắn nhất, như người vừa trả lời link mời
  const trying = e.partner && !tasks.some((a) => a.target === e.partner?.id) ? e.options.find((o) => o.partner.id === e.partner?.id) : undefined;
  const undecided = trying?.pending ? e.criteria.find((c) => c.field === "largest_similar_contract") : undefined;
  return (
    <aside className="panel">
      {tasks.length > 0 || e.allMet ? <h2>{e.allMet ? "Đủ điều kiện rồi" : `${left} việc nữa là dự được`}</h2>
        : <><h2>Chưa thấy cách nào đủ</h2><p>Thử thêm đối tác, hoặc bấm vào cột đỏ để soạn văn bản hỏi chủ đầu tư.</p></>}
      {trying && !e.allMet && <div className="trying"><p><b>Đang thử với {trying.partner.name}.</b> {trying.range ? "Có thể đủ, còn cần xem giấy tờ." : "Vẫn chưa đủ."}</p>
        {undecided ? <button type="button" className="secondary" onClick={() => props.onSelect(undecided.id)}>Chọn hợp đồng tương tự</button> : trying.range && <Link href="/vault" className="secondary as-link">Xem giấy tờ</Link>}
        <button type="button" className="quiet flush" onClick={() => pickPartner(tender, null)}>Bỏ liên danh</button></div>}
      {tasks.length > 0 && <ol className="todos">{tasks.map((a, i) => <Task key={keyOf(a)} {...props} action={a} index={i} now={i === now} />)}</ol>}
      {e.allMet && <div className="confirm">{e.partner && <p>Chỉ chốt khi {e.partner.name} đã đồng ý.</p>}<button type="button" className="primary big" onClick={confirm}>Chốt phương án này</button></div>}
    </aside>
  );
}
