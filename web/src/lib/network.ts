import { evaluate, looksSimilar } from "./evaluate";
import { blankCompany, currentVersion } from "./model";
import type { CompanyProfile, Data, Tender } from "./model";

const M = 1e6;
/** Hồ sơ mẫu do nhóm đặt ra. Có máy chủ thì đây là các khách hàng đồng ý hiện trong mạng lưới. */
const firm = (id: string, name: string, revenue: number, nature: string, contract: number): CompanyProfile => ({
  ...blankCompany(id, name), facts: { no_failed_contract: true, tax_done: true, warranty: true, net_worth: 300 * M, avg_revenue: revenue * M },
  contracts: [{ id: `${id}-1`, name: `Hợp đồng ${nature}`, nature, value: contract * M, year: 2025, verified: false }],
});
export const NETWORK: CompanyProfile[] = [
  firm("n1", "Công ty mẫu Phần mềm 1", 900, "cung cấp bản quyền phần mềm", 520), firm("n2", "Công ty mẫu Phần mềm 2", 2600, "cung cấp phần mềm quản lý", 1100),
  firm("n3", "Công ty mẫu Xây dựng 1", 5200, "nhà cấp III", 2600), firm("n4", "Công ty mẫu Xây dựng 2", 8800, "đường giao thông", 4900), firm("n5", "Công ty mẫu Thiết bị", 1500, "thiết bị tin học", 700),
];
export interface Match { firm: CompanyProfile; range: [number, number] }
/** Thử từng công ty với đúng quy tắc chấm của gói. Tính trên số tự khai, giấy gốc xem sau. */
export function findPartners(data: Data, tender: Tender, firms: CompanyProfile[] = NETWORK): Match[] {
  const nature = currentVersion(tender).criteria.find((c) => c.nature)?.nature;
  return firms.filter((n) => !data.partners.some((p) => p.id === n.id)).flatMap((n): Match[] => {
    const trusted = { ...n, verified: Object.keys(n.facts), contracts: n.contracts.map((k) => ({ ...k, verified: true })) };
    const similar = { ...tender.similar, ...Object.fromEntries(n.contracts.map((k) => [k.id, looksSimilar(k.nature, nature)])) };
    const range = evaluate({ ...data, partners: [trusted] }, { ...tender, similar, partnerId: null }).options[0]?.range;
    return range ? [{ firm: n, range }] : [];
  }).sort((a, b) => b.range[1] - b.range[0] - (a.range[1] - a.range[0]));
}
