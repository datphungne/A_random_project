"use client";
import { useRef } from "react";
import { TERMS } from "@/lib/glossary";

export function Glossary() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <><button type="button" className="quiet" onClick={() => dialog.current?.showModal()}>Giải thích từ</button>
    <dialog ref={dialog} className="sheet terms" aria-label="Giải thích từ" onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <div><h2>Giải thích từ</h2><dl>{TERMS.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl><button type="button" className="secondary" onClick={() => dialog.current?.close()}>Đóng</button></div></dialog></>;
}
