import { evaluate, looksSimilar } from "./evaluate";
import type { Criterion } from "./extract";
import { daysUntil } from "./dates";
import { money } from "./format";
import type { Data, Tender } from "./model";
import { blankTender } from "./seed";

const M = 1e6;
const MIN_DAYS = 6;
/** Tin mời thầu mẫu do nhóm đặt ra. Có máy chủ thì thay bằng tin lấy từ Hệ thống mạng đấu thầu quốc gia. */
export interface Lead { id: string; name: string; buyer: string; kind: Tender["kind"]; nature: string; value: number | null; days: number | null; revenue: number | null; contract: number | null; fromFile?: boolean }
const lead = (id: string, name: string, buyer: string, kind: Tender["kind"], nature: string, value: number, days: number, revenue: number, contract: number): Lead =>
  ({ id, name, buyer, kind, nature, value: value * M, days, revenue: revenue * M, contract: contract * M });
export const LEADS: Lead[] = [
  lead("l1", "Mua bản quyền phần mềm văn phòng cho khối trường học", "Phòng Giáo dục mẫu 1", "goods", "bản quyền phần mềm", 850, 14, 1200, 590),
  lead("l2", "Gia hạn phần mềm diệt virus và tường lửa", "Trung tâm Dữ liệu mẫu", "goods", "bản quyền phần mềm", 1100, 17, 1650, 770),
  lead("l3", "Cung cấp phần mềm quản lý văn bản cấp huyện", "Văn phòng Ủy ban mẫu", "goods", "cung cấp phần mềm quản lý", 1450, 21, 2000, 1000),
  lead("l4", "Sửa chữa nhà làm việc hai tầng, cấp III", "Ban Quản lý dự án mẫu 2", "works", "nhà cấp III", 2100, 19, 1400, 1470),
  lead("l5", "Cải tạo trạm y tế xã, nhà cấp III", "Trung tâm Y tế mẫu", "works", "nhà cấp III", 3300, 24, 2050, 2300),
  lead("l6", "Phần mềm quản lý bệnh viện toàn tỉnh", "Sở Y tế mẫu", "goods", "cung cấp phần mềm quản lý", 18500, 26, 27700, 12900),
  lead("l7", "Bản quyền phần mềm thiết kế cho trường nghề", "Trường Cao đẳng mẫu", "goods", "bản quyền phần mềm", 640, 3, 900, 440),
  lead("l8", "Mua xe cứu thương", "Bệnh viện mẫu", "goods", "xe ô tô chuyên dùng", 1900, 15, 2800, 1300),
  lead("l9", "Thi công đường liên xã, cấp IV", "Ban Quản lý dự án mẫu 3", "works", "đường giao thông", 6800, 22, 9000, 4700),
  lead("l10", "Dịch vụ vệ sinh trụ sở năm 2027", "Chi cục mẫu", "non_consulting", "vệ sinh công nghiệp", 480, 12, 700, 330),
  lead("l11", "Duy trì phần mềm một cửa điện tử", "Trung tâm Hành chính mẫu", "goods", "cung cấp phần mềm bản quyền", 980, 11, 1450, 680),
];

export const closingOf = (l: Lead, today: string) => (l.days === null ? null : new Date(Date.parse(`${today}T00:00:00Z`) + l.days * 86_400_000).toISOString().slice(0, 10));
/** Đã nhập danh sách của mình thì dùng danh sách đó, không trộn với tin mẫu. */
export const leadsOf = (data: Data, today: string): Lead[] => (data.leads.length ? data.leads.map(({ closing, ...l }) => ({ ...l, days: closing ? daysUntil(closing, today) : null, fromFile: true })) : LEADS);
export function leadTender(l: Lead, today: string): Tender {
  const row = (field: string, name: string, value: number, jv: Criterion["jv"], quote: string): Criterion => ({ id: field, field, name, op: ">=", value, jv, page: null, quote });
  return { ...blankTender(l.id), name: l.name, kind: l.kind, buyer: l.buyer, closing: closingOf(l, today), value: l.value,
    versions: [{ id: "v1", label: l.fromFile ? "Theo danh sách đã nhập" : "Theo tin mời thầu mẫu", at: `${today}T00:00:00.000Z`, criteria: [
      ...(l.revenue === null ? [] : [row("avg_revenue", "Doanh thu bình quân hằng năm", l.revenue, "total", `Doanh thu bình quân 3 năm từ ${money(l.revenue)}`)]),
      ...(l.contract === null ? [] : [{ ...row("largest_similar_contract", "Hợp đồng tương tự", l.contract, "each_share", `Hợp đồng tương tự về ${l.nature} từ ${money(l.contract)}`), nature: l.nature }])] }] };
}

