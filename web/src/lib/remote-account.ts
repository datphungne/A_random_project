import { ApiError } from "./api/contract";
import { call, get, post } from "./api/http";
import { z } from "./zod";

/** Tài khoản trên máy chủ. owner làm được mọi việc nên tự chọn vai đang xem. */
const MeSchema = z.object({ id: z.string(), email: z.string(), name: z.string(), guest: z.boolean(), workspaceId: z.string(), role: z.enum(["owner", "director", "staff", "viewer"]) });
export type Me = z.infer<typeof MeSchema>;
/** null khi chưa đăng nhập. */
export const fetchMe = async (): Promise<Me | null> => {
  try { const me = await get("/me", MeSchema); return me.guest ? null : me; } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
};
export const signUp = (body: { name: string; email: string; password: string; remember: boolean }) => post("/accounts", body, MeSchema);
export const signIn = (body: { email: string; password: string; remember: boolean }) => post("/sessions", body, MeSchema);
export const patchMe = (body: { name?: string; password?: string; newPassword?: string }) => post("/me", body, MeSchema, "PATCH");
export const removeMe = (password: string) => call("/me", "DELETE", { password });
export const signOut = () => call("/sessions/current", "DELETE");
