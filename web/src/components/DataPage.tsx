"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { mask, unmask } from "@/lib/mask";
import { update, useData } from "@/lib/store";

const SAMPLE = "Người đại diện: ông Nguyễn Văn Mẫu, số điện thoại 0900 000 000, email lienhe@example.com, CCCD 001000000000.";
const PLACES: [string, string, string][] = [
  ["Hồ sơ mời thầu đã công khai", "SmartReader, SmartBot của VNPT. Gemini nếu bạn cho phép", "Có thể"],
  ["Báo cáo tài chính, hợp đồng, kho năng lực", "SmartReader của VNPT và mô hình đặt tại Việt Nam", "Không"],
  ["Nhân sự, giấy tờ cá nhân", "SmartReader của VNPT và mô hình đặt tại Việt Nam", "Không"],
  ["Giá dự thầu, phương án liên danh", "Phần mềm tự tính, không gọi AI", "Không"],
];
export function DataPage() {
  const data = useData();
  const [text, setText] = useState(SAMPLE);
  if (!data) return null;
  const hidden = mask(text), count = Object.keys(hidden.map).length;
  return (
    <main className="page data-page"><div className="page-head"><h1>Dữ liệu của bạn đi đâu</h1></div>
      <p>{api.mode === "browser" ? "Bản này chạy hết trong trình duyệt, chưa gửi dữ liệu nào ra ngoài. Bảng dưới là cách bản có máy chủ sẽ xử lý." : "Hồ sơ mời thầu được đọc trên máy chủ của chúng tôi, chưa gửi cho dịch vụ AI nào. Bảng dưới là cách xử lý khi nối đủ các dịch vụ."}</p>
      <section className="account-block"><div className="grid-table"><table><thead><tr><th scope="col">Loại dữ liệu</th><th scope="col">Nơi xử lý</th><th scope="col">Ra nước ngoài</th></tr></thead><tbody>{PLACES.map(([a, b, c], i) => <tr key={a}><th scope="row">{a}</th><td>{b}</td><td>{i === 0 && !data.publicAbroad ? "Không" : c}</td></tr>)}</tbody></table></div>
        <label className="proof"><input type="checkbox" checked={data.publicAbroad} onChange={(e) => update((d) => ({ ...d, publicAbroad: e.target.checked }))} /><span>Cho phép dùng Gemini với hồ sơ mời thầu đã công khai, sau khi che dữ liệu cá nhân</span></label></section>
      <section className="account-block"><h2>Thử che dữ liệu cá nhân</h2><div className="mask-grid"><label><span>Văn bản gốc</span><textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div aria-live="polite"><p className="mask-title">Bản được gửi đi, đã che {count} chỗ</p><p className="mask-out">{hidden.text.split(/(\[[^\]\s]+_\d+\])/).map((x, i) => (i % 2 ? <mark key={i}>{x}</mark> : x))}</p></div></div>
        <p className="fine">{unmask(hidden) === text.normalize("NFC") ? "Khi có câu trả lời, các chỗ đã che được điền lại ngay trên hệ thống." : "Không điền lại được đúng như cũ, nên văn bản này sẽ không được gửi."} Bản này nhận tên người đứng sau danh xưng, bản có máy chủ dùng thêm mô hình nhận tên.</p></section>
    </main>
  );
}
