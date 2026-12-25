"use client";
import Link from "next/link";
import { crewIssues } from "@/lib/crew";
import { todayIso } from "@/lib/dates";
import { autoMatch, parseItems, suggest, total, unitDiffers, unpriced } from "@/lib/items";
import { newId } from "@/lib/model";
import type { Data, Item, Tender } from "@/lib/model";
import { updateTender } from "@/lib/store";
import { TableDrop } from "./TableDrop";

export function CrewPicker({ data, tender }: { data: Data; tender: Tender }) {
  const issues = crewIssues(data, tender, todayIso());
  const toggle = (id: string) => updateTender(tender.id, (t) => ({ ...t, crew: t.crew.includes(id) ? t.crew.filter((x) => x !== id) : [...t.crew, id] }));
  return (
    <fieldset className="edit-grid plain crew"><legend>Nhân sự cho gói này</legend>
      {data.company.people.length === 0 && <p className="fine wide">Chưa có nhân sự trong <Link href="/vault">kho năng lực</Link>.</p>}
      {data.company.people.map((p) => <div key={p.id} className="wide"><label className="proof"><input type="checkbox" checked={tender.crew.includes(p.id)} onChange={() => toggle(p.id)} /><span>{p.name || "Chưa đặt tên"}{p.job && `, ${p.job.toLowerCase()}`}</span></label>
        {issues.filter((i) => i.personId === p.id).map((i) => <p key={i.text} className="crew-issue">{i.text}</p>)}</div>)}
    </fieldset>
  );
}

function ItemRow({ item, data, tender }: { item: Item; data: Data; tender: Tender }) {
  const products = data.company.products;
  const set = (patch: Partial<Item>) => updateTender(tender.id, (t) => ({ ...t, items: t.items.map((i) => (i.id === item.id ? { ...i, ...patch } : i)) }));
  const near = suggest(item, products), rest = products.filter((p) => !near.some((n) => n.product.id === p.id));
  const picked = products.find((p) => p.id === item.productId);
  return (
    <tr data-open={!item.price}><th scope="row">{item.name}<small>{item.qty.toLocaleString("vi-VN")} {item.unit}</small></th>
      <td><select aria-label={`Hàng của mình cho ${item.name}`} value={item.productId ?? ""} onChange={(e) => { const p = products.find((x) => x.id === e.target.value); set({ productId: p?.id ?? null, price: p?.price ?? null }); }}>
        <option value="">Chưa chọn</option>{near.length > 0 && <optgroup label="Gần giống">{near.map(({ product: p }) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}{rest.length > 0 && <optgroup label="Hàng khác">{rest.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}</select>
        {unitDiffers(item, picked) && <small className="crew-issue">Khác đơn vị: hồ sơ tính theo {item.unit}, bảng giá theo {picked?.unit}</small>}</td>
      <td><input inputMode="numeric" aria-label={`Đơn giá ${item.name}`} value={item.price === null ? "" : item.price.toLocaleString("vi-VN")} onChange={(e) => set({ price: Number(e.target.value.replace(/\D/g, "").slice(0, 13)) || null })} /></td>
      <td className="num">{item.price ? Math.round(item.qty * item.price).toLocaleString("vi-VN") : ""}</td></tr>
  );
}
/** Ghép bảng khối lượng của hồ sơ với danh mục hàng của mình. */
export function Items({ data, tender }: { data: Data; tender: Tender }) {
  const { items } = tender, sum = total(items), open = unpriced(items);
  const read = (text: string) => {
    const list = autoMatch(parseItems(text, newId), data.company.products);
    if (list.length) updateTender(tender.id, (t) => ({ ...t, items: list }), `Nhập bảng khối lượng ${list.length} dòng.`);
    return list.length ? `Đọc ${list.length} dòng, tự ghép ${list.filter((i) => i.productId).length}. Hãy xem lại từng dòng.` : "Cần dòng tiêu đề có cột tên hàng và cột số lượng.";
  };
  return (
    <section className="items"><h2>Bảng khối lượng và giá</h2>
      {items.length > 0 && <><div className="grid-table"><table><thead><tr><th scope="col">Hồ sơ yêu cầu</th><th scope="col">Hàng của mình</th><th scope="col">Đơn giá (đồng)</th><th scope="col">Thành tiền</th></tr></thead><tbody>{items.map((i) => <ItemRow key={i.id} item={i} data={data} tender={tender} />)}</tbody></table></div>
        <div className="actions"><p><b>Tổng {sum.toLocaleString("vi-VN")} đồng</b>{open > 0 && `, còn ${open} dòng chưa có giá`}</p>
          <button type="button" className="secondary" disabled={!sum || open > 0} onClick={() => updateTender(tender.id, (t) => ({ ...t, price: sum }), "Lấy tổng bảng khối lượng làm giá dự thầu.")}>Dùng làm giá dự thầu</button>
          <button type="button" className="quiet" onClick={() => updateTender(tender.id, (t) => ({ ...t, items: autoMatch(t.items, data.company.products) }))}>Ghép lại dòng còn trống</button>
          <button type="button" className="quiet danger" onClick={() => { if (window.confirm("Xóa bảng khối lượng của gói này?")) updateTender(tender.id, (t) => ({ ...t, items: [] })); }}>Xóa bảng</button></div></>}
      <TableDrop title={items.length ? "Thay bằng bảng khác" : "Nhập bảng khối lượng của hồ sơ"} hint="Bảng cần dòng tiêu đề, có cột tên hàng và số lượng. Hệ thống gợi ý mặt hàng gần giống, bạn là người chọn." example={"Danh mục hàng hóa\tĐơn vị\tSố lượng"} onText={read} />
    </section>
  );
}
