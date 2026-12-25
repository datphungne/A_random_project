export interface Point { kind: "Thay đổi" | "Được phép" | "Phải làm" | "Mốc thời gian"; text: string }
const RULES: [Point["kind"], RegExp][] = [
  ["Được phép", /không yêu cầu|không cần|chấp nhận|được phép|có thể (?:nộp|dùng|thay)/i],
  ["Thay đổi", /sửa đổi|điều chỉnh|gia hạn (?:thời|đóng|nộp)|thay bằng|sẽ sửa|bỏ yêu cầu/i],
  ["Mốc thời gian", /\d{1,2}\/\d{1,2}|(?:trước|hạn|chậm nhất).{0,20}(?:ngày|giờ)|\d+ ngày/i],
  ["Phải làm", /phải|bắt buộc|yêu cầu nộp/i],
];
/** Lọc các câu cần nhớ trong biên bản, giữ nguyên lời, không viết lại. */
export const digest = (text: string): Point[] => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 12 && !s.endsWith("?"))
  .flatMap((s) => { const hit = RULES.find(([, r]) => r.test(s)); return hit ? [{ kind: hit[0], text: s }] : []; });
export const SAMPLE_MEETING = `Chủ trì: Xin chào các nhà thầu.
Nhà thầu 1: Hợp đồng gia hạn bản quyền có được tính là tương tự không?
Bên mời thầu: Có, chúng tôi chấp nhận hợp đồng gia hạn bản quyền phần mềm.
Nhà thầu 2: Bản quyền giao một lần hay nhiều lần?
Bên mời thầu: Nhà thầu phải giao toàn bộ bản quyền trong một lần.
Bên mời thầu: Câu hỏi bằng văn bản xin gửi chậm nhất ngày 08/01.`;
