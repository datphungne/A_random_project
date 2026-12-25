import { expect, test } from "vitest";
import { evaluate, looksSimilar } from "../src/lib/evaluate";
import { DataSchema } from "../src/lib/model";
import type { Data, Tender } from "../src/lib/model";
import { matchItems } from "../src/lib/pdf";
import { emptyData, seed } from "../src/lib/seed";

const data = seed("2026-12-23");
const software = data.tenders[0];
const verified: Data = { ...data, company: { ...data.company, verified: [...data.company.verified, "tax_done"] } };
const joint = (share: number): Tender => ({ ...software, partnerId: "b", share });

test("dữ liệu mẫu và dữ liệu trống hợp lệ", () => {
  expect(() => DataSchema.parse(data)).not.toThrow();
  expect(() => DataSchema.parse(emptyData())).not.toThrow();
});

test("gói mẫu: vướng 2, chưa rõ 1; B gỡ được ở 56-77%, D thì không", () => {
  const e = evaluate(data, software);
  expect(Object.values(e.scores).filter((s) => s === "blocked")).toHaveLength(2);
  expect(e.scores.tax_done).toBe("unclear");
  expect(e.options.map((o) => o.range)).toEqual([[56, 77], null]);
  expect(e.routes[0].actions.map((a) => `${a.kind}:${a.target}`)).toEqual(["verify:tax_done", "joint_venture:b"]);
  expect(e.outcome).toBe("blocked");
  expect(e.wanted?.revenue).toBe(400_000_000);
  expect(Math.round(e.wanted!.contract)).toBe(207_000_000);
});

test("chỉ WE CAN BID khi mọi tiêu chí đạt và có người xác nhận", () => {
  expect(evaluate(verified, joint(66)).outcome).toBe("confirm");
  expect(evaluate(verified, { ...joint(66), confirmedAt: "x" }).outcome).toBe("can");
  expect(evaluate(verified, { ...joint(78), confirmedAt: "x" }).open).toBe(false);
  expect(evaluate(data, { ...joint(66), confirmedAt: "x" }).open).toBe(false);
});

test("hợp đồng chưa được xác nhận là tương tự thì Chưa rõ, quá mốc năm thì không tính", () => {
  expect(evaluate(verified, { ...software, similar: {} }).scores.largest_similar_contract).toBe("unclear");
  const old = { ...verified, company: { ...verified.company, contracts: verified.company.contracts.map((k) => ({ ...k, value: 5e9, year: 2020 })) } };
  expect(evaluate(old, software).scores.largest_similar_contract).toBe("blocked");
});

test("gói không có tiêu chí thì không bao giờ là WE CAN BID", () => {
  const none = { ...software, confirmedAt: "x", versions: [{ ...software.versions[0], criteria: [] }] };
  expect(evaluate(verified, none).open).toBe(false);
});

test("đối tác có hợp đồng chưa xác nhận thì khoảng tỷ lệ được đánh dấu là chưa chắc", () => {
  expect(evaluate(verified, software).options[0].pending).toBe(false);
  expect(evaluate(verified, { ...software, similar: { a1: true, a2: false } }).options[0].pending).toBe(true);
});

test("Vĩnh Định: có căn cứ thì đường gỡ là đề nghị làm rõ", () => {
  expect(evaluate(data, data.tenders[1]).routes[0].actions).toEqual([{ kind: "clarify", target: "ct" }]);
  expect(evaluate(data, { ...data.tenders[1], askReasons: {} }).routes).toEqual([]);
});

test("gợi ý hợp đồng tương tự và tìm chữ để tô sáng", () => {
  expect(looksSimilar("bản quyền phần mềm", "cung cấp phần mềm hoặc bản quyền phần mềm")).toBe(true);
  expect(looksSimilar("nhà cấp III", "cung cấp phần mềm")).toBe(false);
  expect([...matchItems(["Mở đầu", "tối thiểu là", " 1.900 (7)", "VND.", "khác"], "tối thiểu là 1.900 VND")]).toEqual([1, 2, 3]);
  expect(matchItems(["abc"], "không có").size).toBe(0);
});

test("đã khai đạt mà chưa xem giấy thì cột chạm vạch, không trông thiếu hơn cột thiếu thật", () => {
  const e = evaluate(data, software);
  const unclear = e.criteria.find((c) => e.scores[c.id] === "unclear")!;
  const short = e.criteria.filter((c) => e.scores[c.id] === "blocked").flatMap((c) => e.bars[c.id].map((b) => b.level));
  expect(e.bars[unclear.id][0].level).toBe(1);
  expect(Math.max(...short)).toBeLessThan(1);
});
