# Hợp đồng API giữa giao diện và máy chủ

Máy chủ nằm ở `../backend`. Đặt `NEXT_PUBLIC_API_URL=http://localhost:8000` rồi build là giao diện dùng máy chủ. Khuôn dữ liệu: `src/lib/api/contract.ts` phía giao diện, `backend/app/schemas.py` phía máy chủ. Danh sách lệnh đầy đủ có ở `/docs` khi máy chủ đang chạy.

Phiên đăng nhập đi bằng cookie `HttpOnly`. Máy chủ chỉ nhận yêu cầu từ các địa chỉ trong `WEB_ORIGINS`.

## Giao diện đã gọi

| Lệnh | Gửi | Nhận |
|---|---|---|
| `POST /v1/analyses` | multipart, trường `file` là PDF | `Job` |
| `GET /v1/analyses/{id}` | | `Job`, giao diện hỏi lại mỗi 1,5 giây |
| `POST /v1/analyses/{id}/questions` | `{ "question": "..." }` | `{ "text": "...", "sources": [{ "page": 50, "text": "..." }] }` |
| `POST /v1/sessions/guest` | | tự gọi khi khách dùng thử nạp hồ sơ |

`Job`: `{ id, state, stage, done, total, error, result }`
- `state`: `running`, `done`, `failed`. Lỗi thì `error` là câu tiếng Việt cho người dùng đọc.
- `stage`: `read`, `extract`, `confirm`. Bước `match` do giao diện tự tính.
- `result`: `{ name, kind, pages, criteria, leftovers, scannedPages, checker }`. `checker` là tên bộ kiểm chéo thật sự đã chạy.

Mỗi tiêu chí có `review`. Chỉ `agree` và `person` mới được ghi Đạt. `differ`, `none` hoặc thiếu trường này đều ghi Chưa rõ.

Câu hỏi về phương án (còn vướng gì, liên danh với ai) tính bằng quy tắc ở giao diện. Chỉ câu hỏi về nội dung hồ sơ mới gửi lên máy chủ.

## Tài khoản và dữ liệu

| Việc | Lệnh | Ở giao diện |
|---|---|---|
| Đăng ký, đăng nhập, đổi mật khẩu, xóa tài khoản | `/v1/accounts`, `/v1/sessions`, `/v1/me` | `src/lib/session.ts`, `remote-account.ts` |
| Quên mật khẩu | `POST /v1/password-resets`, `/confirm` | `ResetPage.tsx` |
| Lưu dữ liệu công ty | `GET`, `PUT /v1/workspace` kèm `version`, lệch thì 409 | `src/lib/remote-store.ts` |
| Tệp gốc | `PUT`, `GET`, `DELETE /v1/files/{id}` | `src/lib/pdf.ts` |
| Đội, lời mời, nhật ký | `/v1/members`, `/v1/invites`, `/v1/audit` | `TeamServer.tsx`, `JoinPage.tsx` |
| Duyệt văn bản hỏi | `POST /v1/approvals`, `/confirm` | `AskFlow.tsx` |
| Mạng lưới đối tác | `GET`, `PUT`, `DELETE /v1/network` | `Network.tsx` |
| Tin mời thầu | `GET /v1/leads`, đang trống nên giao diện hiện tin mẫu | `Radar.tsx` |

Khách dùng thử vẫn lưu trong trình duyệt. Khi họ tạo tài khoản, dữ liệu đã nhập được chuyển lên máy chủ.

`GET /v1/tenders/{id}/evaluation` trả kết quả chấm từ máy chủ, dành cho nơi khác gọi. Giao diện tự tính bằng cùng bộ quy tắc nên không dùng lệnh này. Thanh toán chưa có ở cả hai bên.
