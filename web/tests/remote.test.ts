import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { seed } from "../src/lib/seed";

vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example");
const { RemoteStore } = await import("../src/lib/remote-store");
const data = seed("2026-12-24");
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const puts = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(String(init!.body)) as { version: number; data: typeof data });
let answers: Response[];
const events: string[] = [];
const open = () => new RemoteStore({ onLoad: (d) => events.push(`mở ${d?.company.name ?? "trống"}`), onError: (m) => events.push(m ?? "ổn"), onLost: () => events.push("hết phiên") }, 5, 5);

beforeEach(() => { events.length = 0; vi.spyOn(console, "error").mockImplementation(() => undefined); vi.stubGlobal("fetch", vi.fn(async () => { const next = answers.shift(); if (!next) throw new TypeError("mất mạng"); return next; })); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test("gom các lần sửa liền nhau và tăng version", async () => {
  answers = [reply(200, { version: 3, role: "owner", data }), reply(200, { version: 4 }), reply(200, { version: 5 })];
  const store = open();
  await store.load();
  store.save(data); store.save({ ...data, weekly: 7 });
  expect(store.dirty).toBe(true);
  await store.flush();
  store.save({ ...data, weekly: 8 });
  await store.flush();
  expect(puts().map((p) => [p.version, p.data.weekly])).toEqual([[3, 7], [4, 8]]);
  expect(store.dirty).toBe(false);
});
test("người khác sửa trước thì tải bản mới và báo rõ, không ghi đè", async () => {
  answers = [reply(200, { version: 1, role: "staff", data }), reply(409, { detail: "x" }), reply(200, { version: 2, role: "staff", data })];
  const store = open();
  await store.load();
  store.save(data);
  await store.flush();
  expect(events.at(-1)).toContain("Người khác vừa sửa");
  expect(puts()).toHaveLength(1);
  expect(store.dirty).toBe(false);
});
test("mất mạng thì giữ thay đổi và tự gửi lại", async () => {
  answers = [reply(200, { version: 1, role: "owner", data })];
  const store = open();
  await store.load();
  store.save({ ...data, weekly: 9 });
  await store.flush();
  expect(store.dirty).toBe(true);
  answers = [reply(200, { version: 2 })];
  await vi.waitFor(() => expect(store.dirty).toBe(false));
  expect(puts().at(-1)!.data.weekly).toBe(9);
  expect(events.at(-1)).toBe("ổn");
});
test("hết phiên khi mở dữ liệu thì đưa về đăng nhập", async () => {
  answers = [reply(401, { detail: "x" })];
  await open().load();
  expect(events).toEqual(["hết phiên"]);
});
