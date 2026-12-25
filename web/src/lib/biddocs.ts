import { showDate } from "./dates";
import type { Evaluation } from "./evaluate";
import { isCompanyField } from "./evaluate";
import { total } from "./items";
import type { CompanyProfile, Data, Tender } from "./model";
import { numberToWords } from "./words";

export type Block = { h: string } | { p: string } | { rows: string[][] };
export interface BidDoc { id: string; title: string; blocks: Block[]; missing: string[] }
const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đồng`;

/** Soạn từ số liệu đã khai. Chỗ thiếu hiện thành […] và được liệt kê, không tự điền thay. */
export function bidDocs(data: Data, tender: Tender, e: Evaluation): BidDoc[] {
  const team = e.partner ? [data.company, e.partner] : [data.company];
  const joint = e.partner ? `Liên danh ${data.company.name} và ${e.partner.name}` : data.company.name;
  const build = (id: string, title: string, make: (need: (value: string | null | undefined, label: string) => string) => Block[]): BidDoc => {
    const missing: string[] = [];
    const need = (value: string | null | undefined, label: string) => { if (value?.trim()) return value.trim(); if (!missing.includes(label)) missing.push(label); return `[${label}]`; };
    return { id, title, blocks: make(need), missing };
  };
  const who = (c: CompanyProfile, need: (v: string, l: string) => string): Block => ({ p: `${c.name}, mã số thuế ${need(c.taxCode, `Mã số thuế ${c.name}`)}, địa chỉ ${need(c.address, `Địa chỉ ${c.name}`)}, người đại diện ${need(c.representative, `Người đại diện ${c.name}`)}.` });
  const num = (v: number | undefined) => (v === undefined ? null : vnd(v));
  const docs = [
    build("bid", "Đơn dự thầu", (need) => [
      { p: `Kính gửi: ${need(tender.buyer, "Tên bên mời thầu")}` }, { p: `Gói thầu: ${tender.name}` }, ...team.map((c) => who(c, need)),
      { p: `Sau khi nghiên cứu hồ sơ mời thầu, ${joint} cam kết thực hiện gói thầu theo đúng yêu cầu của hồ sơ mời thầu với giá dự thầu là ${need(tender.price ? vnd(tender.price) : null, "Giá dự thầu")}${tender.price ? ` (${numberToWords(tender.price)})` : ""}.` },
      { p: "Chúng tôi cam kết các thông tin kê khai trong hồ sơ dự thầu là trung thực." }, { p: `Đại diện nhà thầu: ${need(data.company.representative, `Người đại diện ${data.company.name}`)}` }]),
    build("profile", "Kê khai năng lực tài chính", (need) => team.flatMap((c): Block[] => [{ h: c.name }, { rows: [["Nội dung", "Số liệu", "Bản gốc"],
      ["Doanh thu bình quân 3 năm", need(num(c.facts.avg_revenue), `Doanh thu ${c.name}`), c.verified.includes("avg_revenue") ? "Đã xem" : "Chưa xem"],
      ["Tài sản ròng năm gần nhất", need(num(c.facts.net_worth), `Tài sản ròng ${c.name}`), c.verified.includes("net_worth") ? "Đã xem" : "Chưa xem"],
      ["Nghĩa vụ thuế năm gần nhất", need(c.facts.tax_done === undefined ? null : c.facts.tax_done ? "Đã hoàn thành" : "Chưa hoàn thành", `Nghĩa vụ thuế ${c.name}`), c.verified.includes("tax_done") ? "Đã xem" : "Chưa xem"]] }])),
    build("contracts", "Hợp đồng tương tự", (need) => team.flatMap((c): Block[] => {
      const list = c.contracts.filter((k) => tender.similar[k.id]);
      return [{ h: c.name }, list.length ? { rows: [["Tên hợp đồng", "Tính chất", "Giá trị", "Năm xong"], ...list.map((k) => [k.name, k.nature, vnd(k.value), String(k.year)])] } : { p: need(null, `Hợp đồng tương tự của ${c.name}`) }];
    })),
  ];
  const proof = (field: string, id: string) => team.flatMap((c) => (field === "largest_similar_contract" ? c.contracts.filter((k) => tender.similar[k.id]).map((k) => k.name) : c.docs.filter((d) => d.target === (isCompanyField(field) ? field : id)).map((d) => d.name)));
  const crew = data.company.people.filter((p) => tender.crew.includes(p.id));
  const extra = [
    build("comply", "Bảng đáp ứng yêu cầu", (need) => [{ rows: [["Yêu cầu", "Trang", "Kết quả", "Tài liệu chứng minh"],
      ...e.criteria.map((c) => [c.name, c.page ? String(c.page) : "", { met: "Đáp ứng", blocked: "Chưa đáp ứng", unclear: "Chưa xác nhận" }[e.scores[c.id]], need(proof(c.field, c.id).join(", "), `Tài liệu cho ${c.name.toLowerCase()}`)])] }]),
    ...(crew.length ? [build("crew", "Danh sách nhân sự chủ chốt", (need) => [{ rows: [["Họ tên", "Vị trí", "Chứng chỉ", "Số năm"], ...crew.map((p) => [need(p.name, "Tên nhân sự"), need(p.job, `Vị trí của ${p.name}`), need(p.certificate, `Chứng chỉ của ${p.name}`), String(p.years)])] }])] : []),
    ...(tender.items.length ? [build("items", "Bảng giá dự thầu", (need) => [{ rows: [["Hàng hóa", "Số lượng", "Đơn giá", "Thành tiền"], ...tender.items.map((i) => [i.name, `${i.qty.toLocaleString("vi-VN")} ${i.unit}`.trim(), need(i.price ? vnd(i.price) : null, `Đơn giá ${i.name}`), i.price ? vnd(Math.round(i.qty * i.price)) : ""])] }, { p: `Tổng cộng: ${vnd(total(tender.items))}.` }])] : []),
  ];
  if (!e.partner) return [...docs, ...extra];
  const { partner } = e;
  return [...docs, build("jv", "Thỏa thuận liên danh", (need) => [
    { p: `Gói thầu: ${tender.name}. Bên mời thầu: ${need(tender.buyer, "Tên bên mời thầu")}.` }, ...team.map((c) => who(c, need)),
    { p: `Các bên thống nhất thành lập liên danh, lấy tên “${joint}”, do ${data.company.name} đứng đầu.` },
    { rows: [["Thành viên", "Phần việc", "Giá trị dự kiến"], ...team.map((c, i) => { const s = i ? 100 - tender.share : tender.share; return [c.name, `${s}%`, tender.price ? vnd(Math.round((tender.price * s) / 100)) : need(null, "Giá dự thầu")]; })] },
    { p: "Mỗi thành viên chịu trách nhiệm về phần việc của mình và cùng chịu trách nhiệm chung với bên mời thầu theo hồ sơ mời thầu." },
    { p: `Đại diện ${data.company.name}: ${need(data.company.representative, `Người đại diện ${data.company.name}`)}` }, { p: `Đại diện ${partner.name}: ${need(partner.representative, `Người đại diện ${partner.name}`)}` }]), ...extra];
}

export async function downloadDocs(docs: BidDoc[], tender: Tender, fileName: string): Promise<void> {
  const { AlignmentType, Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = await import("docx");
  const font = "Times New Roman", width = 9070;
  const text = (t: string, bold = false, size = 26) => new TextRun({ text: t, font, size, bold });
  const para = (t: string, bold = false) => new Paragraph({ spacing: { after: 140, line: 320 }, children: [text(t, bold)] });
  const table = (rows: string[][]) => {
    const cell = Math.floor(width / rows[0].length);
    return new Table({ columnWidths: rows[0].map(() => cell), width: { size: cell * rows[0].length, type: WidthType.DXA },
      rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r.map((t) => new TableCell({ width: { size: cell, type: WidthType.DXA }, margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ children: [text(t, i === 0, 24)] })] })) })) });
  };
  const sections = docs.map((d) => ({ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1701, right: 1134 } } }, children: [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [text(d.title.toUpperCase(), true, 28)] }),
    ...d.blocks.flatMap((b) => ("rows" in b ? [table(b.rows), para("")] : [para("h" in b ? b.h : b.p, "h" in b)])),
    new Paragraph({ children: [text(`Bản nháp lập ngày ${showDate(new Date().toISOString().slice(0, 10))} cho gói “${tender.name}”. Đối chiếu với mẫu trong hồ sơ mời thầu trước khi ký.`, false, 20)] })] }));
  save(await Packer.toBlob(new Document({ sections })), fileName);
}
export function save(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: fileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
