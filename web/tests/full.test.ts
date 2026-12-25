import { afterEach, expect, test, vi } from "vitest";
import { confirmByRule } from "../src/lib/api/check";
import { serverApi } from "../src/lib/api/server";
import { answer } from "../src/lib/assistant";
import { crewIssues } from "../src/lib/crew";
import { evaluate } from "../src/lib/evaluate";
import { describeAction, pinNote } from "../src/lib/explain";
import { autoMatch, parseItems, parseProducts, total, unitDiffers } from "../src/lib/items";
import { parseLeads } from "../src/lib/leadfile";
import { mask, unmask } from "../src/lib/mask";
import type { Data, Tender } from "../src/lib/model";
import { findPartners } from "../src/lib/network";
import { preflight } from "../src/lib/preflight";
import { rank } from "../src/lib/radar";
import { report } from "../src/lib/report";
import { seed } from "../src/lib/seed";
import { dateIn, numberIn } from "../src/lib/table";

const today = "2026-12-24";
const data = seed(today);
const software = data.tenders[0];
const seen: Data = { ...data, company: { ...data.company, verified: [...data.company.verified, "tax_done"] } };
const ids = () => { let n = 0; return () => `x${++n}`; };
const withReview = (t: Tender, id: string, review: "none" | "differ" | "person"): Tender => ({ ...t, versions: t.versions.map((v) => ({ ...v, criteria: v.criteria.map((c) => (c.id === id ? { ...c, review } : c)) })) });
afterEach(() => vi.unstubAllGlobals());

test("tiêu chí chưa được xác nhận thì không bao giờ ghi Đạt, và chặn WE CAN BID", () => {
  const joint = { ...software, partnerId: "b", share: 66, confirmedAt: "x" };
  expect(evaluate(seen, joint).outcome).toBe("can");
  for (const c of software.versions[0].criteria) for (const review of ["none", "differ"] as const) {
    const e = evaluate(seen, withReview(joint, c.id, review));
    expect([c.id, e.scores[c.id], e.open]).toEqual([c.id, "unclear", false]);
  }
  expect(evaluate(seen, withReview(joint, "net_worth", "person")).open).toBe(true);
  const t = withReview(software, "net_worth", "none"), e = evaluate(seen, t);
  expect(pinNote(e.criteria.find((c) => c.id === "net_worth")!, e, seen, t)).toBe("Chưa đối chiếu nguồn");
  expect(describeAction(e.routes[0].actions[0], e, seen)).toBe("Đối chiếu trang gốc: tài sản ròng dương");
});

test("kiểm chéo bằng quy tắc: khớp, sai trang, sai số, chữ từ ảnh", () => {
  const c = { ...software.versions[0].criteria[3], page: 1 };
  const pages = [c.quote, "trang khác"];
  const state = (x: typeof c, ocr: number[] = []) => confirmByRule(pages, [x], ocr)[0].review;
  expect(state(c)).toBe("agree");
  expect(state({ ...c, value: 900_000_000 })).toBe("differ");
  expect(state({ ...c, page: 2 })).toBe("none");
  expect(state(c, [1])).toBe("none");
});

test("trợ lý: trả lời từ kết quả chấm, từ hồ sơ, và nói rõ khi không thấy", () => {
  const pages = ["Mục lục của hồ sơ mời thầu và các phần chính.", "Thời gian thực hiện hợp đồng là 30 ngày kể từ ngày ký kết hợp đồng."];
  const ask = (q: string, t = software) => answer(data, t, pages, q, today);
  expect(ask("Gói này còn vướng gì?").text).toContain("Thiếu 400 triệu");
  expect(ask("Mình cần làm gì tiếp?").text).toContain("Liên danh với Công ty B");
  expect(ask("Hạn hỏi là ngày nào?").text).toContain("Nên gửi văn bản hỏi trước");
  expect(ask("Nên liên danh với ai?").text).toContain("56-77%");
  expect(ask("thời gian thực hiện hợp đồng").sources[0].page).toBe(2);
  expect(ask("xe cứu thương màu trắng")).toEqual({ text: expect.stringContaining("Không tìm thấy"), sources: [] });
  expect(answer(data, software, [], "bảo hành", today).text).toContain("chưa có tệp");
});

