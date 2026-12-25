"use client";
import { useEffect, useRef, useState } from "react";
import type { Data } from "@/lib/model";
import { QuickFill } from "./QuickFill";

/** Nhập nhanh có ở mọi trang, mở ngay tại chỗ nên gói đang xem được chấm lại liền. */
export function QuickEntry({ data }: { data: Data }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  const close = () => dialog.current?.close();
  return <>
    <button type="button" className="nav-link quick-open" aria-haspopup="dialog" aria-label="Nhập nhanh" onClick={() => setOpen(true)}><span className="long">Nhập nhanh</span><span className="short">Nhập</span></button>
    {open && <dialog ref={dialog} className="sheet quick-sheet" aria-label="Nhập nhanh" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === dialog.current) close(); }}>
      <button type="button" className="secondary sheet-close" onClick={close}>Đóng</button><QuickFill data={data} open /></dialog>}
  </>;
}
