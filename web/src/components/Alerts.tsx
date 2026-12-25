"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { save } from "@/lib/biddocs";
import { todayIso } from "@/lib/dates";
import type { Data } from "@/lib/model";
import { notices, toCalendar } from "@/lib/notices";

/** Nhắc việc trong ứng dụng; muốn nhắc trên điện thoại thì tải tệp lịch. */
export function Alerts({ data }: { data: Data }) {
  const box = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => { if (box.current) box.current.open = false; }, [path, query]);
  useEffect(() => {
    const close = (e: Event) => {
      if (!box.current?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current.contains(e.target as Node)) box.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);
  const list = notices(data, todayIso());
  const urgent = list.filter((n) => n.urgent).length;
  const dated = list.some((n) => n.date);
  return (
    <details className="alerts" ref={box}>
      <summary><span className="long">Nhắc việc</span><svg className="short" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" role="img" aria-label="Nhắc việc"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4" /></svg>{list.length > 0 && <b data-urgent={urgent > 0}>{list.length}</b>}</summary>
      <div className="alerts-body">
        {list.length === 0 ? <p>Không có việc nào cần nhắc.</p>
          : <ul>{list.map((n) => <li key={n.id} data-urgent={n.urgent}><Link href={n.href} onClick={() => { if (box.current) box.current.open = false; }}><b>{n.title}</b><span>{n.detail}</span></Link></li>)}</ul>}
        {dated && <button type="button" className="quiet" onClick={() => save(new Blob([toCalendar(list, new Date().toISOString())], { type: "text/calendar" }), "nhac-viec-we-can-bid.ics")}>Tải lịch nhắc cho điện thoại</button>}
      </div>
    </details>
  );
}
