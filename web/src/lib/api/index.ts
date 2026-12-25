import { currentAccount } from "../session";
import { browserApi } from "./browser";
import { SERVER } from "./http";
import { serverApi } from "./server";

/** Đặt NEXT_PUBLIC_API_URL là chuyển sang máy chủ, màn hình không phải sửa. */
export const api = SERVER ? serverApi(SERVER, { askHere: browserApi.ask, isGuest: () => currentAccount()?.guest ?? true }) : browserApi;
export { ApiError, STAGES } from "./contract";
export type { Analysis, Answer, Progress, Stage } from "./contract";
