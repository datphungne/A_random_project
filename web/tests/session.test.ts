import { beforeEach, expect, test, vi } from "vitest";

class MemoryStorage {
  private items = new Map<string, string>();
  getItem = (k: string) => this.items.get(k) ?? null;
  setItem = (k: string, v: string) => void this.items.set(k, v);
  removeItem = (k: string) => void this.items.delete(k);
  dump = () => [...this.items.values()].join("\n");
}
const person = { name: "Lan", email: " Lan@Example.com ", password: "mật khẩu dài" };
async function fresh() {
  vi.resetModules();
  return { s: await import("../src/lib/session"), store: await import("../src/lib/store") };
}
beforeEach(() => { vi.useRealTimers(); vi.stubGlobal("localStorage", new MemoryStorage()); vi.stubGlobal("sessionStorage", new MemoryStorage()); });

test("đăng ký, đăng xuất, đăng nhập lại; mật khẩu không nằm trong bộ nhớ", async () => {
  const { s } = await fresh();
  s.openSession(await s.createAccount(person), true);
  expect(s.currentAccount()).toMatchObject({ email: "lan@example.com", name: "Lan", guest: false });
  expect((localStorage as unknown as MemoryStorage).dump()).not.toContain(person.password);
  s.logOut();
  expect(s.currentAccount()).toBeNull();
  await expect(s.logIn("lan@example.com", "sai mật khẩu", true)).rejects.toThrow("không đúng");
  await expect(s.logIn("khac@example.com", person.password, true)).rejects.toThrow("không đúng");
  expect(s.currentAccount()).toBeNull();
  await s.logIn("LAN@example.com", person.password.normalize("NFD"), true); // bộ gõ khác
  expect(s.currentAccount()?.name).toBe("Lan");
});

test("chặn email trùng, email sai, mật khẩu ngắn", async () => {
  const { s } = await fresh();
  await s.createAccount(person);
  await expect(s.createAccount(person)).rejects.toThrow("đã có tài khoản");
  await expect(s.createAccount({ ...person, email: "khong-phai-email" })).rejects.toThrow("định dạng");
  await expect(s.createAccount({ ...person, email: "b@example.com", password: "1234567" })).rejects.toThrow("ít nhất 8");
});

test("sai 5 lần thì khóa, hết 30 giây thì mở lại", async () => {
  const { s } = await fresh();
  await s.createAccount(person);
  for (let i = 0; i < 5; i++) await expect(s.logIn(person.email, "sai sai sai", true)).rejects.toThrow("không đúng");
  await expect(s.logIn(person.email, person.password, true)).rejects.toThrow("Thử lại sau");
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31_000);
  await s.logIn(person.email, person.password, true);
  expect(s.currentAccount()).not.toBeNull();
  vi.restoreAllMocks();
});

test("phiên hết hạn hoặc bị sửa thì coi như chưa đăng nhập", async () => {
  const { s } = await fresh();
  s.openSession(await s.createAccount(person), true);
  localStorage.setItem("we-can-bid.session.v1", JSON.stringify({ accountId: "nguoi-khac", expires: Date.now() + 1e6 }));
  expect((await fresh()).s.currentAccount()).toBeNull();
  localStorage.setItem("we-can-bid.session.v1", JSON.stringify({ accountId: "guest", expires: Date.now() - 1 }));
  expect((await fresh()).s.currentAccount()).toBeNull();
});

test("đổi mật khẩu và xóa tài khoản đều cần mật khẩu hiện tại", async () => {
  const { s } = await fresh();
  s.openSession(await s.createAccount(person), true);
  await expect(s.changePassword("sai mật khẩu", "mật khẩu mới")).rejects.toThrow("không đúng");
  await s.changePassword(person.password, "mật khẩu mới");
  const clean = vi.fn();
  await expect(s.deleteAccount(person.password, clean)).rejects.toThrow("không đúng");
  expect(clean).not.toHaveBeenCalled();
  await s.deleteAccount("mật khẩu mới", clean);
  expect(clean).toHaveBeenCalledOnce();
  await expect(s.logIn(person.email, "mật khẩu mới", true)).rejects.toThrow("không đúng");
});

test("hai tài khoản không thấy dữ liệu của nhau; dữ liệu dùng thử chuyển sang đúng một nơi", async () => {
  const { s, store } = await fresh();
  s.openSession(s.GUEST, false);
  store.update((d) => ({ ...d, company: { ...d.company, name: "Bản dùng thử" } }));
  const lan = await s.createAccount(person);
  store.prepareData(lan, "Công ty Lan", true);
  const minh = await s.createAccount({ ...person, email: "minh@example.com" });
  store.prepareData(minh, "Công ty Minh", false);
  const saved = (id: string) => JSON.parse(localStorage.getItem(`we-can-bid.v1.${id}`)!);
  expect(store.guestHasData()).toBe(false);
  expect(saved(lan)).toMatchObject({ company: { name: "Công ty Lan" } });
  expect(saved(lan).tenders).toHaveLength(2);
  s.openSession(minh, true);
  store.update((d) => ({ ...d, partners: [{ ...d.company, id: "x", name: "Riêng của Minh" }] }));
  expect(saved(minh).partners).toHaveLength(1);
  expect(JSON.stringify(saved(lan))).not.toContain("Riêng của Minh");
  s.logOut();
  expect(() => store.update((d) => d)).toThrow("Chưa đăng nhập");
});

test("đường dẫn quay lại chỉ nhận trang của app", async () => {
  const { s } = await fresh();
  expect(s.safeNext("/tender?id=phan-mem")).toBe("/tender?id=phan-mem");
  for (const bad of [null, "//evil.example", "https://evil.example", "/tenders.evil", "/login", "javascript:alert(1)"]) expect(s.safeNext(bad)).toBe("/tenders");
});
