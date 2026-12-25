import type { z } from "../zod";
import { ApiError } from "./contract";

const TIMEOUT_MS = 30_000;
const MESSAGE: Record<number, string> = { 401: "Phiên đăng nhập đã hết. Hãy đăng nhập lại.", 402: "Hết lượt phân tích.", 403: "Bạn không có quyền làm việc này.", 404: "Không tìm thấy dữ liệu trên máy chủ.", 413: "Tệp quá lớn.", 422: "Dữ liệu gửi lên chưa hợp lệ.", 429: "Đang có nhiều yêu cầu. Thử lại sau ít phút." };
export const SERVER = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || null;
export const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });

/** Gọi máy chủ, đổi mọi lỗi thành câu đọc được. */
export async function send(url: string, init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  const limit = AbortSignal.timeout(init.body instanceof FormData ? TIMEOUT_MS * 10 : TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, { credentials: "include", ...init, signal: signal ? AbortSignal.any([signal, limit]) : limit });
  } catch (error) {
    if (signal?.aborted) throw error;
    console.error(error);
    throw new ApiError("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.");
  }
  if (response.ok) return response;
  const detail = ((await response.json().catch(() => null)) as { detail?: unknown } | null)?.detail;
  throw new ApiError((response.status < 500 || response.status === 503) && typeof detail === "string" ? detail : MESSAGE[response.status] ?? `Máy chủ gặp lỗi (${response.status}). Thử lại sau.`, response.status);
}
export async function parse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) { console.error(parsed.error); throw new ApiError("Máy chủ trả dữ liệu sai khuôn."); }
  return parsed.data;
}
const at = (path: string) => { if (!SERVER) throw new ApiError("Bản này chưa nối máy chủ."); return `${SERVER}/v1${path}`; };
export const get = async <T>(path: string, schema: z.ZodType<T>) => parse(await send(at(path)), schema);
export const post = async <T>(path: string, body: unknown, schema: z.ZodType<T>, method = "POST") => parse(await send(at(path), json(method, body)), schema);
export const call = (path: string, method: string, body?: unknown) => send(at(path), json(method, body));
export const raw = (path: string, init?: RequestInit) => send(at(path), init);
