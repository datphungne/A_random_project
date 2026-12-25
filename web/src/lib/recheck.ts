import { evaluate } from "./evaluate";
import type { Data } from "./model";

/** Kết luận chỉ giữ khi mọi tiêu chí còn Đạt; nếu không thì phải xác nhận lại. */
export function recheck(data: Data, now = new Date().toISOString()): Data {
  return { ...data, tenders: data.tenders.map((t) => (t.confirmedAt && !evaluate(data, t).allMet
    ? { ...t, confirmedAt: null, log: [...t.log, { at: now, text: "Có thay đổi làm một tiêu chí không còn đạt. Cần xác nhận lại." }] } : t)) };
}
