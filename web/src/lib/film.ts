const KEY = "wcb-quay";

/** Chế độ quay phim: mở ?quay=1 để ẩn chân trang và phóng chữ, ?quay=0 để tắt. Nhớ trong tab đang mở. */
export function filmMode(search: string, store: Pick<Storage, "getItem" | "setItem" | "removeItem">): boolean {
  const asked = new URLSearchParams(search).get("quay");
  if (asked === "1") store.setItem(KEY, "1");
  if (asked === "0") store.removeItem(KEY);
  return store.getItem(KEY) === "1";
}
