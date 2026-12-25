"use client";
import { useEffect, useState } from "react";

/** Cuộn qua đầu trang thì vẫn thấy đang làm gói nào. */
export function PinnedName({ name, left }: { name: string; left: string | null }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const head = document.querySelector(".stage-title");
    if (!head) return;
    const watch = new IntersectionObserver(([entry]) => setOn(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    watch.observe(head);
    return () => watch.disconnect();
  }, []);
  return <div className="pinned" data-on={on}><b>{name}</b>{left && <span>{left}</span>}<button type="button" className="quiet" onClick={() => window.scrollTo({ top: 0 })}>Lên đầu</button></div>;
}