export type Fit = "ready" | "partner" | "read" | "skip";
export interface Ranked { lead: Lead; fit: Fit; reason: string }
function judge(data: Data, l: Lead, today: string): Ranked {
  const base = leadTender(l, today);
  const contracts = [data.company, ...data.partners].flatMap((c) => c.contracts);
  // Chỉ để ước lượng: khi theo dõi gói, người dùng vẫn tự xác nhận hợp đồng nào là tương tự
  const tender = { ...base, similar: Object.fromEntries(contracts.map((k) => [k.id, looksSimilar(k.nature, l.nature)])) };
  const skip = (reason: string): Ranked => ({ lead: l, fit: "skip", reason });
  if (!data.company.contracts.some((k) => tender.similar[k.id])) return skip("Chưa có hợp đồng cùng loại");
  if (l.days !== null && l.days < 0) return skip("Đã đóng thầu");
  if (l.days !== null && l.days < MIN_DAYS) return skip(`Chỉ còn ${l.days} ngày`);
  if (data.watch.maxValue && l.value !== null && l.value > data.watch.maxValue) return skip(`Giá trên mức ${money(data.watch.maxValue)} bạn đặt`);
  if (l.revenue === null && l.contract === null) return { lead: l, fit: "read", reason: "Cùng loại việc, cần đọc hồ sơ để biết điều kiện" };
  const e = evaluate(data, tender);
  if (!Object.values(e.alone).includes("blocked")) return { lead: l, fit: "ready", reason: e.allMet ? "Tự đủ điều kiện chính" : "Đủ, còn cần xem giấy tờ" };
  const joint = e.options.find((o) => o.range);
  if (joint) return { lead: l, fit: "partner", reason: `Đủ nếu liên danh với ${joint.partner.name}, mình làm ${joint.range![0]}-${joint.range![1]}%` };
  const short = (l.revenue ?? 0) - (data.company.facts.avg_revenue ?? 0);
  return skip(short > 0 ? `Thiếu ${money(short)} doanh thu, chưa có đối tác bù được` : "Hợp đồng tương tự chưa đủ lớn");
}

const ORDER: Record<Fit, number> = { ready: 0, partner: 1, read: 2, skip: 3 };
/** Số gói mỗi tuần do người dùng đặt, mặc định 5; phần còn lại vẫn cho xem kèm lý do bỏ qua. */
export function rank(data: Data, today: string): { picks: Ranked[]; skipped: Ranked[] } {
  const need = data.watch.words.toLowerCase().normalize("NFC").split(",").map((w) => w.trim()).filter(Boolean);
  const all = leadsOf(data, today).filter((l) => !data.hiddenLeads.includes(l.id) && !data.tenders.some((t) => t.id === l.id)).map((l): Ranked =>
    (need.length && !need.some((w) => `${l.name} ${l.nature}`.toLowerCase().includes(w)) ? { lead: l, fit: "skip", reason: "Ngoài từ khóa bạn đặt" } : judge(data, l, today)));
  const good = all.filter((r) => r.fit !== "skip").sort((a, b) => ORDER[a.fit] - ORDER[b.fit] || (a.lead.days ?? 999) - (b.lead.days ?? 999));
  return { picks: good.slice(0, data.weekly), skipped: [...good.slice(data.weekly).map((r) => ({ ...r, reason: `Để tuần sau. ${r.reason}` })), ...all.filter((r) => r.fit === "skip")] };
}
