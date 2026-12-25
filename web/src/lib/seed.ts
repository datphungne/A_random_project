import { blankCompany } from "./model";
import type { CompanyProfile, Data, Tender } from "./model";
import type { Criterion } from "./extract";

const M = 1_000_000;
const AT = "2026-12-23T08:00:00.000Z";
export const SAMPLE_FILE = "sample";
export const TRIAL_TENDER = "phan-mem";
export const SAMPLE_URL = "/ho-so-mau.pdf";

const A: CompanyProfile = {
  ...blankCompany("a", "Công ty A"), verified: ["no_failed_contract", "net_worth", "avg_revenue", "warranty"],
  facts: { no_failed_contract: true, tax_done: true, warranty: true, net_worth: 500 * M, avg_revenue: 1500 * M },
  contracts: [
    { id: "a1", name: "Cung cấp bản quyền phần mềm văn phòng", nature: "bản quyền phần mềm", value: 700 * M, year: 2024, verified: true },
    { id: "a2", name: "Cải tạo nhà làm việc hai tầng", nature: "nhà cấp III", value: 2400 * M, year: 2023, verified: true },
  ],
  people: [
    { id: "p1", name: "Nhân sự mẫu 1", job: "Quản lý dự án", certificate: "Chứng chỉ quản lý dự án", expires: null, years: 8 },
    { id: "p2", name: "Nhân sự mẫu 2", job: "Kỹ thuật triển khai", certificate: "Chứng chỉ quản trị hệ thống", expires: null, years: 5 },
  ],
  products: [
    { id: "s1", name: "Bản quyền bộ phần mềm văn phòng", spec: "Bản dùng 12 tháng", unit: "bộ", price: 2.4 * M },
    { id: "s2", name: "Bản quyền phần mềm diệt virus máy trạm", spec: "Bản dùng 12 tháng", unit: "máy", price: 0.35 * M },
  ],
};
const partner = (id: string, name: string, revenue: number, contract: number, nature = "phần mềm"): CompanyProfile => ({
  ...blankCompany(id, name), verified: ["no_failed_contract", "tax_done", "net_worth", "avg_revenue", "warranty"],
  facts: { no_failed_contract: true, tax_done: true, warranty: true, net_worth: 200 * M, avg_revenue: revenue * M },
  contracts: [{ id: `${id}1`, name: `Cung cấp ${nature}`, nature, value: contract * M, year: 2024, verified: true }],
});

const row = (c: Omit<Criterion, "id">): Criterion => ({ ...c, id: c.field });
const SOFTWARE: Criterion[] = [
  row({ field: "no_failed_contract", name: "Không bỏ dở hợp đồng", op: "true", value: true, jv: "each", page: 50, quote: "nhà thầu không có hợp đồng cung cấp hàng hóa, EPC, EP, PC, chìa khóa trao tay không hoàn thành do lỗi của nhà thầu" }),
  row({ field: "tax_done", name: "Đã nộp thuế", op: "true", value: true, jv: "each", page: 50, quote: "Đã thực hiện nghĩa vụ kê khai thuế, nộp thuế của năm tài chính gần nhất so với thời điểm đóng thầu" }),
  row({ field: "net_worth", name: "Tài sản ròng dương", op: ">", value: 0, jv: "each", page: 50, quote: "Giá trị tài sản ròng của nhà thầu trong năm tài chính gần nhất so với thời điểm đóng thầu phải dương" }),
  row({ field: "avg_revenue", name: "Doanh thu bình quân hằng năm", op: ">=", value: 1900 * M, jv: "total", page: 50, quote: "Doanh thu bình quân hằng năm (không bao gồm thuế VAT) của 03 năm tài chính gần nhất so với thời điểm đóng thầu của nhà thầu có giá trị tối thiểu là 1.900.000.000 VND" }),
  row({ field: "largest_similar_contract", name: "Hợp đồng tương tự", op: ">=", value: 900 * M, jv: "each_share", page: 51, nature: "cung cấp phần mềm hoặc bản quyền phần mềm", sinceYear: 2022, quote: "Có tính chất tương tự: cung cấp phần mềm hoặc bản quyền phần mềm; - Có quy mô (giá trị) tối thiểu: 900.000.000 VND" }),
  row({ field: "warranty", name: "Khả năng bảo hành, bảo trì", op: "true", value: true, jv: "total", page: 51, quote: "Nhà thầu phải chứng minh khả năng thực hiện nghĩa vụ bảo hành, bảo trì, duy tu, bảo dưỡng, sửa chữa, cung cấp phụ tùng thay thế hoặc cung cấp các dịch vụ sau bán hàng bằng một trong các cách sau đây" }),
];

export const blankTender = (id: string): Tender => ({
  id, name: "", kind: "unknown", closing: null, value: null, fileId: null, pageCount: 0,
  versions: [{ id: "v1", label: "Bản gốc", at: AT, criteria: [] }],
  answers: {}, similar: {}, askReasons: {}, letters: {}, partnerId: null, share: 50, confirmedAt: null, log: [],
  asks: {}, buyer: "", meeting: "", price: null, guarantee: null, signed: [], submittedAt: null, result: null, crew: [], items: [], chat: [], analysisId: null,
});

const blankData = () => ({ role: "staff" as const, plan: "free" as const, credits: 0, used: 0, watch: { words: "", maxValue: null }, hiddenLeads: [], leads: [], weekly: 5, members: [], publicAbroad: true });

/** Hai gói thầu là thật; các công ty là giả định. Ngày đóng thầu mẫu tính từ hôm nay. */
export function seed(today: string): Data {
  const inDays = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return {
    ...blankData(), sample: true,
    company: A,
    partners: [partner("b", "Công ty B", 600, 400), partner("d", "Công ty D", 300, 150)],
    tenders: [
      { ...blankTender(TRIAL_TENDER), name: "Gia hạn bản quyền phần mềm, mạng Thông tin khoa học và công nghệ", kind: "goods", closing: inDays(20), value: 1300 * M,
        fileId: SAMPLE_FILE, pageCount: 171, similar: { a1: true, a2: false, b1: true, d1: true }, versions: [{ id: "v1", label: "Bản gốc", at: AT, criteria: SOFTWARE }] },
      { ...blankTender("vinh-dinh"), name: "Khu tưởng niệm Vĩnh Định, Quảng Trị", kind: "works", closing: inDays(12),
        askReasons: { ct: "Gói có kết cấu dạng nhà, cấp III, nhưng hồ sơ giới hạn công trình tương tự theo công năng" }, answers: { ct: false, cap: true },
        versions: [{ id: "v1", label: "Theo báo chí", at: AT, criteria: [
          { id: "ct", field: "ct", name: "Công trình tương tự", op: "true", value: true, jv: "total", page: null, quote: "Công trình tương tự là công trình văn hóa hoặc tín ngưỡng, cấp III" },
          { id: "cap", field: "cap", name: "Đã làm công trình cấp III", op: "true", value: true, jv: "total", page: null, quote: "công trình cấp III" }] }] },
    ],
  };
}

export const emptyData = (): Data => ({ ...blankData(), sample: false, company: blankCompany("a", "Công ty của tôi"), partners: [], tenders: [] });