test("nhập danh sách gói: đọc cột, để trống ô thiếu, chấm và xếp hạng được", () => {
  const raw = "TT\tTên gói thầu\tBên mời thầu\tLoại\tGiá gói thầu (triệu đồng)\tNgày đóng thầu\tDoanh thu yêu cầu (triệu đồng)\tHợp đồng tương tự (triệu đồng)\n"
    + "1\tMua bản quyền phần mềm kế toán\tSở A\tHàng hóa\t800\t10/01/2027\t1200\t500\n2\tGia hạn bản quyền phần mềm họp\tSở B\tHàng hóa\t\t\t\t\n3\tThi công đường\tSở C\tXây lắp\t5000\t11/01/2027\t7000\t3000\n4\tMua bản quyền phần mềm cũ\tSở D\tHàng hóa\t700\t01/12/2026\t900\t400";
  const leads = parseLeads(raw, ids());
  expect(leads).toHaveLength(4);
  expect(leads[0]).toMatchObject({ name: "Mua bản quyền phần mềm kế toán", kind: "goods", value: 800e6, closing: "2027-01-10", revenue: 1200e6, contract: 500e6 });
  expect(leads[1]).toMatchObject({ value: null, closing: null, revenue: null, contract: null });
  const { picks, skipped } = rank({ ...data, leads }, today);
  expect(picks.map((p) => [p.lead.id, p.fit])).toEqual([["x1", "ready"], ["x2", "read"]]);
  expect(Object.fromEntries(skipped.map((s) => [s.lead.id, s.reason]))).toMatchObject({ x3: "Chưa có hợp đồng cùng loại", x4: "Đã đóng thầu" });
  expect(parseLeads("không có bảng nào ở đây", ids())).toEqual([]);
  expect(rank({ ...data, weekly: 2 }, today).picks).toHaveLength(2);
});

test("đọc ngày và số trong bảng", () => {
  expect(["05/01/2027", "2027-01-05", "46027", "31/02/2027", "chưa rõ"].map(dateIn)).toEqual(["2027-01-05", "2027-01-05", "2026-01-05", null, null]);
  expect(["1.200", "2,5", "1.234,5", "12", "bộ"].map(numberIn)).toEqual([1200, 2.5, 1234.5, 12, null]);
});

test("ghép bảng khối lượng: chỉ tự ghép khi đủ chắc, tính tổng, báo lệch đơn vị", () => {
  const products = parseProducts("Tên hàng\tĐơn vị\tĐơn giá\nGiấy in A4\tram\t65.000\nBút bi xanh\tcái\t4.000\nBút bi đỏ\tcái\t4.000", ids());
  expect(products.map((p) => p.price)).toEqual([65_000, 4_000, 4_000]);
  const items = autoMatch(parseItems("Danh mục hàng hóa\tĐơn vị\tSố lượng\nGiấy in A4 trắng\tthùng\t10\nBút bi\tcái\t100\nMáy khoan\tcái\t1", ids()), products);
  expect(items.map((i) => products.find((p) => p.id === i.productId)?.name)).toEqual(["Giấy in A4", undefined, undefined]);
  expect(unitDiffers(items[0], products[0])).toBe(true);
  expect(total(items)).toBe(650_000);
  const priced = { ...software, price: 700_000, items: [items[0]] };
  expect(preflight(seen, priced, evaluate(seen, priced), today).find((c) => c.id === "items")?.level).toBe("fatal");
});

test("nhân sự: báo trùng gói và chứng chỉ hết hạn, gói đã trượt thì nhả người", () => {
  const people = [{ ...data.company.people[0], expires: "2027-01-01" }];
  const other = { ...data.tenders[1], crew: ["p1"] };
  const d = (t: Tender): Data => ({ ...data, company: { ...data.company, people }, tenders: [{ ...software, crew: ["p1"] }, t] });
  expect(crewIssues(d(other), { ...software, crew: ["p1"] }, today).map((i) => i.text)).toEqual([expect.stringContaining("Vĩnh Định"), expect.stringContaining("hết hạn trước")]);
  expect(crewIssues(d({ ...other, result: "lost" }), { ...software, crew: ["p1"] }, today)).toHaveLength(1);
});

test("mạng lưới: chỉ gợi ý công ty bù đủ, không gồm người đã có trong danh sách", () => {
  const found = findPartners(data, software);
  expect(found.map((m) => m.firm.id)).toContain("n1");
  expect(found.map((m) => m.firm.id)).not.toContain("n4");
  expect(findPartners({ ...data, partners: [...data.partners, found[0].firm] }, software).map((m) => m.firm.id)).not.toContain(found[0].firm.id);
});

test("che dữ liệu cá nhân: che đúng, không đụng số tiền, điền lại y nguyên", () => {
  const raw = "Ông Nguyễn Văn Mẫu, điện thoại 0900 000 000, email a.b@example.com, CCCD 001000000000. Bà Trần Thị Mẫu. Giá 1.900.000.000 đồng. Ông Nguyễn Văn Mẫu ký.";
  const hidden = mask(raw);
  for (const secret of ["Nguyễn", "0900", "example", "001000000000", "Trần"]) expect(hidden.text).not.toContain(secret);
  expect(hidden.text).toContain("1.900.000.000 đồng");
  expect(hidden.text.match(/\[NGƯỜI_1\]/g)).toHaveLength(2);
  expect(unmask(hidden)).toBe(raw);
});

