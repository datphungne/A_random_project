"use client";
import Link from "next/link";
import { money } from "@/lib/format";
import { report } from "@/lib/report";
import { useData } from "@/lib/store";

export function ReportPage() {
  const data = useData();
  if (!data) return null;
  const r = report(data), closed = r.won + r.lost;
  const log = data.tenders.flatMap((t) => t.log.map((l) => ({ ...l, tender: t }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12);
  const rows: [string, number, string][] = [
    ["Gói đang theo dõi", r.total, ""], ["Đã chốt dự được", r.ready, r.unlocked ? `${r.unlocked} gói ban đầu còn vướng` : ""], ["Đã nộp hồ sơ", r.submitted, ""],
    ["Trúng thầu", r.won, r.wonValue ? `Tổng ${money(r.wonValue)}` : ""], ["Chưa có cách gỡ", r.stuck, r.stuck ? "Nên dừng sớm hoặc tìm thêm đối tác" : ""],
  ];
  return (
    <main className="page report"><div className="page-head"><h1>{r.unlocked ? `${r.unlocked} gói đã gỡ được vướng` : r.total ? `${r.total} gói đang theo dõi` : "Chưa có gì để báo cáo"}</h1></div>
      {r.total === 0 ? <p>Thêm <Link href="/import">hồ sơ mời thầu</Link> đầu tiên để bắt đầu.</p> : <div className="report-grid">
        <section><h2>Từ theo dõi đến trúng thầu</h2><div className="grid-table"><table><tbody>{rows.map(([label, n, note]) => <tr key={label}><th scope="row">{label}{note && <small>{note}</small>}</th><td className="num big">{n}</td></tr>)}</tbody></table></div>
          <p className="fine">{closed ? `Tỷ lệ trúng ${Math.round((r.won / closed) * 100)}% trên ${closed} gói đã có kết quả.` : "Tỷ lệ trúng sẽ hiện khi có gói được ghi kết quả."}</p></section>
        <section><h2>Hay vướng nhất ở đâu</h2>{r.reasons.length ? <div className="grid-table"><table><tbody>{r.reasons.map((x) => <tr key={x.name}><th scope="row">{x.name}</th><td className="num">{x.count} gói</td></tr>)}</tbody></table></div> : <p>Không gói nào đang vướng.</p>}
          <p className="fine">Tính khi công ty mình đi một mình. Đây là chỗ nên bồi đắp năng lực hoặc tìm đối tác.</p></section>
        <section className="wide"><h2>Hoạt động gần đây</h2>{log.length ? <ol className="activity">{log.map((l, i) => <li key={i}><time dateTime={l.at}>{new Date(l.at).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}</time><span>{l.text}</span><Link href={`/tender?id=${l.tender.id}&tab=history`}>{l.tender.name}</Link></li>)}</ol> : <p>Chưa có hoạt động nào.</p>}</section></div>}
    </main>
  );
}
