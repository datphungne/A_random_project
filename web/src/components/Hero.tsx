"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { evaluate } from "@/lib/evaluate";
import { summary } from "@/lib/explain";
import { glide } from "@/lib/glide";
import { TRIAL_TENDER, seed } from "@/lib/seed";
import { useAccount } from "@/lib/session";
import { startTrial, useData } from "@/lib/store";
import { Gate } from "./Gate";
import { Share } from "./Share";
import { useTone } from "./Shell";
import { Verdict } from "./Verdict";

const PARTNER = "b";
const START_SHARE = 88; // ngoài vùng đủ, để thấy lúc chuyển
const GOOD_SHARE = 66;
// Ngày cố định vì phần này không hiện ngày; giúp trang dựng sẵn giống hệt trang trên máy
const SAMPLE = seed("2026-12-24");
const DATA = { ...SAMPLE, company: { ...SAMPLE.company, verified: [...SAMPLE.company.verified, "tax_done"] } };

/** app: đang ở trong ứng dụng, nút dẫn thẳng vào việc thay vì mời đăng ký */
export function Hero({ app = false }: { app?: boolean }) {
  const router = useRouter();
  const account = useAccount();
  const data = useData();
  const trial = data?.tenders.some((t) => t.id === TRIAL_TENDER);
  const [joined, setJoined] = useState(false);
  const [share, setShare] = useState(START_SHARE);
  const [selected, setSelected] = useState<string | null>(null);
  const stop = useRef<() => void>(() => undefined);
  const tender = useMemo(() => ({ ...DATA.tenders[0], partnerId: joined ? PARTNER : null, share }), [joined, share]);
  const result = useMemo(() => evaluate(DATA, tender), [tender]);
  const option = result.options.find((o) => o.partner.id === PARTNER);
  const criterion = result.criteria.find((c) => c.id === selected);
  useTone(result.allMet ? "green" : "red");

  /** Tự diễn một lần: thiếu, ghép thêm, chia lại việc, đủ. Người xem chạm vào là dừng. */
  const play = useCallback((wait: number) => {
    stop.current();
    setJoined(false);
    setShare(START_SHARE);
    const timers = [window.setTimeout(() => setJoined(true), wait)];
    let end = () => undefined as void;
    timers.push(window.setTimeout(() => { end = glide(START_SHARE, GOOD_SHARE, 1100, setShare); }, wait + 1500));
    stop.current = () => { timers.forEach(clearTimeout); end(); };
  }, []);
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) play(1800);
    return () => stop.current();
  }, [play]);
  const takeOver = () => stop.current();

  return (
    <section className="hero" onPointerDown={takeOver} onKeyDown={takeOver}>
      <Verdict can={result.allMet} unsure={false} />
      <p className="hero-line">{summary(result)}</p>
      <div className="hero-copy">
        <p className="hero-lead">Thiếu một điều kiện chưa phải là hết cách.</p>
        <p>Thả hồ sơ mời thầu vào, biết ngay mình thiếu gì và làm gì để dự được.</p>
        <div className="actions">{app ? <><Link href={trial ? `/tender?id=${TRIAL_TENDER}` : "/tenders"} className="primary as-link">{trial ? "Xem gói này" : "Gói thầu của tôi"}</Link><Link href="/import" className="secondary as-link">Thử hồ sơ của bạn</Link></>
          : account && !account.guest ? <Link href="/" className="primary as-link">Vào ứng dụng</Link>
          : <><button type="button" className="primary" onClick={() => router.push(startTrial())}>Dùng thử ngay</button><Link href="/signup" className="secondary as-link">Tạo tài khoản</Link></>}</div>
      </div>
      <div className="hero-gate"><Gate evaluation={result} data={DATA} tender={tender} selected={selected} onSelect={setSelected} />
        <p className="hero-quote">{criterion ? <><b>Trang {criterion.page}</b> “{criterion.quote}”</> : "Hồ sơ thật, 171 trang. Bấm một cột để xem câu gốc."}</p></div>
      <div className="hero-try">
        {joined && option ? <><h2>Chia việc với Công ty B</h2><Share share={share} option={option} onShare={setShare} /><button type="button" className="quiet flush" onClick={(ev) => { ev.stopPropagation(); play(700); }}>Xem lại từ đầu</button></>
          : <><h2>Thử ghép thêm một công ty nhỏ</h2>
            <button type="button" className="secondary" onClick={() => setJoined(true)}>Liên danh với Công ty B</button></>}
        <p className="fine">Hai công ty là giả định.</p>
      </div>
    </section>
  );
}
