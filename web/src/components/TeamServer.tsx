"use client";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { call, get, post } from "@/lib/api/http";
import { ROLES } from "@/lib/model";
import type { Role } from "@/lib/model";
import type { Account } from "@/lib/session";
import { z } from "@/lib/zod";
import { CopyLink } from "./InvitePage";
import { ROLE_LABEL } from "./TeamPage";


const RoleSchema = z.enum(["owner", "director", "staff", "viewer"]);
const TeamSchema = z.object({ members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string(), role: RoleSchema })), invites: z.array(z.object({ id: z.string(), email: z.string(), role: RoleSchema })) });
const InvitedSchema = z.object({ email: z.string(), link: z.string(), mailed: z.boolean() });
const AuditSchema = z.array(z.object({ id: z.number(), at: z.string(), who: z.string(), text: z.string() }));
const messageOf = (error: unknown) => { if (error instanceof ApiError) return error.message; console.error(error); return "Có lỗi ngoài dự kiến. Hãy thử lại."; };
const nameOf = (role: z.infer<typeof RoleSchema>) => (role === "owner" ? "Chủ tài khoản" : ROLE_LABEL[role]);

/** Thành viên thật trên máy chủ. Chỉ chủ tài khoản được mời, đổi vai và gỡ. */
export function TeamServer({ account }: { account: Account }) {
  const owner = account.role === "owner";
  const [team, setTeam] = useState<z.infer<typeof TeamSchema> | null>(null);
  const [email, setEmail] = useState(""), [role, setRole] = useState<Role>("staff"), [note, setNote] = useState(""), [link, setLink] = useState<string | null>(null);
  const load = useCallback(() => get("/members", TeamSchema).then(setTeam, (e: unknown) => setNote(messageOf(e))), []);
  useEffect(() => { void load(); }, [load]);
  const act = async (work: () => Promise<unknown>, done: string) => { try { await work(); setNote(done); } catch (e) { setNote(messageOf(e)); } await load(); };
  const invite = (e: FormEvent) => {
    e.preventDefault();
    setLink(null);
    void act(async () => { const made = await post("/invites", { email, role }, InvitedSchema); setEmail(""); setLink(made.mailed ? null : made.link); }, `Đã mời ${email}.`);
  };
  return (
    <section className="account-block"><h2>Thành viên</h2>
      {team && <div className="grid-table"><table><thead><tr><th scope="col">Người dùng</th><th scope="col">Vai</th><th scope="col">Trạng thái</th><th><span className="sr-only">Thao tác</span></th></tr></thead><tbody>
        {team.members.map((m) => <tr key={m.id}><th scope="row">{m.name}<small>{m.email}</small></th>
          <td>{owner && m.role !== "owner" ? <select aria-label={`Vai của ${m.email}`} value={m.role} onChange={(e) => void act(() => call(`/members/${m.id}`, "PATCH", { role: e.target.value }), "Đã đổi vai.")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select> : nameOf(m.role)}</td><td>Đang dùng</td>
          <td>{owner && m.role !== "owner" && <button type="button" className="quiet danger" aria-label={`Gỡ ${m.email}`} onClick={() => { if (window.confirm(`Gỡ ${m.email} khỏi đội?`)) void act(() => call(`/members/${m.id}`, "DELETE"), "Đã gỡ."); }}>Gỡ</button>}</td></tr>)}
        {team.invites.map((i) => <tr key={i.id}><th scope="row">{i.email}</th><td>{nameOf(i.role)}</td><td>Chờ nhận lời</td><td>{owner && <button type="button" className="quiet danger" aria-label={`Hủy lời mời ${i.email}`} onClick={() => void act(() => call(`/invites/${i.id}`, "DELETE"), "Đã hủy lời mời.")}>Hủy</button>}</td></tr>)}</tbody></table></div>}
      {owner && <form className="invite-form" onSubmit={invite}><label><span>Email người muốn mời</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label><span>Vai</span><select value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></label><button type="submit" className="secondary">Mời vào đội</button></form>}
      <p role="status" className="fine">{note}</p>
      {link && <><p>Máy chủ chưa nối email. Hãy tự gửi link này cho người được mời, link dùng một lần trong 7 ngày.</p><CopyLink url={link} label="Chép link mời" /></>}
    </section>
  );
}

const when = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
export function AuditLog() {
  const [rows, setRows] = useState<z.infer<typeof AuditSchema> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { get("/audit", AuditSchema).then(setRows, (e: unknown) => setError(messageOf(e))); }, []);
  return <section className="account-block"><h2>Nhật ký thao tác</h2>{error && <p className="alert" role="alert">{error}</p>}
    {rows && (rows.length ? <div className="grid-table"><table><thead><tr><th scope="col">Lúc</th><th scope="col">Người làm</th><th scope="col">Việc</th></tr></thead><tbody>{rows.map((r) => <tr key={r.id}><td>{when.format(new Date(r.at))}</td><td>{r.who}</td><td>{r.text}</td></tr>)}</tbody></table></div> : <p>Chưa có thao tác nào.</p>)}</section>;
}
