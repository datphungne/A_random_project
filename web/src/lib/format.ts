export function money(value: number): string {
  const [n, unit] = Math.abs(value) >= 1e9 ? [value / 1e9, "tỷ"] : [value / 1e6, "triệu"];
  return `${n.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${unit}`;
}
