"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError } from "@/lib/api";
import { SERVER } from "@/lib/api/http";
import { AuthError, MIN_PASSWORD, createAccount, logIn, openSession, safeNext, useAccount } from "@/lib/session";
import { guestHasData, prepareData, startTrial } from "@/lib/store";
import { PasswordField } from "./PasswordField";

export const authMessage = (error: unknown) => {
  if (error instanceof AuthError || error instanceof ApiError) return error.message;
  console.error(error);
  return "Có lỗi ngoài dự kiến. Hãy thử lại.";
};

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const router = useRouter();
  const params = useSearchParams();
  const account = useAccount();
  const next = safeNext(params.get("next"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", company: "", email: "", password: "", remember: true, carry: true });
  const canCarry = signup && account?.guest === true && guestHasData();
  // Người đã có tài khoản và đang đăng nhập thì không cần trang này
  useEffect(() => { if (account && !account.guest) router.replace(next); }, [account, next, router]);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (signup) {
        const id = await createAccount(form);
        // Tài khoản đã tạo xong thì vẫn cho vào, kể cả khi chưa chép được dữ liệu dùng thử
        await prepareData(id, form.company.trim(), canCarry && form.carry).catch((reason: unknown) => { console.error(reason); window.alert("Đã tạo tài khoản nhưng chưa chép được dữ liệu ban đầu. Bạn hãy nhập lại trong kho năng lực."); });
        openSession(id, form.remember);
      } else await logIn(form.email, form.password, form.remember);
    } catch (reason) {
      setError(authMessage(reason));
      setBusy(false);
    }
  }
  const tryOut = () => router.push(startTrial());

  return (
    <main className="auth">
      <div className="auth-side">
        <h1>{signup ? "Khai năng lực một lần, chấm mọi gói." : "Gói nào đang chờ bạn gỡ?"}</h1>
        <p>{signup ? "Tạo tài khoản xong, bạn nhập số liệu công ty rồi thả hồ sơ mời thầu đầu tiên vào." : "Đăng nhập để mở lại các gói thầu và kho năng lực của công ty bạn."}</p>
        <button type="button" className="secondary" onClick={tryOut}>Dùng thử, không cần tài khoản</button>
      </div>
      <form className="auth-form" onSubmit={(e) => void submit(e)}>
        <h2>{signup ? "Tạo tài khoản" : "Đăng nhập"}</h2>
        {signup && <>
          <label><span>Tên của bạn</span><input required maxLength={80} autoComplete="name" value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label><span>Tên công ty</span><input required maxLength={160} pattern=".*\S.*" title="Hãy nhập tên công ty" autoComplete="organization" value={form.company} onChange={(e) => set({ company: e.target.value })} /></label></>}
        <label><span>Email</span><input required type="email" autoComplete="email" value={form.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <PasswordField label="Mật khẩu" fresh={signup} value={form.password} onChange={(password) => set({ password })} />
        {signup && <p className="fine">Ít nhất {MIN_PASSWORD} ký tự. {!SERVER && "Bản này chưa có máy chủ nên quên mật khẩu là không lấy lại được."}</p>}
        {canCarry && <label className="proof"><input type="checkbox" checked={form.carry} onChange={(e) => set({ carry: e.target.checked })} /><span>Mang theo dữ liệu đang dùng thử</span></label>}
        <label className="proof"><input type="checkbox" checked={form.remember} onChange={(e) => set({ remember: e.target.checked })} /><span>Giữ đăng nhập 30 ngày trên máy này</span></label>
        {!signup && SERVER && <p><Link href="/password">Quên mật khẩu?</Link></p>}
        {error && <p className="alert" role="alert">{error}</p>}
        <button type="submit" className="primary big" disabled={busy}>{busy ? "Đang kiểm tra…" : signup ? "Tạo tài khoản" : "Đăng nhập"}</button>
        <p>{signup ? "Đã có tài khoản? " : "Chưa có tài khoản? "}<Link href={`${signup ? "/login" : "/signup"}${params.get("next") ? `?next=${encodeURIComponent(safeNext(params.get("next")))}` : ""}`}>{signup ? "Đăng nhập" : "Tạo tài khoản"}</Link></p>
      </form>
    </main>
  );
}
