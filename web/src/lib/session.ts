"use client";
import { useSyncExternalStore } from "react";
import { SERVER } from "./api/http";
import { ApiError } from "./api/contract";
import { fetchMe, patchMe, removeMe, signIn, signOut, signUp } from "./remote-account";
import type { Me } from "./remote-account";
import { z } from "./zod";

/** Có máy chủ thì tài khoản nằm trên máy chủ; không có thì nằm trong trình duyệt. Khách dùng thử luôn nằm trong trình duyệt. */
const ACCOUNTS = "we-can-bid.accounts.v1";
const SESSION = "we-can-bid.session.v1";
const ITERATIONS = 600_000;
const REMEMBER_MS = 30 * 86_400_000;
const MAX_TRIES = 5;
const LOCK_MS = 30_000;
export const MIN_PASSWORD = 8;
export const GUEST = "guest";

const AccountSchema = z.object({
  id: z.string(), email: z.string(), name: z.string(), salt: z.string(), hash: z.string(), iterations: z.number(),
  createdAt: z.string(), tries: z.number(), lockedUntil: z.number(),
});
const SessionSchema = z.object({ accountId: z.string(), expires: z.number() });
type StoredAccount = z.infer<typeof AccountSchema>;
export interface Account { id: string; email: string; name: string; guest: boolean; /** Vai do máy chủ cấp. Trống khi chạy trong trình duyệt */ role?: Me["role"] }

/** Lỗi có thể đưa thẳng cho người dùng đọc. */
export class AuthError extends Error {}

const listeners = new Set<() => void>();
const emit = () => { cached = undefined; listeners.forEach((l) => l()); };
let cached: Account | null | undefined;

