import Link from "next/link";
export default function NotFound() {
  return <main className="page"><div className="empty"><h1>Không có trang này</h1><p>Đường dẫn có thể đã đổi hoặc gõ thiếu.</p><div className="actions"><Link href="/tenders" className="primary as-link">Về danh sách gói thầu</Link></div></div></main>;
}
