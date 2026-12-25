import type { Data } from "./model";

export const PLANS = {
  free: { name: "Miễn phí", limit: 1, price: "0đ", yearly: false },
  pro: { name: "Pro", limit: 60, price: "7,5 triệu đồng mỗi năm", yearly: true },
  business: { name: "Business", limit: 120, price: "35 triệu đồng mỗi năm", yearly: true },
} as const;
/** Số hồ sơ còn phân tích được. Nạp bản sửa đổi của gói cũ không tính lượt. */
export const quotaLeft = (d: Data) => Math.max(0, PLANS[d.plan].limit + d.credits - d.used);
