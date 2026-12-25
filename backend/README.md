# Máy chủ We Can Bid

FastAPI. Chạy được ngay, chưa cần khóa AI nào. Các phần AI cắm vào sau.

## Chạy

```
cd backend
pip install -r requirements-dev.txt
python -m pytest
python -m uvicorn --factory app.main:create_app --port 8000
```

Xem lệnh tại http://localhost:8000/docs. Để giao diện dùng máy chủ này, trong PowerShell:

```
cd web
$env:NEXT_PUBLIC_API_URL="http://localhost:8000"
npm run build
npm start -- -p 3210
```

Mở web bằng `localhost`, không dùng `127.0.0.1`, vì cookie phải cùng tên miền.

## Các khớp nối

Mỗi khớp là một hàm trong `app/providers.py`. Viết hàm mới, thêm một dòng vào bảng `PROVIDERS`, đặt biến môi trường là xong, không phải sửa chỗ khác. Đặt tên chưa có thì máy chủ dừng ngay lúc khởi động.

| Biến | Đang chạy | Sẽ nối |
|---|---|---|
| `READER` | lớp chữ của PDF, trang scan ra trống | VNPT SmartReader |
| `EXTRACTOR` | quy tắc, giống hệt giao diện | AI Gateway |
| `CHECKER` | quy tắc | VNPT SmartBot |
| `ASSISTANT` | tìm kiếm BM25, trích nguyên văn | SmartBot, Qdrant và BGE-M3 |
| `LEADS` | trống | nguồn tin mời thầu |
| `RUNNER` | một luồng trong tiến trình | Airflow, gọi ba bước trong `Pipeline.steps` |
| `DATABASE_URL` | SQLite | PostgreSQL, cần `pip install psycopg[binary]` |
| `app/files.py` | ổ đĩa | SeaweedFS |

Hai điều máy chủ luôn giữ dù bộ nối trả gì: kết quả sai khuôn thì báo lỗi, và bộ kiểm chéo chỉ thêm được nhận xét chứ không sửa được tiêu chí.

## Cấu hình

Chép `.env.example` thành `.env` rồi điền, máy chủ tự đọc. Biến đặt sẵn trong môi trường được ưu tiên hơn. Ngoài các biến ở trên còn có `WEB_ORIGINS` (địa chỉ đầu tiên được dùng trong thư), `DATA_DIR`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `ALLOW_GUESTS`, `MAX_UPLOAD_MB`, `MAX_PAGES`. Mặc định dùng cho máy cá nhân. Đưa lên mạng thì đặt `COOKIE_SECURE=1` và đúng `WEB_ORIGINS`.

## Email

`MAILER=smtp` là bật thư mời, thư đặt lại mật khẩu, mã duyệt của giám đốc và thư nhắc việc gấp lúc 7 giờ sáng. Thư nằm trong bảng `outbox`, gửi hỏng thì thử lại tối đa 6 lần. Khi `MAILER=none`: link mời hiện cho chủ tài khoản tự gửi, mã duyệt hiện ngay trên màn hình (chỉ khi `COOKIE_SECURE=0`), quên mật khẩu báo chưa dùng được.

## Bộ quy tắc dùng chung

Máy chủ cần Node 22 trở lên. `rules/rules.mjs` được đóng gói từ `web/src/lib`, nên máy chủ và màn hình chấm bằng cùng một bộ quy tắc. Sửa `web/src/lib` xong thì chạy `npm run build:rules` trong `web`, quên thì kiểm thử của web sẽ báo.

Mỗi lần lưu, máy chủ kiểm khuôn toàn bộ dữ liệu, chấm lại kết luận, chặn nhân viên tự duyệt văn bản và ghi nhật ký.

## Sửa bảng dữ liệu

Sửa `app/db.py`, chạy `python -m app.migration "mô tả"`, đọc lại tệp mới trong `migrations/versions`. Máy chủ tự áp dụng lúc khởi động.

## Chưa có

- Chưa chạy thử với PostgreSQL, chưa có RLS. Chưa gửi thử qua một máy chủ thư thật.
- Email đăng ký chưa được xác minh. Thanh toán chưa có, nên gói dùng và số lượt chưa bị máy chủ chặn.
- Chủ tài khoản và giám đốc có thể lưu trạng thái đã duyệt mà không qua mã. Mã chỉ là bước xác nhận thêm trên màn hình.
- Che dữ liệu cá nhân trước khi gọi mô hình ngoài: đã có `rules.run("mask", text=...)`, bộ nối nào gọi ra ngoài phải dùng.
- Bộ đếm tần suất và việc nền nằm trong một tiến trình, chưa chạy được nhiều máy.
