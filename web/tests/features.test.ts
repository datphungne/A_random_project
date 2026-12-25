import { expect, test } from "vitest";
import scanWords from "./scan-words.json";
import { readColumns } from "../src/lib/columns";
import type { Word } from "../src/lib/columns";
import { extract } from "../src/lib/extract";
import { SAMPLE_MEETING, digest } from "../src/lib/meeting";
import { bidDocs } from "../src/lib/biddocs";
import { evaluate } from "../src/lib/evaluate";
import { acceptReply, inviteHash, readInvite, replyHash } from "../src/lib/invite";
import type { InviteRequest } from "../src/lib/invite";
import { DataSchema } from "../src/lib/model";
import type { Data, Tender } from "../src/lib/model";
import { notices, toCalendar } from "../src/lib/notices";
import { moneyIn } from "../src/lib/ocr";
import { PRECEDENTS, similarCases, suggestReason } from "../src/lib/precedents";
import { blankGuarantee, blockerText, canSubmit, preflight } from "../src/lib/preflight";
import { rank } from "../src/lib/radar";
import { buildIndex, search } from "../src/lib/search";
import { emptyData, seed } from "../src/lib/seed";
import { numberToWords, wordsToNumber } from "../src/lib/words";

const today = "2026-12-24";
const data = seed(today);
const seen: Data = { ...data, company: { ...data.company, verified: [...data.company.verified, "tax_done"] } };
const ready: Tender = { ...data.tenders[0], partnerId: "b", share: 66, confirmedAt: "x", buyer: "Trung tâm Mẫu", price: 1.25e9, signed: ["bid", "jv"],
  guarantee: { ...blankGuarantee(), amount: 20_000_000, words: "Hai mươi triệu đồng", beneficiary: "TRUNG TÂM MẪU", bidder: "Công ty A", validUntil: "2027-05-01", needAmount: 20_000_000, needUntil: "2027-04-30" } };
const check = (t: Tender, d = seen) => preflight(d, t, evaluate(d, t), today);
const level = (t: Tender, id: string) => check(t).find((c) => c.id === id)?.level;

test("số bằng chữ: vụ Quảng Trị và đọc ngược lại", () => {
  expect(wordsToNumber("Hai tỷ, năm triệu đồng")).toBe(2_005_000_000);
  expect(wordsToNumber("Hai tỷ năm trăm triệu đồng chẵn")).toBe(2_500_000_000);
  expect(wordsToNumber("Hai tỷ rưỡi")).toBeNull();
  expect(wordsToNumber("")).toBeNull();
  expect(numberToWords(1_250_000_000)).toBe("Một tỷ hai trăm năm mươi triệu đồng");
  for (const n of [5, 10, 11, 15, 21, 101, 115, 1_005, 10_000, 105_000, 1_000_001, 20_000_000, 2_005_000_000, 999_999_999_999, 1_200_000_000_000, 103_300_000_000]) expect([n, wordsToNumber(numberToWords(n))]).toEqual([n, n]);
});

test("soát hồ sơ: đủ thì nộp được, mỗi lỗi chí mạng đều chặn", () => {
  expect(canSubmit(check(ready))).toBe(true);
  const g = ready.guarantee!;
  const bad: [string, Tender][] = [
    ["g-words", { ...ready, guarantee: { ...g, words: "Hai triệu đồng" } }], ["g-need", { ...ready, guarantee: { ...g, needAmount: 21e6 } }],
    ["g-until", { ...ready, guarantee: { ...g, validUntil: "2027-04-29" } }], ["g-buyer", { ...ready, buyer: "Trung tâm Khác" }], ["g-bidder", { ...ready, guarantee: { ...g, bidder: "Công ty X" } }],
    ["g-amount", { ...ready, guarantee: null }], ["price", { ...ready, price: 1.4e9 }], ["met", { ...ready, confirmedAt: null }], ["jv", { ...ready, signed: ["bid"] }], ["letter", { ...ready, signed: ["jv"] }],
  ];
  for (const [id, t] of bad) { expect([id, level(t, id)]).toEqual([id, "fatal"]); expect(canSubmit(check(t))).toBe(false); }
  expect(level(ready, "docs-a")).toBe("fix");
});

