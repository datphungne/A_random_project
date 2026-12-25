"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { call } from "@/lib/api/http";
import { useAccount } from "@/lib/session";
import { authMessage } from "./AuthForm";

const KEEP = "we-can-bid.join";
/** Nhận lời mời vào đội. Mã nằm sau dấu # nên không đi lên máy chủ web; giữ tạm để không mất khi phải đăng nhập. */
export function JoinPage() {
  const account = useAccount();
  const [token, setToken] = useState<string | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    const fromLink = window.location.hash.slice(1);
    if (fromLink) { sessionStorage.setItem(KEEP, fromLink); window.history.replaceState(null, "", "/join"); }
    setToken(sessionStorage.getItem(KEEP) ?? "");
  }, []);
  const accept = async () => {
    setBusy(true);
    try { await call("/invites/accept", "POST", { token }); sessionStorage.removeItem(KEEP); window.location.assign("/tenders"); } catch (e) { setError(authMessage(e)); setBusy(false); }
  };
  if (token === null || account === undefined) return <main className="loading">Đang mở…</main>;
  return (
    <main className="page"><div className="page-head"><h1>Lời mời vào đội</h1></div>
      {!token ? <p>Link này thiếu mã mời. Hãy mở lại đúng link bạn nhận được.</p>
        : account && !account.guest ? <><p>Bạn đang đăng nhập bằng {account.email}. Vào đội rồi, bạn sẽ thấy gói thầu và kho năng lực của đội thay cho dữ liệu riêng.</p><button type="button" className="primary" disabled={busy} onClick={() => void accept()}>Vào đội</button></>
        : <><p>Hãy đăng nhập hoặc tạo tài khoản bằng đúng email được mời, rồi bấm vào đội.</p><div className="actions"><Link href="/login?next=/join" className="primary as-link">Đăng nhập</Link><Link href="/signup?next=/join" className="secondary as-link">Tạo tài khoản</Link></div></>}
      {error && <p className="alert" role="alert">{error}</p>}
    </main>
  );
}
