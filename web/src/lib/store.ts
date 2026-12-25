"use client";
import { useSyncExternalStore } from "react";
import { call, SERVER } from "./api/http";
import { todayIso } from "./dates";
import { needsReview } from "./evaluate";
import { DataSchema } from "./model";
import type { Data, Tender } from "./model";
import { recheck } from "./recheck";
import { SAMPLE_FILE, TRIAL_TENDER, emptyData, seed } from "./seed";
import { RemoteStore } from "./remote-store";
import { GUEST, currentAccount, onServer, onSession, openSession, sessionLost } from "./session";
import type { Account } from "./session";

const KEY = "we-can-bid.v1";
/** Khách dùng khóa gốc; mỗi tài khoản có ngăn riêng. */
const keyOf = (accountId: string) => (accountId === GUEST ? KEY : `${KEY}.${accountId}`);
const currentKey = () => { const a = currentAccount(); return a ? keyOf(a.id) : null; };
let snapshot: { key: string; data: Data } | null = null;
let saveError: string | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const fresh = (key: string) => (key === KEY ? seed(todayIso()) : emptyData());

let remote: { key: string; store: RemoteStore } | null = null;
/** Vai do máy chủ cấp thì không tự đổi được; chủ tài khoản được chọn vai để xem. */
export const fixedRole = (account: Account | null | undefined) => (account?.role && account.role !== "owner" ? account.role : null);
/** Mở ngăn trên máy chủ của tài khoản đang đăng nhập. */
function openRemote(key: string): RemoteStore {
  if (remote?.key === key) return remote.store;
  remote?.store.close();
  const store: RemoteStore = new RemoteStore({
    onLoad: (data) => { const role = fixedRole(currentAccount()) ?? snapshot?.data.role ?? "staff"; snapshot = { key, data: { ...(data ?? emptyData()), role } }; saveError = null; emit(); },
    onError: (message) => { saveError = message; emit(); },
    onLost: () => sessionLost(),
  });
  remote = { key, store };
  void store.load();
  return store;
}
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => { if (remote?.store.dirty) { void remote.store.flush(); e.preventDefault(); } });
  onSession(() => { if (remote && !onServer()) { remote.store.close(); remote = null; snapshot = null; saveError = null; } });
}
/** Lưu nốt thay đổi còn chờ, để máy chủ làm việc trên đúng bản đang thấy. */
export async function syncUp(): Promise<void> {
  if (!remote) return;
  await remote.store.flush();
  if (remote.store.dirty || saveError) throw new Error(saveError ?? "Thay đổi chưa được lưu.");
}
/** Tải lại sau khi máy chủ tự sửa dữ liệu. */
export const syncDown = async () => { await remote?.store.load(); };

function load(key: string): Data {
  const raw = localStorage.getItem(key);
  if (!raw) return fresh(key);
  try {
    return DataSchema.parse(JSON.parse(raw));
  } catch (error) {
    console.error("Dữ liệu đã lưu không đọc được", error);
    localStorage.setItem(`${key}.hong`, raw); // giữ lại để cứu, không ghi đè mất
    saveError = "Dữ liệu cũ không đọc được nên đã mở bản mới. Bản cũ vẫn được giữ trong trình duyệt.";
    return fresh(key);
  }
}

function commit(data: Data): void {
  const key = currentKey();
  if (!key) throw new Error("Chưa đăng nhập nên không lưu được.");
  snapshot = { key, data };
  if (onServer()) { openRemote(key).save(data); emit(); return; }
  try {
    localStorage.setItem(key, JSON.stringify(data));
    saveError = null;
  } catch (error) {
    console.error("Không lưu được", error);
    saveError = "Trình duyệt không lưu được thay đổi. Kiểm tra dung lượng hoặc chế độ ẩn danh.";
  }
  emit();
}

function read(): Data | null {
  const key = currentKey();
  if (!key) return null;
  if (snapshot?.key !== key) {
    if (onServer()) { openRemote(key); return null; }
    snapshot = { key, data: load(key) };
  }
  return snapshot.data;
}
const subscribe = (listener: () => void) => {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== currentKey()) return;
    snapshot = null;
    emit();
  };
  const offSession = onSession(listener);
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    offSession();
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};

