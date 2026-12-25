/** Giải thích ngắn bằng lời thường. Khóa là tên trường của tiêu chí. */
export const FIELD_GLOSS: Record<string, string> = {
  no_failed_contract: "Không có hợp đồng nào bị bỏ dở do lỗi của công ty, tính từ mốc hồ sơ nêu.",
  tax_done: "Đã kê khai và nộp thuế của năm tài chính gần nhất, có giấy tờ chứng minh.",
  net_worth: "Tổng tài sản trừ tổng nợ phải trả, lấy từ báo cáo tài chính.",
  avg_revenue: "Cộng doanh thu các năm hồ sơ yêu cầu rồi chia đều, thường là 3 năm.",
  credit: "Tiền và hạn mức vay dùng được ngay để làm gói này.",
  largest_similar_contract: "Hợp đồng đã làm xong, có tính chất và quy mô gần giống gói này.",
  warranty: "Chứng minh có người, có nơi bảo hành và bảo trì sau khi bàn giao.",
};
export const TERMS: [string, string][] = [
  ["CAN BID, CAN’T BID", "Dự được, chưa dự được. Chưa dự được thì app chỉ ra việc cần làm để dự được."],
  ["Bên mời thầu", "Đơn vị tổ chức chọn nhà thầu. Có khi chính là chủ đầu tư, tức bên bỏ tiền."],
  ["Hồ sơ mời thầu", "Bộ tài liệu nêu yêu cầu của gói thầu. Bản trên mạng hay viết tắt là E-HSMT."],
  ["E-TBMT", "Thông báo mời thầu đăng trên hệ thống đấu thầu qua mạng."],
  ["Liên danh", "Hai hay nhiều công ty cùng dự một gói, cộng năng lực và chia phần việc."],
  ["Hợp đồng tương tự", FIELD_GLOSS.largest_similar_contract],
  ["Đề nghị làm rõ", "Văn bản hỏi bên mời thầu về chỗ chưa rõ hoặc chưa hợp lý trong hồ sơ."],
  ["Bảo lãnh dự thầu", "Cam kết của ngân hàng trả một khoản tiền nếu nhà thầu vi phạm khi dự thầu."],
  ["Đóng thầu", "Thời điểm hết hạn nộp hồ sơ dự thầu."],
  ["Tôi đã xem giấy gốc", "Bạn đã tận mắt đối chiếu số liệu với giấy tờ thật. Việc này khác với đính tệp vào kho."],
];