function parse<T>(schema: z.ZodType<T>, raw: string | null): T | null {
  if (!raw) return null;
  try { return schema.parse(JSON.parse(raw)); } catch (error) { console.error("Dữ liệu tài khoản không đọc được", error); return null; }
}
function accounts(): StoredAccount[] {
  const raw = localStorage.getItem(ACCOUNTS);
  const list = parse(z.array(AccountSchema), raw);
  if (raw && !list) throw new AuthError("Danh sách tài khoản trên trình duyệt này bị hỏng nên chưa thể đăng nhập.");
  return list ?? [];
}
function saveAccounts(list: StoredAccount[]) {
  try { localStorage.setItem(ACCOUNTS, JSON.stringify(list)); } catch (error) {
    console.error("Không lưu được tài khoản", error);
    throw new AuthError("Trình duyệt không lưu được tài khoản. Kiểm tra dung lượng hoặc chế độ ẩn danh.");
  }
}
const replace = (next: StoredAccount) => saveAccounts(accounts().map((a) => (a.id === next.id ? next : a)));

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
async function derive(password: string, salt: string, iterations: number): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new AuthError("Trình duyệt chỉ cho đăng nhập qua localhost hoặc https.");
  // NFC: cùng một chữ có dấu nhưng gõ bằng bộ gõ khác nhau vẫn ra một mật khẩu
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  return encode(new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: decode(salt), iterations }, key, 256)));
}
async function secret(password: string) {
  if (password.length < MIN_PASSWORD) throw new AuthError(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`);
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, iterations: ITERATIONS, hash: await derive(password, salt, ITERATIONS) };
}
const cleanEmail = (email: string) => {
  const parsed = z.email().safeParse(email.trim().toLowerCase());
  if (!parsed.success) throw new AuthError("Email chưa đúng định dạng.");
  return parsed.data;
};

async function verify(account: StoredAccount, password: string, message: string): Promise<StoredAccount> {
  const wait = account.lockedUntil - Date.now();
  if (wait > 0) throw new AuthError(`Sai quá nhiều lần. Thử lại sau ${Math.ceil(wait / 1000)} giây.`);
  if ((await derive(password, account.salt, account.iterations)) === account.hash) {
    const next = { ...account, tries: 0, lockedUntil: 0 };
    replace(next);
    return next;
  }
  const tries = (accounts().find((a) => a.id === account.id)?.tries ?? 0) + 1;
  replace({ ...account, tries: tries % MAX_TRIES, lockedUntil: tries >= MAX_TRIES ? Date.now() + LOCK_MS : 0 });
  throw new AuthError(message);
}

/** undefined: chưa hỏi máy chủ; null: chưa đăng nhập */
let me: Me | null | undefined;
let asking = false;
const KNOWN = "we-can-bid.known.v1";
function signedInAs(next: Me | null) {
  me = next;
  if (next) { localStorage.setItem(KNOWN, "1"); sessionStorage.removeItem(SESSION); localStorage.removeItem(SESSION); }
  emit();
}
function askServer() {
  if (asking) return;
  asking = true;
  fetchMe().then((found) => { asking = false; signedInAs(found); }, (error: unknown) => { asking = false; console.error("Chưa hỏi được phiên đăng nhập", error); setTimeout(() => { if (me === undefined) askServer(); }, 5000); });
}
/** Máy chủ báo phiên đã hết khi mở dữ liệu. */
export const sessionLost = () => { if (me) signedInAs(null); };
export const onServer = () => SERVER !== null && Boolean(me);
const remote = async <T,>(work: Promise<T>): Promise<T> => { try { return await work; } catch (error) { throw error instanceof ApiError ? new AuthError(error.message) : error; } };
let fresh: Me | null = null;

/** Tạo tài khoản nhưng chưa đăng nhập, để nơi gọi kịp chuẩn bị dữ liệu. */
export async function createAccount(input: { name: string; email: string; password: string; remember?: boolean }): Promise<string> {
  if (SERVER) { fresh = await remote(signUp({ name: input.name.trim(), email: input.email, password: input.password, remember: input.remember ?? false })); return fresh.id; }
  const email = cleanEmail(input.email);
  const name = input.name.trim();
  if (!name) throw new AuthError("Hãy nhập tên của bạn.");
  const made = await secret(input.password);
  const list = accounts();
  if (list.some((a) => a.email === email)) throw new AuthError("Email này đã có tài khoản trên trình duyệt này.");
  const id = crypto.randomUUID();
  saveAccounts([...list, { id, email, name, ...made, createdAt: new Date().toISOString(), tries: 0, lockedUntil: 0 }]);
  return id;
}
export async function logIn(email: string, password: string, remember: boolean): Promise<void> {
  if (SERVER) return signedInAs(await remote(signIn({ email, password, remember })));
  const wrong = "Email hoặc mật khẩu không đúng.";
  const account = accounts().find((a) => a.email === cleanEmail(email));
  if (!account) throw new AuthError(wrong);
  await verify(account, password, wrong);
  openSession(account.id, remember);
}
export function openSession(accountId: string, remember: boolean): void {
  if (fresh?.id === accountId) { const made = fresh; fresh = null; return signedInAs(made); }
  const value = JSON.stringify({ accountId, expires: Date.now() + REMEMBER_MS });
  localStorage.removeItem(SESSION);
  sessionStorage.removeItem(SESSION);
  (remember ? localStorage : sessionStorage).setItem(SESSION, value);
  emit();
}
export function logOut(): void {
  if (me) {
    // Chỉ rời màn hình khi máy chủ đã hủy phiên, kẻo người dùng tưởng đã thoát
    signOut().then(() => signedInAs(null), (error: unknown) => { console.error(error); window.alert("Chưa đăng xuất được. Kiểm tra mạng rồi thử lại."); });
    return;
  }
  sessionStorage.removeItem(SESSION);
  localStorage.removeItem(SESSION);
  emit();
}
const signedIn = (): StoredAccount => {
  const found = accounts().find((a) => a.id === currentAccount()?.id);
  if (!found) throw new AuthError("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
  return found;
};
export async function rename(name: string): Promise<void> {
  if (!name.trim()) throw new AuthError("Hãy nhập tên của bạn.");
  if (me) return signedInAs(await remote(patchMe({ name: name.trim() })));
  replace({ ...signedIn(), name: name.trim() });
  emit();
}
export async function changePassword(current: string, next: string): Promise<void> {
  if (me) { await remote(patchMe({ password: current, newPassword: next })); return; }
  const account = await verify(signedIn(), current, "Mật khẩu hiện tại không đúng.");
  replace({ ...account, ...(await secret(next)) });
}
/** Kiểm mật khẩu rồi xóa tài khoản. `clean` xóa dữ liệu của tài khoản đó. */
export async function deleteAccount(password: string, clean: () => void): Promise<void> {
  if (me) { await remote(removeMe(password)); return signedInAs(null); }
  const account = await verify(signedIn(), password, "Mật khẩu không đúng.");
  clean();
  saveAccounts(accounts().filter((a) => a.id !== account.id));
  logOut();
}

export function currentAccount(): Account | null | undefined {
  if (cached !== undefined) return cached;
  if (me) return (cached = { id: me.id, email: me.email, name: me.name, guest: false, role: me.role });
  cached = null;
  const session = parse(SessionSchema, sessionStorage.getItem(SESSION) ?? localStorage.getItem(SESSION));
  const guest = session?.accountId === GUEST && session.expires >= Date.now();
  if (guest) return (cached = { id: GUEST, email: "", name: "Khách", guest: true });
  if (SERVER) {
    if (me === null) return cached;
    askServer();
    return (cached = undefined);
  }
  if (!session || session.expires < Date.now()) return cached;
  const found = parse(z.array(AccountSchema), localStorage.getItem(ACCOUNTS))?.find((a) => a.id === session.accountId);
  return (cached = found ? { id: found.id, email: found.email, name: found.name, guest: false } : null);
}
export function onSession(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === SESSION || e.key === ACCOUNTS || e.key === null) emit(); };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); };
}
/** undefined khi chưa biết (dựng trên máy chủ), null khi chưa đăng nhập. */
export const useAccount = () => useSyncExternalStore<Account | null | undefined>(onSession, currentAccount, () => undefined);

const PRIVATE = ["/", "/tenders", "/tender", "/radar", "/import", "/vault", "/account", "/report", "/team", "/data"];
/** Đã từng tạo tài khoản trên trình duyệt này. */
export const hasAccounts = () => localStorage.getItem(SERVER ? KNOWN : ACCOUNTS) !== null;
export const isPrivate = (path: string) => PRIVATE.includes(path.split("?")[0]);
/** Chỉ quay lại các trang của app, không theo địa chỉ lạ gài trên đường dẫn. */
export const safeNext = (next: string | null) => (next && (isPrivate(next) || next === "/join") ? next : "/tenders");