test("báo cáo đếm đúng từ dữ liệu", () => {
  const won: Tender = { ...software, partnerId: "b", share: 66, confirmedAt: "x", submittedAt: "x", result: "won", price: 1.2e9 };
  expect(report({ ...seen, tenders: [won, data.tenders[1]] })).toMatchObject({ total: 2, ready: 1, unlocked: 1, submitted: 1, won: 1, lost: 0, wonValue: 1.2e9, stuck: 0 });
});

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const criterion = { ...software.versions[0].criteria[0] };
const result = { name: "Gói A", kind: "goods", pages: ["a"], criteria: [criterion], leftovers: [], scannedPages: [] };
test("nối máy chủ: theo dõi tiến trình, thiếu kết quả kiểm chéo thì coi là chưa xác nhận", async () => {
  const job = { id: "j/1", stage: "read", done: 1, total: 2 };
  const fetch = vi.fn().mockResolvedValueOnce(reply({ ...job, state: "running" })).mockResolvedValueOnce(reply({ ...job, state: "done", stage: "match", result }));
  vi.stubGlobal("fetch", fetch);
  const steps: string[] = [];
  const found = await serverApi("https://api.example/", { pollMs: 1 }).analyze(new Blob(["x"]), (p) => steps.push(p.stage));
  expect(steps).toEqual(["read"]);
  expect(found.criteria[0].review).toBe("none");
  expect(fetch.mock.calls.map((c) => c[0])).toEqual(["https://api.example/v1/analyses", "https://api.example/v1/analyses/j%2F1"]);
});
test("nối máy chủ: lỗi mạng, hết quyền, sai khuôn, đọc hỏng đều ra câu đọc được", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const api = serverApi("https://api.example", { pollMs: 1 });
  const fails = async (response: Response | Error, message: string) => {
    vi.stubGlobal("fetch", response instanceof Error ? vi.fn().mockRejectedValue(response) : vi.fn().mockResolvedValue(response));
    await expect(api.ask(data, software, "x")).rejects.toThrow(message);
  };
  await fails(new TypeError("mất mạng"), "Không kết nối được");
  await fails(reply({}, 402), "Hết lượt");
  await fails(reply({}, 500), "Máy chủ gặp lỗi (500)");
  await fails(reply({ sai: 1 }), "sai khuôn");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ id: "j", state: "failed", stage: "read", done: 0, total: 0, error: "Tệp hỏng" })));
  await expect(api.analyze(new Blob(["x"]), () => undefined)).rejects.toThrow("Tệp hỏng");
  quiet.mockRestore();
});
test("nối máy chủ: chưa có phiên thì mở phiên khách rồi gọi lại đúng một lần", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply({}, 401)).mockResolvedValueOnce(reply({ id: "g" }, 201)).mockResolvedValueOnce(reply({ text: "Có", sources: [] }));
  vi.stubGlobal("fetch", fetch);
  await expect(serverApi("https://api.example").ask(data, { ...software, analysisId: "j" }, "bảo hành")).resolves.toEqual({ text: "Có", sources: [] });
  expect(fetch.mock.calls.map((c) => c[0].replace("https://api.example/v1", ""))).toEqual(["/analyses/j/questions", "/sessions/guest", "/analyses/j/questions"]);
});
test("nối máy chủ: câu về phương án và gói chưa gửi lên thì trả lời ngay trên máy", async () => {
  const fetch = vi.fn(), here = vi.fn().mockResolvedValue({ text: "tại chỗ", sources: [] });
  vi.stubGlobal("fetch", fetch);
  const api = serverApi("https://api.example", { pollMs: 1, askHere: here });
  expect((await api.ask(data, { ...software, analysisId: "j" }, "Gói này còn vướng gì?")).text).toContain("Thiếu 400 triệu");
  expect((await api.ask(data, software, "bảo hành")).text).toBe("tại chỗ");
  expect(fetch).not.toHaveBeenCalled();
});
test("nối máy chủ: bấm dừng thì dừng khi đang chờ", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => reply({ id: "j", state: "running", stage: "read", done: 0, total: 9 })));
  const control = new AbortController();
  const work = serverApi("https://api.example", { pollMs: 50 }).analyze(new Blob(["x"]), () => setTimeout(() => control.abort(), 5), control.signal);
  await expect(work).rejects.toMatchObject({ name: "AbortError" });
});