const filesOf = (data: Data) => [...data.tenders.flatMap((t) => (t.fileId && t.fileId !== SAMPLE_FILE ? [t.fileId] : [])), ...[data.company, ...data.partners].flatMap((c) => c.docs.map((d) => d.fileId))];
/** Khách đã nhập dữ liệu của mình, không còn là dữ liệu mẫu nguyên bản. */
export const guestHasData = () => localStorage.getItem(KEY) !== null;
/** Ngăn dữ liệu ban đầu của tài khoản mới; có thể chuyển hẳn dữ liệu dùng thử sang. */
export async function prepareData(accountId: string, companyName: string, carry: boolean): Promise<void> {
  const base = carry ? load(KEY) : emptyData();
  const data = { ...base, company: { ...base.company, name: companyName } };
  if (SERVER) {
    const { uploadLocal } = await import("./pdf");
    if (carry) await uploadLocal(filesOf(data));
    // Lượt đọc của phiên khách không theo sang tài khoản mới, nên hỏi đáp các gói này chạy tại chỗ
    await call("/workspace", "PUT", { version: 0, data: { ...data, tenders: data.tenders.map((t) => ({ ...t, analysisId: null })) } });
  } else localStorage.setItem(keyOf(accountId), JSON.stringify(data));
  if (carry) localStorage.removeItem(KEY);
  snapshot = null;
}
/** Xóa dữ liệu của tài khoản đang mở, trả về các tệp PDF cần xóa theo. */
export function wipeData(): string[] {
  const key = currentKey();
  const data = read();
  const files = data ? filesOf(data) : [];
  if (key) localStorage.removeItem(key);
  snapshot = null;
  return files;
}

/** null khi dựng trên máy chủ hoặc chưa đăng nhập. */
export const useData = () => useSyncExternalStore(subscribe, read, () => null);
export const useSaveError = () => useSyncExternalStore(subscribe, () => saveError, () => null);

export const update = (change: (data: Data) => Data) => {
  const data = read();
  if (!data) throw new Error("Chưa đăng nhập nên không sửa được.");
  const changed = change(data), fixed = fixedRole(currentAccount());
  const next = fixed ? { ...changed, role: fixed } : changed;
  // Vai chỉ xem: chặn ở một chỗ. Máy chủ vẫn phải kiểm lại quyền, vì trình duyệt không đáng tin.
  if (data.role === "viewer" && next.role === "viewer") {
    saveError = "Bạn đang ở vai chỉ xem nên thay đổi này không được lưu.";
    emit();
    return;
  }
  commit(recheck(next));
};
export const updateTender = (id: string, change: (t: Tender) => Tender, note?: string) =>
  update((d) => ({ ...d, tenders: d.tenders.map((t) => {
    if (t.id !== id) return t;
    const next = change(t);
    return note ? { ...next, log: [...next.log, { at: new Date().toISOString(), text: note }] } : next;
  }) }));
/** Người dùng đã so câu trích với trang gốc; bỏ xác nhận thì tiêu chí về lại Chưa rõ. */
export const confirmSource = (tenderId: string, criterionId: string, ok: boolean) => updateTender(tenderId, (t) => ({ ...t, confirmedAt: ok ? t.confirmedAt : null, versions: t.versions.map((v, i) => (i < t.versions.length - 1 ? v
  : { ...v, criteria: v.criteria.map((c) => (c.id === criterionId && (ok ? needsReview(c) : c.review === "person") ? { ...c, review: ok ? "person" as const : "none" as const, reviewNote: c.reviewNote || "Cần đối chiếu lại." } : c)) })) }),
  ok ? "Đã đối chiếu một tiêu chí với trang gốc." : "Bỏ xác nhận câu gốc của một tiêu chí.");
export const startEmpty = () => commit({ ...emptyData(), company: { ...emptyData().company, name: currentAccount()?.guest ? "Công ty của tôi" : (read()?.company.name ?? "Công ty của tôi") } });
export const loadSample = () => commit(seed(todayIso()));
export const exportData = () => JSON.stringify(read(), null, 1);
/** Khôi phục từ tệp sao lưu; ném lỗi nếu tệp không đúng khuôn. */
export const importData = (raw: string) => commit(DataSchema.parse(JSON.parse(raw)));
/** Vào dùng thử, trả về trang nên mở: thẳng gói mẫu để có việc làm ngay. */
export function startTrial(): string {
  openSession(GUEST, false);
  return read()?.tenders.some((t) => t.id === TRIAL_TENDER) ? `/tender?id=${TRIAL_TENDER}` : "/tenders";
}
