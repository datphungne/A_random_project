"use client";
import Link from "next/link";
import { useEffect } from "react";
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main className="page"><div className="empty" role="alert"><h1>Trang này gặp lỗi</h1><p>Dữ liệu đã lưu vẫn còn nguyên. Thử mở lại, nếu vẫn lỗi thì tải bản sao lưu trong trang Tài khoản.</p><div className="actions"><button type="button" className="primary" onClick={reset}>Thử lại</button><Link href="/account" className="secondary as-link">Mở trang Tài khoản</Link></div></div></main>;
}
