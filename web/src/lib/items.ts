import { amounts } from "./intake";
import type { Item, Product } from "./model";
import { numberIn, readTable } from "./table";

type Column = "name" | "unit" | "qty" | "price" | "spec";
const RULES: [Column, RegExp][] = [["qty", /khối lượng|số lượng|^sl$/i], ["unit", /đơn vị|đvt/i], ["price", /giá/i], ["spec", /thông số|quy cách|kỹ thuật|mô tả/i], ["name", /tên|danh mục|hạng mục|hàng hóa|hàng hoá|nội dung/i]];
const MAX = 1000;
const price = (cell: string, unit: number) => amounts(cell, unit)[0] ?? (unit === 1 ? numberIn(cell) : null);

export function parseItems(raw: string, id: () => string): Item[] {
  const table = readTable(raw, RULES, ["name", "qty"]);
  return (table?.rows ?? []).flatMap((r): Item[] => { const qty = numberIn(r("qty")); return r("name") && qty ? [{ id: id(), name: r("name"), unit: r("unit"), qty, productId: null, price: null }] : []; }).slice(0, MAX);
}
export function parseProducts(raw: string, id: () => string): Product[] {
  const table = readTable(raw, RULES, ["name"]);
  return (table?.rows ?? []).filter((r) => r("name")).slice(0, MAX).map((r) => ({ id: id(), name: r("name"), spec: r("spec"), unit: r("unit"), price: price(r("price"), table!.unit("price")) }));
}

const words = (t: string) => new Set(t.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1));
const SURE = 0.5;
/** Độ giống theo từ chung, 0 đến 1. Chỉ là gợi ý, người dùng chọn. Có máy chủ thì xếp hạng bằng BGE-M3. */
export function closeness(item: string, product: Product): number {
  const a = words(item), b = words(`${product.name} ${product.spec}`), name = words(product.name);
  const shared = [...a].filter((w) => b.has(w)).length;
  return a.size && name.size ? (2 * shared) / (a.size + name.size + Math.max(0, shared - name.size)) : 0;
}
export const suggest = (item: Item, products: Product[], limit = 5) => products.map((product) => ({ product, score: closeness(item.name, product) })).filter((x) => x.score > 0.2).sort((a, b) => b.score - a.score).slice(0, limit);
/** Tự chọn khi đủ giống và bỏ xa lựa chọn thứ hai; còn lại để trống cho người dùng. */
export function autoMatch(items: Item[], products: Product[]): Item[] {
  return items.map((item) => {
    if (item.productId) return item;
    const [first, second] = suggest(item, products);
    return first && first.score >= SURE && first.score - (second?.score ?? 0) >= 0.15 ? { ...item, productId: first.product.id, price: first.product.price } : item;
  });
}
const unitOf = (t: string) => t.toLowerCase().normalize("NFC").trim();
export const unitDiffers = (item: Item, product?: Product) => Boolean(product && item.unit && product.unit && unitOf(item.unit) !== unitOf(product.unit));
export const total = (items: Item[]) => items.reduce((sum, i) => sum + Math.round(i.qty * (i.price ?? 0)), 0);
export const unpriced = (items: Item[]) => items.filter((i) => !i.price).length;
