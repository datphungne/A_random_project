import { SERVER } from "@/lib/api/http";
import Link from "next/link";
import { Hero } from "@/components/Hero";

const STEPS = [
  { img: "san", w: 1052, h: 382, alt: "Danh sách gói đáng làm trong tuần, mỗi gói kèm lý do", title: "Mỗi tuần tối đa 5 gói đáng làm", text: "Chọn theo năng lực của bạn, kể cả gói phải ghép đối tác mới đủ." },
  { img: "doc", w: 1052, h: 600, alt: "Trang gốc của hồ sơ với câu yêu cầu được tô sáng cạnh danh sách tiêu chí", title: "Đọc hết, và chỉ đúng chỗ đã đọc", text: "Mỗi tiêu chí đi kèm số trang và câu nguyên văn được tô sáng." },
  { img: "go", w: 1052, h: 454, alt: "Danh sách việc cần làm đã xong và thanh chia phần việc với đối tác", title: "Thử mọi cách ghép, giữ cách ngắn nhất", text: "Bổ sung giấy tờ, liên danh, hay đề nghị sửa hồ sơ." },
  { img: "thu", w: 684, h: 336, alt: "Văn bản đề nghị làm rõ hồ sơ mời thầu đang được soạn", title: "Soạn văn bản hỏi, kịp hạn hỏi", text: "Trích đúng câu trong hồ sơ, tải về Word để bạn sửa và tự gửi." },
  { img: "sua", w: 541, h: 292, alt: "So sánh hồ sơ sửa đổi với bản trước, tiêu chí đã đổi được đánh dấu", title: "Hồ sơ sửa đổi thì chấm lại", text: "Nạp bản mới vào là thấy ngay tiêu chí nào đã đổi." },
  { img: "soat", w: 719, h: 201, alt: "Danh sách lỗi trong thư bảo lãnh, phần số và phần chữ không khớp", title: "Soát lỗi trước khi nộp", text: "Bắt lỗi có thể khiến hồ sơ bị loại, như bảo lãnh ghi số một đằng, chữ một nẻo." },
];
const PLANS = [
  { name: "Miễn phí", price: "0đ", note: "Phân tích thử 1 gói" },
  { name: "Theo gói", price: "500.000đ mỗi gói thầu", note: "Dự dưới 15 gói một năm" },
  { name: "Pro", price: "7,5 triệu đồng mỗi năm", note: "Tối đa 60 gói một năm", main: true },
  { name: "Business", price: "35 triệu đồng mỗi năm", note: "Đội thầu nhiều người, tối đa 120 gói" },
  { name: "Enterprise", price: "Báo giá riêng", note: "Cần triển khai riêng" },
];
const FAQ = [
  { q: "Hồ sơ của tôi có bị gửi đi đâu không?", a: SERVER ? "Hồ sơ mời thầu được đọc trên máy chủ của chúng tôi. Có tài khoản thì kho năng lực và gói thầu cũng lưu trên máy chủ, chỉ người trong đội bạn xem được. Dùng thử thì phần này nằm trong trình duyệt." : "Không. Bản này đọc PDF và chấm ngay trong trình duyệt, không có máy chủ nhận dữ liệu. Muốn chuyển máy, hãy tải bản sao lưu trong trang Tài khoản." },
  { q: "Kết quả này có thay được người làm thầu không?", a: "Không. Ứng dụng đọc và tính, còn bạn đối chiếu với bản gốc và quyết định. Nó cũng không nộp thầu hay gửi văn bản thay bạn." },
  { q: "Đọc được bản scan chưa?", a: "Có, nhận dạng ngay trong trình duyệt nên chậm và có thể sai chữ, bạn cần đối chiếu trang gốc. Vòng 2 dự kiến thay bằng VNPT SmartReader." },
  { q: "Hồ sơ loại nào đọc tốt nhất?", a: "Hồ sơ mua sắm hàng hóa có bảng tiêu chuẩn năng lực theo mẫu. Nhóm mới kiểm trên một hồ sơ thật loại này; với loại khác, bạn có thể tự thêm tiêu chí." },
  { q: "Phần nào đang là mô phỏng?", a: "Tin mời thầu ở trang Săn gói, mã duyệt của giám đốc, tin về bên mời thầu và việc trả tiền. Phần đọc hồ sơ, chấm, soạn và soát chạy thật trên máy bạn." },
  { q: "Quên mật khẩu thì sao?", a: SERVER ? "Bấm Quên mật khẩu ở trang đăng nhập để nhận thư đặt lại. Máy chủ phải được nối email thì thư mới gửi đi." : "Bản này chưa có máy chủ để gửi email đặt lại, nên không lấy lại được. Hãy lưu mật khẩu trong trình duyệt." },
];

export default function Page() {
  return (
    <main className="home">
      <Hero />
      <section className="steps" aria-label="Cách dùng">
        {STEPS.map((s) => (
          <article key={s.img}><div><h2>{s.title}</h2><p>{s.text}</p></div>
                  <img src={`/home/${s.img}.webp`} width={s.w} height={s.h} alt={s.alt} loading="lazy" /></article>))}
      </section>
      <section className="plans" id="gia"><div><h2>Giá dự kiến</h2><p>Bản thử đang miễn phí và chưa thu tiền.</p></div>
        <dl>{PLANS.map((p) => <div key={p.name} data-main={p.main}><dt>{p.name}</dt><dd><b>{p.price}</b><span>{p.note}</span></dd></div>)}</dl></section>
      <section className="faq" id="hoi-dap"><h2>Hỏi đáp</h2><div>{FAQ.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div></section>
      <section className="last"><p>Gói thầu bạn vừa định bỏ, thử chấm lại xem.</p><Link href="/signup" className="primary as-link">Tạo tài khoản</Link></section>
    </main>
  );
}
