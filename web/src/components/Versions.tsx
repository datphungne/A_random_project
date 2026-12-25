"use client";
import Link from "next/link";
import { useState } from "react";
import { showDate } from "@/lib/dates";
import { evaluate } from "@/lib/evaluate";
import { compareVersions } from "@/lib/extract";
import type { Criterion } from "@/lib/extract";
import { money } from "@/lib/format";
import type { Data, Tender } from "@/lib/model";
import type { Status } from "@/lib/unlock";

const KIND = { same: "Giữ nguyên", changed: "Đã đổi", added: "Mới thêm", removed: "Đã bỏ" } as const;
const STATUS: Record<Status, string> = { met: "Đạt", blocked: "Vướng", unclear: "Chưa rõ" };
const need = (c?: Criterion) => (!c ? "Không có" : typeof c.value === "number" && c.op === ">=" ? `Từ ${money(c.value)}` : c.quote || "Phải đáp ứng");

/** So hai phiên bản của cùng gói: yêu cầu nào đổi, và kết quả chấm đổi ra sao. */
export function Versions({ data, tender }: { data: Data; tender: Tender }) {
  const count = tender.versions.length;
  const [from, setFrom] = useState(Math.max(0, count - 2));
  if (count < 2) return <div className="versions"><p>Gói này mới có một phiên bản. Khi bên mời thầu sửa hồ sơ, <Link href={`/import?tender=${tender.id}`}>nạp bản sửa đổi</Link> để so và chỉ chấm lại phần đã đổi.</p></div>;
  const old = tender.versions[Math.min(from, count - 2)], now = tender.versions[count - 1];
  const before = evaluate(data, { ...tender, versions: [old] }), after = evaluate(data, tender);
  const changes = compareVersions(old.criteria, now.criteria);
  const moved = changes.filter((c) => c.kind !== "same");
  return (
    <div className="versions">
      <div className="versions-head"><label><span>So bản hiện tại với</span><select value={from} onChange={(e) => setFrom(Number(e.target.value))}>{tender.versions.slice(0, -1).map((v, i) => <option key={v.id} value={i}>{v.label}, {showDate(v.at.slice(0, 10))}</option>)}</select></label>
        <p><b>{moved.length ? `${moved.length} yêu cầu đã đổi` : "Không yêu cầu nào đổi"}</b>, {changes.length - moved.length} giữ nguyên.</p></div>
      {moved.length > 0 && <div className="grid-table"><table><thead><tr><th scope="col">Yêu cầu</th><th scope="col">{old.label}</th><th scope="col">{now.label}</th><th scope="col">Kết quả chấm</th></tr></thead>
        <tbody>{moved.map((c) => { const it = (c.after ?? c.before)!, a = c.before && before.alone[c.before.id], b = c.after && after.alone[c.after.id];
          return <tr key={it.id}><th scope="row">{it.name}<small>{KIND[c.kind]}</small></th><td>{need(c.before)}</td><td>{need(c.after)}</td><td>{a ? STATUS[a] : "Chưa có"} → <b data-status={b}>{b ? STATUS[b] : "Không còn"}</b></td></tr>; })}</tbody></table></div>}
      <p className="fine">Kết quả chấm tính cho công ty mình khi đi một mình.</p>
    </div>
  );
}
