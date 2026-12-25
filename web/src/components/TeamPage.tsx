"use client";
import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { newId } from "@/lib/model";
import type { Role } from "@/lib/model";
import { onServer, useAccount } from "@/lib/session";
import { update, useData } from "@/lib/store";
import { z } from "@/lib/zod";
import { AuditLog, TeamServer } from "./TeamServer";

export const ROLE_LABEL: Record<Role, string> = { staff: "Nhân viên", director: "Giám đốc", viewer: "Chỉ xem" };
const CAN: [string, Role[]][] = [["Xem gói thầu và kho năng lực", ["staff", "director", "viewer"]], ["Nạp hồ sơ, sửa số liệu, soạn văn bản", ["staff", "director"]], ["Duyệt văn bản hỏi trước khi gửi", ["director"]]];

export function TeamPage() {
  const data = useData(), account = useAccount();
  const [email, setEmail] = useState(""), [role, setRole] = useState<Role>("staff"), [note, setNote] = useState("");
  if (!data || !account) return null;
  const real = onServer();
  const invite = (e: FormEvent) => {
    e.preventDefault();
    const parsed = z.email().safeParse(email.trim().toLowerCase());
    if (!parsed.success) return setNote("Email chưa đúng định dạng.");
    if (parsed.data === account.email || data.members.some((m) => m.email === parsed.data)) return setNote("Người này đã có trong đội.");
    update((d) => ({ ...d, members: [...d.members, { id: newId(), name: "", email: parsed.data, role, state: "invited" }] }));
    setEmail(""); setNote(`Đã ghi ${parsed.data} vào danh sách. Bản này chưa gửi email.`);
  };
  return (
    <main className="page team"><div className="page-head"><h1>Đội và quyền</h1></div>
      {real ? <TeamServer account={account} /> : <><p className="sim"><b>Mô phỏng</b> Lời mời chưa được gửi đi vì chưa có máy chủ. Vai đang chọn ở chân trang thì có tác dụng thật trên máy này.</p>
      <section className="account-block"><h2>Thành viên</h2><div className="grid-table"><table><thead><tr><th scope="col">Người dùng</th><th scope="col">Vai</th><th scope="col">Trạng thái</th><th><span className="sr-only">Thao tác</span></th></tr></thead><tbody>
        <tr><th scope="row">{account.name}<small>{account.email || "Đang dùng thử"}</small></th><td>Chủ tài khoản</td><td>Đang dùng</td><td /></tr>
        {data.members.map((m) => <tr key={m.id}><th scope="row">{m.email}</th><td><select aria-label={`Vai của ${m.email}`} value={m.role} onChange={(e) => update((d) => ({ ...d, members: d.members.map((x) => (x.id === m.id ? { ...x, role: e.target.value as Role } : x)) }))}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></td><td>{m.state === "active" ? "Đang dùng" : "Chờ nhận lời"}</td>
          <td><button type="button" className="quiet danger" aria-label={`Gỡ ${m.email}`} onClick={() => update((d) => ({ ...d, members: d.members.filter((x) => x.id !== m.id) }))}>Gỡ</button></td></tr>)}</tbody></table></div>
        <form className="invite-form" onSubmit={invite}><label><span>Email người muốn mời</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label><span>Vai</span><select value={role} onChange={(e) => setRole(e.target.value as Role)}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label><button type="submit" className="secondary">Thêm vào đội</button></form><p role="status" className="fine">{note}</p></section></>}
      <section className="account-block"><h2>Ai được làm gì</h2><div className="grid-table"><table><thead><tr><th scope="col">Việc</th>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <th key={r} scope="col">{ROLE_LABEL[r]}</th>)}</tr></thead><tbody>{CAN.map(([job, roles]) => <tr key={job}><th scope="row">{job}</th>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <td key={r}>{roles.includes(r) ? "Có" : "Không"}</td>)}</tr>)}</tbody></table></div></section>
      {real && (account.role === "owner" || account.role === "director") && <AuditLog />}
      <p><Link href="/account">Tài khoản và gói dùng</Link></p>
    </main>
  );
}
