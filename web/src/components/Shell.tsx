"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { filmMode } from "@/lib/film";
import { hasAccounts, isPrivate, logOut, useAccount } from "@/lib/session";
import type { Account } from "@/lib/session";
import { fixedRole, loadSample, startEmpty, startTrial, update, useData, useSaveError } from "@/lib/store";
import { Alerts } from "./Alerts";
import { Background } from "./Background";
import { Glossary } from "./Glossary";
import { QuickEntry } from "./QuickEntry";
import { ROLE_LABEL } from "./TeamPage";
import { ROLES } from "@/lib/model";
import { api } from "@/lib/api";
import type { Tone } from "./Background";

const ToneContext = createContext<(tone: Tone) => void>(() => undefined);
/** Đổi tông nền theo kết luận của trang đang mở. */
export function useTone(tone: Tone) {
  const setTone = useContext(ToneContext);
  useEffect(() => {
    setTone(tone);
    return () => setTone("steel");
  }, [setTone, tone]);
}

const APP_LINKS: { href: string; label: string; short?: string; wide?: boolean }[] = [{ href: "/", label: "Trang chủ", wide: true }, { href: "/tenders", label: "Gói thầu" }, { href: "/radar", label: "Săn gói" }, { href: "/vault", label: "Kho năng lực", short: "Kho" }, { href: "/report", label: "Báo cáo", wide: true }];

function AppNav({ account, path }: { account: Account; path: string }) {
  const data = useData();
  const at = (href: string) => (path === href ? "page" as const : href === "/tenders" && (path === "/tender" || path === "/import") ? "true" as const : undefined);
  return (
    <nav aria-label="Chính">
      {APP_LINKS.map((l) => <Link key={l.href} href={l.href} className={l.wide ? "nav-link long" : "nav-link"} aria-current={at(l.href)} aria-label={l.label}>{l.short ? <><span className="long">{l.label}</span><span className="short">{l.short}</span></> : l.label}</Link>)}
      {data && data.role !== "viewer" && <QuickEntry data={data} />}
      {data && <Suspense><Alerts data={data} /></Suspense>}
      {account.guest
        ? <Link href="/signup" className="nav-link strong"><span className="long">Tạo tài khoản</span><span className="short">Đăng ký</span></Link>
        : <Link href="/account" className="me" aria-label={`Tài khoản của ${account.name}`} aria-current={at("/account")}><i aria-hidden="true">{account.name.slice(0, 1).toUpperCase()}</i><span>{account.name}</span></Link>}
    </nav>
  );
}
function PublicNav({ account }: { account: Account | null | undefined }) {
  return (
    <nav aria-label="Chính">
      <Link href="/about#gia" className="nav-link wide-only">Bảng giá</Link>
      <Link href="/about#hoi-dap" className="nav-link wide-only">Hỏi đáp</Link>
      {account ? <Link href="/" className="nav-link strong">Vào ứng dụng</Link>
        : <><Link href="/login" className="nav-link">Đăng nhập</Link><Link href="/signup" className="nav-link strong">Tạo tài khoản</Link></>}
    </nav>
  );
}

function AppFooter({ account }: { account: Account }) {
  const data = useData();
  return (
    <footer>
      <span>{api.mode === "browser" ? "Dữ liệu chỉ lưu trong trình duyệt này." : account.guest ? "Hồ sơ được đọc trên máy chủ, dữ liệu dùng thử lưu trong trình duyệt này." : "Dữ liệu lưu trên máy chủ."} Phần chấm tính bằng quy tắc, không gọi AI. <Glossary /></span>
      <span className="foot-links"><Link href="/report">Báo cáo</Link><Link href="/team">Đội và quyền</Link><Link href="/data">Dữ liệu của bạn</Link></span>
      {data && !fixedRole(account) && <span className="role-pick">Xem với vai <span className="yesno">{ROLES.map((r) => <button key={r} type="button" aria-pressed={data.role === r} onClick={() => update((d) => ({ ...d, role: r }))}>{ROLE_LABEL[r]}</button>)}</span></span>}
      {account.guest
        ? <><span>Đang dùng thử, công ty là giả định. <Link href="/about" className="quiet">Giới thiệu</Link></span><span className="reset">{data?.sample && <button type="button" className="quiet" onClick={() => { if (window.confirm("Xóa mọi thay đổi và nạp lại dữ liệu mẫu?")) loadSample(); }}>Làm lại từ đầu</button>}<button type="button" className="quiet" onClick={logOut}>Thoát bản thử</button></span></>
        : data?.sample ? <button type="button" className="quiet" onClick={() => { if (window.confirm("Xóa dữ liệu mẫu và bắt đầu với công ty của bạn?")) startEmpty(); }}>Đang xem dữ liệu mẫu. Bắt đầu với công ty của tôi</button>
        : data?.tenders.length === 0 && <button type="button" className="quiet" onClick={() => { if (window.confirm("Nạp dữ liệu mẫu? Số liệu công ty bạn đã khai sẽ bị thay.")) loadSample(); }}>Nạp dữ liệu mẫu để xem</button>}
    </footer>
  );
}

function PrivatePage({ account, children }: { account: Account | null | undefined; children: ReactNode }) {
  const router = useRouter();
  const data = useData();
  const wasIn = useRef(false);
  useEffect(() => {
    if (account) wasIn.current = true;
    else if (account !== null) return;
    // Vừa thoát thì về trang giới thiệu; người mới vào thẳng bản mẫu; ai đã có tài khoản thì đăng nhập rồi quay lại đúng trang
    else if (!wasIn.current && !hasAccounts()) startTrial();
    else router.replace(wasIn.current ? "/about" : `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [account, router]);
  const waiting = !(account && data);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [waiting]);
  return account && data ? children : <main className="loading">{slow && api.mode === "server" ? "Chưa kết nối được máy chủ, đang thử lại…" : "Đang mở…"}</main>;
}

export function Shell({ children }: { children: ReactNode }) {
  const [tone, setTone] = useState<Tone>("steel");
  const path = usePathname();
  const account = useAccount();
  const error = useSaveError();
  const inside = isPrivate(path);
  useEffect(() => { document.documentElement.toggleAttribute("data-film", filmMode(window.location.search, window.sessionStorage)); }, [path]);
  return (
    <ToneContext.Provider value={setTone}>
      <Background tone={tone} />
      <div className="app">
        <header className="bar">
          <Link href="/" className="logo">We Can<i aria-hidden="true">’t</i> Bid</Link>
          {inside && account ? <AppNav account={account} path={path} /> : <PublicNav account={account} />}
        </header>
        {inside && error && <p className="alert" role="alert">{error}</p>}
        {inside ? <PrivatePage account={account}>{children}</PrivatePage> : children}
        {inside ? account && <AppFooter account={account} />
          : <footer><span>We Can Bid, bài dự thi VNPT AI Hackathon 2026</span><span>{api.mode === "browser" ? "Bản thử: dữ liệu nằm trong trình duyệt của bạn" : "Dùng thử thì dữ liệu nằm trong trình duyệt, có tài khoản thì nằm trên máy chủ"}</span></footer>}
      </div>
    </ToneContext.Provider>
  );
}
