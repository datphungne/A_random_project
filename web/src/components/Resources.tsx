"use client";
import { showDate, todayIso } from "@/lib/dates";
import { parseProducts } from "@/lib/items";
import { newId } from "@/lib/model";
import type { CompanyProfile, Gear, Person, Product, Tender } from "@/lib/model";
import type { Edit } from "./Docs";
import { TableDrop } from "./TableDrop";

type ListKey = "people" | "gear" | "products";
type Row = { people: Person; gear: Gear; products: Product };
function editor<K extends ListKey>(edit: Edit, key: K) {
  const change = (map: (list: Row[K][]) => Row[K][]) => edit((c) => ({ ...c, [key]: map(c[key] as Row[K][]) }));
  return {
    add: (row: Row[K]) => change((l) => [...l, row]),
    set: (id: string, patch: Partial<Row[K]>) => change((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x))),
    drop: (id: string) => change((l) => l.filter((x) => x.id !== id)),
  };
}
const Remove = ({ name, onClick }: { name: string; onClick: () => void }) => <button type="button" className="quiet danger" aria-label={`Xóa ${name}`} onClick={onClick}>Xóa</button>;

export function People({ company, edit, tenders }: { company: CompanyProfile; edit: Edit; tenders: Tender[] }) {
  const act = editor(edit, "people"), today = todayIso();
  return (
    <div className="res"><h2 className="sub-h">Nhân sự chủ chốt</h2>
      {company.people.map((p) => { const on = tenders.filter((t) => t.crew.includes(p.id) && t.result !== "lost"); return (
        <div key={p.id} className="res-row people">
          <label><span>Họ tên</span><input value={p.name} onChange={(e) => act.set(p.id, { name: e.target.value })} /></label><label><span>Vị trí</span><input value={p.job} placeholder="Chỉ huy trưởng" onChange={(e) => act.set(p.id, { job: e.target.value })} /></label>
          <label><span>Chứng chỉ</span><input value={p.certificate} onChange={(e) => act.set(p.id, { certificate: e.target.value })} /></label><label><span>Hết hạn</span><input type="date" value={p.expires ?? ""} onChange={(e) => act.set(p.id, { expires: e.target.value || null })} /></label>
          <label><span>Số năm</span><input type="number" min={0} max={60} value={p.years || ""} onChange={(e) => act.set(p.id, { years: Math.max(0, Number(e.target.value)) })} /></label><Remove name={p.name} onClick={() => act.drop(p.id)} />
          <p className="fine" data-warn={on.length > 1 || Boolean(p.expires && p.expires < today)}>{on.length ? `Đang xếp ở ${on.length} gói: ${on.map((t) => t.name).join(", ")}.` : "Chưa xếp vào gói nào."}{p.expires && p.expires < today ? ` Chứng chỉ hết hạn từ ${showDate(p.expires)}.` : ""}</p></div>); })}
      <button type="button" className="secondary" onClick={() => act.add({ id: newId(), name: "", job: "", certificate: "", expires: null, years: 0 })}>Thêm nhân sự</button></div>
  );
}
export function GearList({ company, edit }: { company: CompanyProfile; edit: Edit }) {
  const act = editor(edit, "gear");
  return (
    <div className="res"><h2 className="sub-h">Máy móc, thiết bị</h2>
      {company.gear.map((g) => <div key={g.id} className="res-row gear"><label><span>Tên thiết bị</span><input value={g.name} onChange={(e) => act.set(g.id, { name: e.target.value })} /></label><label><span>Số lượng</span><input type="number" min={0} value={g.count || ""} onChange={(e) => act.set(g.id, { count: Math.max(0, Number(e.target.value)) })} /></label>
        <label><span>Nguồn</span><select value={g.owned ? "own" : "rent"} onChange={(e) => act.set(g.id, { owned: e.target.value === "own" })}><option value="own">Sở hữu</option><option value="rent">Đi thuê</option></select></label><Remove name={g.name} onClick={() => act.drop(g.id)} /></div>)}
      <button type="button" className="secondary" onClick={() => act.add({ id: newId(), name: "", count: 1, owned: true })}>Thêm thiết bị</button></div>
  );
}
export function Products({ company, edit }: { company: CompanyProfile; edit: Edit }) {
  const act = editor(edit, "products");
  const read = (text: string) => { const list = parseProducts(text, newId); if (list.length) edit((c) => ({ ...c, products: [...c.products, ...list] })); return list.length ? `Đã thêm ${list.length} mặt hàng.` : "Không thấy cột tên hàng trong bảng này."; };
  return (
    <div className="res"><h2 className="sub-h">Danh mục hàng và giá</h2><p className="fine">Dùng để ghép với bảng khối lượng của gói thầu.</p>
      {company.products.map((p) => <div key={p.id} className="res-row product"><label><span>Tên hàng</span><input value={p.name} onChange={(e) => act.set(p.id, { name: e.target.value })} /></label><label><span>Thông số</span><input value={p.spec} onChange={(e) => act.set(p.id, { spec: e.target.value })} /></label><label><span>Đơn vị</span><input value={p.unit} onChange={(e) => act.set(p.id, { unit: e.target.value })} /></label>
        <label><span>Đơn giá (đồng)</span><input inputMode="numeric" value={p.price === null ? "" : p.price.toLocaleString("vi-VN")} onChange={(e) => act.set(p.id, { price: Number(e.target.value.replace(/\D/g, "").slice(0, 13)) || null })} /></label><Remove name={p.name} onClick={() => act.drop(p.id)} /></div>)}
      <button type="button" className="secondary" onClick={() => act.add({ id: newId(), name: "", spec: "", unit: "", price: null })}>Thêm mặt hàng</button>
      <TableDrop title="Nhập từ bảng giá có sẵn" hint="Bảng cần dòng tiêu đề, có cột tên hàng. Cột thông số, đơn vị, đơn giá nếu có sẽ được lấy theo." example={"Tên hàng\tThông số\tĐơn vị\tĐơn giá"} onText={read} /></div>
  );
}