test("săn gói: tối đa 5, gói gấp hoặc quá sức bị bỏ kèm lý do, bộ lọc có tác dụng", () => {
  const { picks, skipped } = rank(data, today);
  expect(picks.length).toBeGreaterThan(0);
  expect(picks.length).toBeLessThanOrEqual(5);
  const why = Object.fromEntries(skipped.map((s) => [s.lead.id, s.reason]));
  expect(why.l7).toBe("Chỉ còn 3 ngày");
  expect(why.l8).toBe("Chưa có hợp đồng cùng loại");
  expect(why.l6).toContain("Thiếu");
  expect(picks.map((p) => p.lead.id)).toContain("l1");
  expect(rank({ ...data, watch: { words: "", maxValue: 900e6 } }, today).picks.every((p) => (p.lead.value ?? 0) <= 900e6)).toBe(true);
  expect(rank({ ...data, watch: { words: "nhà cấp III", maxValue: null } }, today).picks.every((p) => p.lead.kind === "works")).toBe(true);
  expect(rank(emptyData(), today).picks).toEqual([]);
});

test("mời đối tác: đi một vòng qua link, số liệu vào ở trạng thái chưa thấy bản gốc", () => {
  const ask = readInvite(`#${inviteHash(data, data.tenders[0])}`) as InviteRequest;
  expect(ask.kind).toBe("ask");
  expect(JSON.stringify(ask)).not.toContain("1500000000"); // không lộ số liệu của mình
  const reply = readInvite(replyHash(ask, { ...data.partners[0], name: "Công ty Tín Mẫu" }));
  if (reply?.kind !== "reply") throw new Error("sai loại");
  const next = acceptReply(data, reply, "moi");
  expect(next.partners.at(-1)).toMatchObject({ id: "moi", name: "Công ty Tín Mẫu", verified: [], contracts: [{ id: "moi-0", verified: false }] });
  expect(next.tenders[0].partnerId).toBe("moi");
  expect(evaluate(next, next.tenders[0]).allMet).toBe(false);
  expect(readInvite("#hong")).toBeNull();
  expect(readInvite(`#${btoa(JSON.stringify({ v: 1, kind: "reply" }))}`)).toBeNull();
});

test("nhắc việc theo vai trò và trạng thái văn bản, xuất được lịch", () => {
  const withAsk = (status: "pending" | "approved" | "rejected", role: Data["role"] = "staff"): Data => ({ ...data, role, tenders: [data.tenders[0], { ...data.tenders[1], value: 5e9, asks: { ct: { status, at: today } } }] });
  const titles = (d: Data) => notices(d, today).map((n) => n.title);
  expect(titles(withAsk("pending", "director"))).toContain("Duyệt văn bản hỏi về công trình tương tự");
  expect(titles(withAsk("pending"))).toContain("Chờ giám đốc duyệt văn bản hỏi về công trình tương tự");
  expect(titles(withAsk("approved"))).toContain("Gửi văn bản hỏi về công trình tương tự");
  expect(evaluate(data, { ...data.tenders[1], asks: { ct: { status: "rejected", at: today } } }).routes).toEqual([]);
  const ics = toCalendar(notices(data, today), "2026-12-24T01:02:03.000Z");
  expect(ics).toContain("DTSTART;VALUE=DATE:20270113");
  expect(ics).toContain("SUMMARY:Đóng thầu: Gia hạn");
});

test("hỏi trên hồ sơ: trả đúng trang, không có thì trả rỗng", () => {
  const index = buildIndex(["Mục lục của hồ sơ và các phần chính trong tài liệu này.", "Bảo đảm dự thầu có giá trị 20.000.000 VND và hiệu lực 120 ngày kể từ ngày đóng thầu.", "Thời gian thực hiện hợp đồng là 30 ngày kể từ ngày ký kết hợp đồng giữa hai bên."]);
  expect(search(index, "Bảo đảm dự thầu bao nhiêu?")[0].page).toBe(2);
  expect(search(index, "thời gian thực hiện hợp đồng")[0].page).toBe(3);
  expect(search(index, "xe cứu thương màu trắng")).toEqual([]);
  expect(search(index, "là gì")).toEqual([]);
});

