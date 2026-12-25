"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { extract } from "@/lib/extract";
import type { Tender } from "@/lib/model";
import { pagesOf } from "@/lib/pdf";
import type { OpenPage } from "./AskDossier";

type Found = ReturnType<typeof extract>;
const FIRST = 6;

/** Lưới vét: câu có dấu hiệu bắt buộc nhưng chưa gắn với tiêu chí nào đang chấm. */
export function Sweep({ tender, onOpen }: { tender: Tender; onOpen: OpenPage }) {
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const { fileId } = tender;
  useEffect(() => {
    if (!fileId) return;
    let live = true;
    pagesOf(fileId).then((pages) => { if (live) { const strict = extract(pages); setFound(strict.criteria.length ? strict : extract(pages, true)); } },
      (e: unknown) => { console.error(e); if (live) setError(e instanceof Error ? e.message : "Không đọc được hồ sơ."); });
    return () => { live = false; };
  }, [fileId]);
  if (!fileId) return <div className="dossier"><p>Gói này chưa có tệp hồ sơ. <Link href={`/import?tender=${tender.id}`}>Nạp tệp PDF</Link></p></div>;
  if (error) return <p className="alert" role="alert">{error}</p>;
  if (!found) return <p role="status" className="fine">Đang quét {tender.pageCount} trang…</p>;
  if (!found.criteria.length) return <div className="dossier"><p>Không thấy bảng tiêu chuẩn năng lực trong tệp này nên chưa quét được. Hãy dùng mục Hỏi hồ sơ.</p></div>;
  const known = tender.versions[tender.versions.length - 1].criteria;
  const rest = found.leftovers.filter((l) => !known.some((c) => c.quote === l.text));
  return (
    <div className="dossier"><p>{rest.length ? `${rest.length} câu có thể là yêu cầu bắt buộc, chưa nằm trong phần chấm.` : "Không thấy thêm câu nào giống yêu cầu bắt buộc."}</p>
      <ol className="answers">{rest.slice(0, all ? undefined : FIRST).map((s, i) => <li key={i}><p>{s.text}</p><button type="button" className="quiet flush" onClick={() => onOpen(s.page, s.text)}>Mở trang {s.page}</button></li>)}</ol>
      {!all && rest.length > FIRST && <button type="button" className="quiet flush" onClick={() => setAll(true)}>Xem cả {rest.length} câu</button>}
    </div>
  );
}
