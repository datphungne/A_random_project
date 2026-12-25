import { amounts } from "./intake";
import type { StoredLead } from "./model";
import { dateIn, readTable } from "./table";

type Column = "name" | "buyer" | "kind" | "value" | "closing" | "revenue" | "contract" | "nature";
const RULES: [Column, RegExp][] = [
  ["revenue", /doanh thu/i], ["contract", /hợp đồng tương tự/i], ["closing", /đóng thầu|hạn nộp|hết hạn/i], ["buyer", /bên mời|chủ đầu tư/i], ["value", /giá/i],
  ["kind", /loại|lĩnh vực/i], ["nature", /tính chất|ngành/i], ["name", /tên|gói thầu/i],
];
const kindOf = (t: string): StoredLead["kind"] => (/phi tư vấn/i.test(t) ? "non_consulting" : /tư vấn/i.test(t) ? "consulting" : /xây lắp|xây dựng|thi công/i.test(t) ? "works" : /hàng hóa|hàng hoá|mua sắm/i.test(t) ? "goods" : "unknown");
export const MAX_LEADS = 500;
export const LEAD_EXAMPLE = `Tên gói thầu\tBên mời thầu\tLoại\tGiá gói thầu (triệu đồng)\tNgày đóng thầu\tDoanh thu yêu cầu (triệu đồng)\tHợp đồng tương tự (triệu đồng)`;

/** Danh sách gói thầu từ Excel, CSV hoặc bảng dán. Ô nào trống thì giữ trống, không đoán. */
export function parseLeads(raw: string, id: () => string): StoredLead[] {
  const table = readTable(raw, RULES, ["name"]);
  if (!table) return [];
  const money = (cell: string, key: Column) => amounts(cell, table.unit(key))[0] ?? null;
  return table.rows.filter((r) => r("name")).slice(0, MAX_LEADS).map((r) => ({
    id: id(), name: r("name"), buyer: r("buyer"), kind: kindOf(`${r("kind")} ${r("kind") ? "" : r("name")}`), nature: r("nature") || r("name"),
    value: money(r("value"), "value"), closing: dateIn(r("closing")), revenue: money(r("revenue"), "revenue"), contract: money(r("contract"), "contract"),
  }));
}
