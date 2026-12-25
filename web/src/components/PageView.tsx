"use client";
import { useEffect, useRef, useState } from "react";
import { renderPage } from "@/lib/pdf";
import type { Box } from "@/lib/pdf";

/** Trang gốc của hồ sơ, tô sáng đúng câu trích. */
export function PageView({ fileId, page, quote }: { fileId: string; page: number; quote: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const node = holder.current;
    if (!node) return;
    let live = true;
    const canvas = document.createElement("canvas"); // canvas mới mỗi lần để hai lượt vẽ không đè nhau
    setError(null);
    renderPage(fileId, page, quote, canvas, node.clientWidth)
      .then((found) => {
        if (!live) return;
        node.querySelector("canvas")?.remove();
        node.prepend(canvas);
        setBoxes(found);
      })
      .catch((e: unknown) => { console.error(e); if (live) setError(e instanceof Error ? e.message : "Không mở được trang gốc."); });
    return () => { live = false; };
  }, [fileId, page, quote]);
  useEffect(() => { holder.current?.querySelector("mark")?.scrollIntoView({ block: "center", behavior: "instant" }); }, [boxes]);
  return (
    <figure className="paper">
      {error ? <p role="alert">{error}</p> : null}
      <div ref={holder} className="paper-sheet" role="img" aria-label={`Trang ${page} của hồ sơ mời thầu`}>
        {boxes.map((b, i) => <mark key={i} style={{ left: b.left, top: b.top, width: b.width, height: b.height }} />)}
      </div>
      <figcaption>Trang {page} của hồ sơ gốc</figcaption>
    </figure>
  );
}
