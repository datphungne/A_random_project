"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { call } from "@/lib/api/http";
import { authMessage } from "./AuthForm";
import { PasswordField } from "./PasswordField";

/** Không có mã: xin thư đặt lại. Có mã sau dấu #: đặt mật khẩu mới. */
export function ResetPage() {
  const [token, setToken] = useState<string | null>(null);
  const [value, setValue] = useState(""), [note, setNote] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { setToken(window.location.hash.slice(1)); window.history.replaceState(null, "", "/password"); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      if (token) { await call("/password-resets/confirm", "POST", { token, password: value }); setNote("Đã đổi mật khẩu. Hãy đăng nhập lại."); }
      else { await call("/password-resets", "POST", { email: value }); setNote("Nếu email này có tài khoản, thư đặt lại sẽ tới trong vài phút."); }
    } catch (reason) { setError(authMessage(reason)); }
    setBusy(false);
  };
  if (token === null) return <main className="loading">Đang mở…</main>;
  return (
    <main className="auth"><div className="auth-side"><h1>{token ? "Đặt mật khẩu mới" : "Quên mật khẩu"}</h1><p>{token ? "Đổi xong, mọi thiết bị đang đăng nhập đều phải đăng nhập lại." : "Nhập email của bạn, chúng tôi gửi một đường dẫn dùng trong một giờ."}</p></div>
      <form className="auth-form" onSubmit={(e) => void submit(e)}>
        {note ? <p role="status">{note}</p> : <>{token ? <PasswordField label="Mật khẩu mới" fresh value={value} onChange={setValue} /> : <label><span>Email</span><input required type="email" autoComplete="email" value={value} onChange={(e) => setValue(e.target.value)} /></label>}
          {error && <p className="alert" role="alert">{error}</p>}<button type="submit" className="primary big" disabled={busy}>{token ? "Đổi mật khẩu" : "Gửi thư đặt lại"}</button></>}
        <p><Link href="/login">Về trang đăng nhập</Link></p></form></main>
  );
}
