import { describe, expect, it } from "vitest";
import { EXAMPLE, amounts, applyFound, intake, isEmpty, itemsOf } from "../src/lib/intake";
import { blankCompany } from "../src/lib/model";

describe("số tiền", () => {
  it.each([["1,5 tỷ", 1, 1.5e9], ["980 triệu", 1, 9.8e8], ["1.500.000.000 đồng", 1, 1.5e9], ["1.500", 1e6, 1.5e9], ["1.500.000.000", 1e6, 1.5e9], ["1,234 tỷ", 1, 1.234e9], ["1.234 tỷ", 1, 1.234e12], ["0,8 tỷ", 1, 8e8], ["1.234,5 triệu", 1, 1.2345e9]])("%s", (text, hint, value) => expect(amounts(text, hint)).toEqual([value]));
  it("bỏ qua năm, ngày, mã số và số hợp đồng", () => expect(amounts("Số 12/2024/HĐ ngày 01/02/2024, MST 0101234567, năm 2025, 3 năm")).toEqual([]));
});

describe("một công ty", () => {
  it("đọc bản mẫu", () => {
    const { one, many } = intake(EXAMPLE);
    expect(many).toEqual([]);
    expect(one).toMatchObject({ name: "Công ty TNHH Giải pháp Mẫu", taxCode: "0100000000", address: "Số 1 phố Mẫu, Hà Nội", representative: "Nguyễn Văn Mẫu", years: [2023, 2024, 2025], facts: { avg_revenue: 1.9e9, net_worth: 9e8 } });
    expect(one.contracts).toEqual([{ name: "Gia hạn bản quyền phần mềm văn phòng", nature: "bản quyền phần mềm", value: 9.5e8, year: 2025 }, { name: "Nâng cấp phòng máy trường học", nature: "thiết bị tin học", value: 6.2e8, year: 2024 }]);
  });
  it("bảng tài chính theo năm: bình quân ba năm gần nhất, vốn chủ lấy năm mới nhất", () => {
    const { one } = intake("Đơn vị tính: triệu đồng\nChỉ tiêu\t2022\t2023\t2024\t2025\nDoanh thu\t500\t1.000\t2.000\t3.000\nVốn chủ sở hữu\t100\t200\t300\t400");
    expect(one.facts).toEqual({ avg_revenue: 2e9, net_worth: 4e8 });
    expect(one.years).toEqual([2023, 2024, 2025]);
  });
  it("chỉ có hai năm thì không tự tính bình quân ba năm", () => expect(intake("Doanh thu năm 2024: 1 tỷ\nDoanh thu năm 2025: 2 tỷ").one.facts).toEqual({}));
  it("nhãn có số và đơn vị không bị đọc nhầm", () => expect(intake("Doanh thu bình quân 3 năm (triệu đồng)\t1500").one.facts).toEqual({ avg_revenue: 1.5e9 }));
  it("hợp đồng viết thành dòng", () => expect(intake("1. Cung cấp phần mềm kế toán cho trường học, 850 triệu, năm 2024\n- Sửa chữa trụ sở xã (1.200.000.000 đồng, 2023)").one.contracts).toEqual([{ name: "Cung cấp phần mềm kế toán cho trường học", nature: "", value: 8.5e8, year: 2024 }, { name: expect.stringContaining("Sửa chữa trụ sở xã"), nature: "", value: 1.2e9, year: 2023 }]));
  it("ngày kiểu Excel", () => expect(intake("Tên gói thầu\tGiá trị\tNgày hoàn thành\nLắp camera\t700000000\t45657").one.contracts[0].year).toBe(2024));
  it("văn bản không liên quan", () => expect(isEmpty(intake("Hôm nay trời đẹp\nđi chơi thôi").one)).toBe(true));
});

it("bảng nhiều công ty", () => {
  const { many } = intake("Tên công ty\tMã số thuế\tDoanh thu bình quân (triệu đồng)\tVốn chủ sở hữu (triệu đồng)\nCông ty X\t101234567\t2.500\t800\nCông ty Y\t0312345678\t900\t");
  expect(many.map((c) => [c.name, c.taxCode, c.facts])).toEqual([["Công ty X", "0101234567", { avg_revenue: 2.5e9, net_worth: 8e8 }], ["Công ty Y", "0312345678", { avg_revenue: 9e8 }]]);
});

it("điền vào kho: chỉ mục đã chọn, luôn phải đối chiếu lại, không thêm trùng", () => {
  const { one } = intake(EXAMPLE);
  const old = { ...blankCompany("a", "Công ty A"), facts: { avg_revenue: 1e9, tax_done: true }, verified: ["avg_revenue", "tax_done"] };
  const next = applyFound(old, one, ["avg_revenue", "k0"], () => "moi");
  expect(next).toMatchObject({ name: "Công ty A", facts: { avg_revenue: 1.9e9, tax_done: true }, verified: ["tax_done"], contracts: [{ id: "moi", verified: false }] });
  expect(old.contracts).toEqual([]);
  expect(itemsOf(one, next).map((i) => i.id)).toEqual(["name", "taxCode", "address", "representative", "net_worth", "k1"]);
});

it("đơn vị nằm ở dòng tiêu đề bảng, ô 2024 là số tiền", () => {
  const { one } = intake("Chỉ tiêu (triệu đồng)\t2023\t2024\t2025\nDoanh thu thuần\t1500\t2024\t2700\nLợi nhuận\t50\t60\t70\nVốn chủ sở hữu\t600\t700\t850");
  expect(one.facts).toEqual({ avg_revenue: Math.round((1500e6 + 2024e6 + 2700e6) / 3), net_worth: 8.5e8 });
});
it("nhiều số mà không biết năm nào thì không đoán", () => expect(intake("Vốn chủ sở hữu\t600 triệu\t700 triệu").one.facts).toEqual({}));
