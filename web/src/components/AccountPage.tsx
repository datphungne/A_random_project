"use client";
import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { deleteFile } from "@/lib/pdf";
import { changePassword, deleteAccount, logOut, onServer, rename, useAccount } from "@/lib/session";
import { useData, wipeData } from "@/lib/store";
import { authMessage } from "./AuthForm";
import { NetworkListing } from "./Network";
import { PasswordField } from "./PasswordField";
import { Backup, Plans } from "./Plans";

/** Chạy một việc, giữ thông báo xong hoặc lỗi ngay cạnh nút bấm. */
function useAction() {
  const [state, setState] = useState<{ busy: boolean; text: string; bad: boolean }>({ busy: false, text: "", bad: false });
  const run = (work: () => void | Promise<void>, done: string) => async (e: FormEvent) => {
    e.preventDefault();
    setState({ busy: true, text: "", bad: false });
    try { await work(); setState({ busy: false, text: done, bad: false }); } catch (error) { setState({ busy: false, text: authMessage(error), bad: true }); }
  };
  return { ...state, run, note: <p role="status" className={state.bad ? "alert" : "fine"}>{state.text}</p> };
}

function Password() {
  const action = useAction();
  const [now, setNow] = useState("");
  const [next, setNext] = useState("");
  return (
    <form className="account-block" onSubmit={action.run(async () => { await changePassword(now, next); setNow(""); setNext(""); }, "Đã đổi mật khẩu.")}>
      <h2>Đổi mật khẩu</h2>
      <PasswordField label="Mật khẩu hiện tại" fresh={false} value={now} onChange={setNow} /><PasswordField label="Mật khẩu mới" fresh value={next} onChange={setNext} />
      <button type="submit" className="secondary" disabled={action.busy}>Đổi mật khẩu</button>{action.note}
    </form>
  );
}
function Remove() {
  const action = useAction();
  const [password, setPassword] = useState("");
  const remove = () => deleteAccount(password, () => {
    for (const id of wipeData()) deleteFile(id).catch((e: unknown) => console.error("Không xóa được tệp", e));
  });
  return (
    <details className="account-block"><summary>Xóa tài khoản</summary>
      <form onSubmit={action.run(remove, "")}><p>Xóa tài khoản, kho năng lực, mọi gói thầu và tệp PDF {onServer() ? "khỏi máy chủ" : "khỏi trình duyệt này"}. Không khôi phục được.</p>
        <PasswordField label="Nhập mật khẩu để xóa" fresh={false} value={password} onChange={setPassword} />
        <button type="submit" className="secondary danger" disabled={action.busy}>Xóa vĩnh viễn</button>{action.note}</form></details>
  );
}

export function AccountPage() {
  const account = useAccount();
  const data = useData();
  const action = useAction();
  const [name, setName] = useState(account?.name ?? "");
  if (!account || !data) return null;
  if (account.guest) return <main className="page account"><div className="page-head"><h1>Gói dùng</h1></div><p>Bạn đang dùng thử. <Link href="/signup">Tạo tài khoản</Link> để có kho dữ liệu riêng.</p><Plans data={data} /></main>;
  return (
    <main className="page account">
      <div className="page-head"><h1>Tài khoản</h1><button type="button" className="secondary" onClick={logOut}>Đăng xuất</button></div>
      <p>{account.email}, {data.company.name}. Sửa thông tin công ty trong <Link href="/vault">kho năng lực</Link>.</p>
      <Plans data={data} />
      <form className="account-block" onSubmit={action.run(() => rename(name), "Đã lưu.")}><h2>Tên hiển thị</h2>
        <label><span>Tên của bạn</span><input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <button type="submit" className="secondary" disabled={action.busy}>Lưu tên</button>{action.note}</form>
      <Password />
      {account.role === "owner" && <NetworkListing />}
      <Backup />
      <Remove />
    </main>
  );
}
