"use client";
import { useEffect, useState } from "react";

export type Tone = "steel" | "red" | "green";
const TONES: Tone[] = ["steel", "red", "green"];
const REST_AFTER_MS = 2500;

/** Nền là ảnh dựng sẵn, chỉ đổi độ mờ. Ảnh của tông chưa dùng tới được tải sau, để trang hiện nhanh trên điện thoại. */
export function Background({ tone }: { tone: Tone }) {
  const [rest, setRest] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setRest(true), REST_AFTER_MS); return () => clearTimeout(id); }, []);
  return (
    <div className="backdrop" aria-hidden="true">
      {TONES.map((name) => <div key={name} className="backdrop-layer" data-on={name === tone} style={rest || name === tone ? { backgroundImage: `url(/bg/${name}.webp)` } : undefined} />)}
      <div className="backdrop-shade" />
    </div>
  );
}
