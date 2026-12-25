import type { Answer } from "./api/contract";
import { askDates, daysUntil, showDate, todayIso } from "./dates";
import { evaluate } from "./evaluate";
import { describeAction, pinNote, summary } from "./explain";
import type { Data, Tender } from "./model";
import { buildIndex, search } from "./search";

const plain = (text: string): Answer => ({ text, sources: [] });
type Reply = (data: Data, tender: Tender, today: string) => Answer;

const missing: Reply = (data, tender) => {
  const e = evaluate(data, tender);
  const open = e.criteria.filter((c) => e.scores[c.id] !== "met");
  return { text: [summary(e), ...open.map((c) => `${c.name}: ${pinNote(c, e, data, tender)}.`)].join("\n"), sources: open.flatMap((c) => (c.page ? [{ page: c.page, text: c.quote }] : [])).slice(0, 3) };
};
const next: Reply = (data, tender) => {
  const e = evaluate(data, tender);
  if (e.open) return plain("Phương án đã chốt. Việc tiếp theo là soạn hồ sơ rồi soát lỗi trước khi nộp.");
  if (e.allMet) return plain("Đã đủ điều kiện. Việc tiếp theo là chốt phương án.");
  const route = e.routes[0];
  if (!route) return plain("Chưa thấy cách nào đủ với năng lực và đối tác hiện có. Bạn có thể thêm đối tác, hoặc dừng sớm để dành sức cho gói khác.");
  return plain([`Cách ít bước nhất có ${route.actions.length} việc:`, ...route.actions.map((a, i) => `${i + 1}. ${describeAction(a, e, data)}`)].join("\n"));
};
const dates: Reply = (_data, tender, today) => {
  if (!tender.closing) return plain("Gói này chưa có ngày đóng thầu. Nhập ở mục Các mốc ngày.");
  const close = `Đóng thầu ngày ${showDate(tender.closing)}, ${daysUntil(tender.closing, today) < 0 ? "đã qua" : `còn ${daysUntil(tender.closing, today)} ngày`}.`;
  if (!tender.value) return plain(`${close} Nhập thêm giá gói thầu để tính hạn hỏi.`);
  const { recommended, last } = askDates(tender.closing, tender.value);
  return plain(`${close} Nên gửi văn bản hỏi trước ${showDate(recommended)}, hạn cuối là ${showDate(last)}. Chưa trừ ngày lễ.`);
};
const partners: Reply = (data, tender) => {
  const good = evaluate(data, tender).options.filter((o) => o.range);
  return plain(good.length ? good.map((o) => `${o.partner.name}: ${o.pending ? "có thể đủ, còn cần chọn hợp đồng tương tự" : `đủ khi mình làm ${o.range![0]}-${o.range![1]}%`}.`).join("\n") : "Chưa có đối tác nào trong danh sách giúp gói này đủ điều kiện.");
};
const INTENTS: [RegExp, Reply][] = [
  [/(?:còn|đang) (?:thiếu|vướng)|thiếu (?:gì|những gì)|vướng (?:gì|những gì|tiêu chí nào|ở đâu)|dự được (?:không|chưa)|đủ điều kiện (?:không|chưa)/iu, missing],
  [/(?:phải|cần|nên) làm gì|(?:việc|bước) (?:gì |nào )?tiếp|gỡ (?:thế nào|sao|bằng cách)/iu, next],
  [/(?:hạn|ngày|bao giờ|khi nào).*(?:hỏi|đóng thầu|làm rõ)|(?:hỏi|đóng thầu|làm rõ).*(?:bao giờ|khi nào|hạn|ngày nào)/iu, dates],
  [/liên danh (?:với|cùng) (?:ai|đối tác nào|bên nào)|đối tác nào/iu, partners],
];
export const ASSIST_QUESTIONS = ["Gói này còn vướng gì?", "Mình cần làm gì tiếp?", "Hạn hỏi là ngày nào?", "Nên liên danh với ai?"];

/** Câu về phương án tính bằng quy tắc từ kết quả chấm, không cần hồ sơ và không cần AI. null: câu hỏi về nội dung hồ sơ. */
export const planAnswer = (data: Data, tender: Tender, question: string, today = todayIso()): Answer | null =>
  INTENTS.find(([pattern]) => pattern.test(question.normalize("NFC")))?.[1](data, tender, today) ?? null;

/** Chỉ đọc, không sửa dữ liệu. Câu về phương án lấy từ kết quả chấm; còn lại tìm trong hồ sơ, không thấy thì nói không thấy. */
export function answer(data: Data, tender: Tender, pages: string[], question: string, today = todayIso()): Answer {
  const q = question.normalize("NFC");
  const known = planAnswer(data, tender, q, today);
  if (known) return known;
  if (!pages.length) return plain("Gói này chưa có tệp hồ sơ nên chưa trả lời được. Hãy nạp tệp PDF.");
  const found = search(buildIndex(pages), q);
  return found.length ? { text: found.length === 1 ? "Hồ sơ ghi như sau:" : `Có ${found.length} đoạn liên quan trong hồ sơ:`, sources: found.map(({ page, text }) => ({ page, text })) }
    : plain("Không tìm thấy trong hồ sơ. Thử dùng từ khác, hoặc hỏi bên mời thầu.");
}
