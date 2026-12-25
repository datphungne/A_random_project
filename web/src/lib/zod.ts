import { z } from "zod";

// Không sinh mã lúc chạy: chính sách bảo mật của trang chặn việc đó, và thử rồi bị chặn thì trình duyệt báo lỗi
z.config({ jitless: true });
export { z };
