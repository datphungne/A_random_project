# We Can Bid, bản web

Chạy được hai kiểu. Mặc định mọi việc diễn ra trong trình duyệt. Đặt `NEXT_PUBLIC_API_URL` rồi build thì tài khoản, dữ liệu và tệp nằm trên máy chủ ở `../backend`. Cột "Bản này" nói về kiểu mặc định.

```
npm install
npm run dev        # http://localhost:3210
npm test           # kiểm trích xuất, chấm, hạn hỏi
npm run build && npm start
```

| Việc | Ở đâu | Bản này |
|---|---|---|
| Đọc PDF có chữ | `src/lib/pdf.ts` | pdf.js, trong trình duyệt |
| Trích tiêu chí theo mẫu | `src/lib/extract.ts` | Quy tắc, không AI. Vòng 2: SmartBot và Gemini cho câu chữ tự do |
| Chấm, tìm đường gỡ | `src/lib/unlock.ts`, `evaluate.ts` | Khớp bản Python trên 400 ca ngẫu nhiên |
| Hạn hỏi | `src/lib/dates.ts` | Chưa trừ ngày lễ |
| Tài khoản, đăng nhập | `src/lib/session.ts` | Mật khẩu băm PBKDF2, mỗi tài khoản một ngăn dữ liệu, khóa 30 giây sau 5 lần sai. Nằm trong trình duyệt nên chỉ ngăn dùng nhầm, không chống được người mở công cụ lập trình. Có máy chủ: argon2 và cookie HttpOnly |
| Lưu dữ liệu | `src/lib/store.ts` | localStorage và IndexedDB. Có máy chủ: `remote-store.ts`, báo khi hai người sửa cùng lúc |
| Trang chủ (`/`) | `src/components/Hero.tsx` | Một màn: CAN'T BID thành CAN BID, kèm nút vào gói mẫu và nạp hồ sơ của mình. Các chức năng nằm trên thanh điều hướng và trong từng gói. Trang giới thiệu ở `/about` |
| Quét câu dễ bỏ sót | `src/components/Sweep.tsx` | Câu có thể là yêu cầu bắt buộc, chưa nằm trong phần chấm |
| Săn gói | `src/lib/radar.ts` | Tin mời thầu là mẫu, phần chấm là thật. Vòng 2: tin từ Hệ thống mạng đấu thầu quốc gia |
| Đọc trang scan | `src/lib/ocr.ts`, `columns.ts` | Tesseract trong trình duyệt. Vòng 2: VNPT SmartReader |
| Trợ lý hỏi đáp | `src/lib/assistant.ts`, `components/Conversation.tsx` | Nhiều lượt. Câu về phương án lấy từ kết quả chấm, còn lại trích nguyên văn hồ sơ kèm trang. Không sinh câu trả lời bằng AI. Vòng 2: VNPT SmartBot |
| Đọc thành tiếng, biên bản họp | `src/lib/speech.ts`, `meeting.ts` | Giọng có sẵn trên máy; biên bản do người dùng dán. Vòng 2: VNPT SmartVoice |
| Tin về bên mời thầu | `src/components/Buyer.tsx` | Bài báo thật với gói có trong 26 vụ đã nghiên cứu, còn lại là tin mẫu. Vòng 2: vnSocial |
| Duyệt của giám đốc | `src/components/AskFlow.tsx` | Mã 6 số mô phỏng, hiện ngay trên màn hình. Có máy chủ: mã do máy chủ kiểm, gửi qua email khi đã nối SMTP |
| Mời đối tác | `src/lib/invite.ts` | Dữ liệu nằm trong phần # của link, không qua máy chủ |
| Soạn và soát hồ sơ | `src/lib/biddocs.ts`, `preflight.ts` | Bằng quy tắc, chạy thật |
| Nối máy chủ | `src/lib/api/`, `API.md`, `../backend` | Đặt `NEXT_PUBLIC_API_URL` thì đọc hồ sơ, hỏi đáp, đăng nhập và lưu dữ liệu chạy trên máy chủ. Khách dùng thử vẫn lưu ở trình duyệt |
| Kiểm chéo tiêu chí | `src/lib/api/check.ts` | Bằng quy tắc: câu trích đúng trang, con số nằm trong câu. Chưa khớp thì ghi Chưa rõ. Vòng 2: SmartBot |
| Danh sách gói của mình | `src/lib/leadfile.ts` | Nhập từ Excel, CSV hoặc bảng dán, chấm thật |
| So phiên bản | `src/components/Versions.tsx` | Chạy thật |
| Nhân sự, thiết bị | `src/lib/crew.ts` | Báo trùng người giữa các gói, chứng chỉ hết hạn. Thiết bị mới lưu, chưa đối chiếu |
| Ghép bảng khối lượng | `src/lib/items.ts` | So từ chung, người dùng chọn. Sau này: BGE-M3 |
| Mạng lưới đối tác | `src/lib/network.ts` | Công ty là mẫu, phần tính khớp là thật. Có máy chủ: các khách hàng đồng ý hiện |
| Báo cáo | `src/lib/report.ts` | Đếm từ dữ liệu thật trong trình duyệt |
| Đội và quyền | `src/components/TeamPage.tsx` | Lời mời là mô phỏng. Có máy chủ: mời thật, quyền do máy chủ kiểm, có nhật ký thao tác |
| Che dữ liệu cá nhân | `src/lib/mask.ts` | Bằng quy tắc, tên người chỉ nhận khi đứng sau danh xưng. Máy chủ thêm mô hình nhận tên |
| Gói dùng | `src/lib/plans.ts` | Đếm lượt thật, trả tiền là mô phỏng |

Đã kiểm trên một hồ sơ hàng hóa thật 171 trang (mẫu 4A, Thông tư 22/2024). Mẫu xây lắp và mẫu theo luật mới chưa được kiểm.
Dữ liệu mẫu: hai gói thầu là thật, các công ty và ngày đóng thầu là giả định.