test("gợi ý căn cứ và vụ tương tự lấy từ 26 tiêu chí thật", () => {
  expect(PRECEDENTS).toHaveLength(26);
  const quote = data.tenders[1].versions[0].criteria[0].quote;
  expect(suggestReason(quote)).toContain("công năng");
  expect(similarCases(quote)[0].tender).toBe("Vĩnh Định");
  expect(data.tenders[0].versions[0].criteria.map((c) => suggestReason(c.quote))).toEqual([null, null, null, null, null, null]);
});

test("soạn hồ sơ: chỗ thiếu được liệt kê, không tự điền", () => {
  const e = evaluate(seen, ready);
  const docs = bidDocs(seen, ready, e);
  expect(docs.map((d) => d.id)).toEqual(["bid", "profile", "contracts", "jv", "comply"]);
  expect(docs[0].missing).toContain("Mã số thuế Công ty A");
  expect(JSON.stringify(docs[0].blocks)).toContain("Một tỷ hai trăm năm mươi triệu đồng");
  expect(JSON.stringify(docs[3].blocks)).toContain("825.000.000 đồng");
});

test("dữ liệu lưu từ bản cũ vẫn mở được; đọc số tiền từ chữ nhận dạng", () => {
  const { role: _r, plan: _p, credits: _c, used: _u, watch: _w, hiddenLeads: _h, ...old } = data;
  const strip = old.tenders.map(({ asks: _a, buyer: _b, meeting: _m, price: _pr, guarantee: _g, signed: _s, submittedAt: _sa, result: _re, ...t }) => t);
  expect(DataSchema.parse({ ...old, tenders: strip })).toEqual(data);
  expect(moneyIn("Doanh thu: 1.500.000.000 đồng, lãi 45,000,000; điện thoại 0912.345.678, năm 2024")).toEqual([1_500_000_000, 45_000_000]);
});

test("trang scan: tách cột rồi trích đúng tiêu chí dù chữ nhận dạng lệch dấu", () => {
  const pages = (scanWords as Word[][][]).map(readColumns);
  const found = extract(pages, true).criteria;
  const by = Object.fromEntries(found.map((c) => [c.field, c]));
  expect(Object.keys(by).sort()).toEqual(["avg_revenue", "largest_similar_contract", "net_worth", "no_failed_contract", "tax_done", "warranty"]);
  expect([by.avg_revenue.value, by.avg_revenue.page, by.avg_revenue.jv]).toEqual([1_900_000_000, 1, "total"]);
  expect([by.largest_similar_contract.value, by.largest_similar_contract.page, by.largest_similar_contract.sinceYear]).toEqual([900_000_000, 2, 2022]);
  expect([by.no_failed_contract.jv, by.tax_done.jv, by.net_worth.jv, by.largest_similar_contract.jv]).toEqual(["each", "each", "each", "each_share"]);
  expect(by.largest_similar_contract.nature).toContain("bản quyền phần mềm");
});

test("biên bản họp: giữ điều cần nhớ, bỏ câu hỏi", () => {
  expect(digest(SAMPLE_MEETING).map((p) => p.kind)).toEqual(["Được phép", "Phải làm", "Mốc thời gian"]);
});

test("ô chưa điền không bị gọi là lỗi, chỗ sai thật thì có", () => {
  const empty = check({ ...data.tenders[0] });
  expect(blockerText(empty)).toBe("Còn 4 mục phải xong");
  expect(canSubmit(empty)).toBe(false);
  expect(blockerText(check({ ...ready, guarantee: { ...ready.guarantee!, words: "Hai triệu đồng" } }))).toBe("1 lỗi có thể bị loại");
  expect(blockerText(check(ready))).toBe("Không còn lỗi khiến bị loại");
});
