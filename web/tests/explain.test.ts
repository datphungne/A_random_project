import { expect, test } from "vitest";
import { evaluate } from "../src/lib/evaluate";
import { coveredByPartner, figures, pinNote, stillShort, summary } from "../src/lib/explain";
import type { Data, Tender } from "../src/lib/model";
import { seed } from "../src/lib/seed";

const data = seed("2026-12-24");
const software = data.tenders[0];
const told = (d: Data, t: Tender) => {
  const e = evaluate(d, t);
  return { text: summary(e), notes: Object.fromEntries(e.criteria.map((c) => [c.id, pinNote(c, e, d, t)])) };
};
const seen: Data = { ...data, company: { ...data.company, verified: [...data.company.verified, "tax_done"] } };

test("đi một mình: nói rõ thiếu bao nhiêu và còn phải kiểm tra gì", () => {
  const { text, notes } = told(data, software);
  expect(notes).toMatchObject({ avg_revenue: "Thiếu 400 triệu", largest_similar_contract: "Thiếu 200 triệu", tax_done: "Chưa xem giấy tờ", net_worth: "Đạt" });
  expect(text).toBe("Thiếu 2 trong 6 điều kiện, 1 điều cần kiểm tra.");
});

test("chia sai phần việc: nêu đúng bên thiếu; chia đúng: báo đủ", () => {
  expect(told(seen, { ...software, partnerId: "b", share: 88 }).notes.largest_similar_contract).toBe("Công ty A thiếu 92 triệu");
  expect(told(seen, { ...software, partnerId: "b", share: 50 }).notes.largest_similar_contract).toBe("Công ty B thiếu 50 triệu");
  expect(told(seen, { ...software, partnerId: "b", share: 66 }).text).toBe("Đủ cả 6 điều kiện năng lực.");
});

test("thiếu rất ít vẫn không báo thiếu 0 triệu", () => {
  const near: Data = { ...seen, company: { ...seen.company, facts: { ...seen.company.facts, avg_revenue: 1_899_900_000 } } };
  expect(told(near, software).notes.avg_revenue).toBe("Thiếu 1 triệu");
});

test("chưa khai, chưa chọn hợp đồng, chưa trả lời được gọi đúng tên", () => {
  const blank: Data = { ...data, company: { ...data.company, facts: {}, verified: [] } };
  expect(told(blank, { ...software, similar: {} }).notes).toMatchObject({ avg_revenue: "Chưa khai", largest_similar_contract: "Chưa chọn hợp đồng" });
  expect(told(data, { ...data.tenders[1], answers: {} }).notes).toEqual({ ct: "Chưa trả lời", cap: "Chưa trả lời" });
});

test("cột ghi rõ đang có và cần bao nhiêu; đối tác chưa đủ thì nói thiếu gì", () => {
  const e = evaluate(data, software);
  const of = (id: string) => figures(e.criteria.find((c) => c.id === id)!, e);
  expect(of("avg_revenue")).toBe("Có 1,5 tỷ, cần 1,9 tỷ");
  expect(of("tax_done")).toBe("");
  const weak: Data = { ...seen, partners: [{ ...seen.partners[0], facts: { ...seen.partners[0].facts, avg_revenue: 1e6 } }] };
  expect(stillShort(weak, software, weak.partners[0].id)).toEqual(["doanh thu bình quân hằng năm"]);
  expect(coveredByPartner(e, [])).toEqual(["doanh thu bình quân hằng năm", "hợp đồng tương tự"]);
});
