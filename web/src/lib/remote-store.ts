import { ApiError } from "./api/contract";
import { get, post } from "./api/http";
import { DataSchema } from "./model";
import type { Data } from "./model";
import { z } from "./zod";

const WorkspaceSchema = z.object({ version: z.number(), role: z.string(), data: DataSchema.nullable() });
const SavedSchema = z.object({ version: z.number() });
const PAUSE_MS = 500, RETRY_MS = 5000;

interface Hooks { onLoad: (data: Data | null) => void; onError: (message: string | null) => void; /** Phiên đã hết khi mở dữ liệu */ onLost: () => void }
/** Giữ một ngăn dữ liệu khớp với máy chủ: gom các lần sửa liền nhau, gửi lần lượt từng lần một. */
export class RemoteStore {
  private version = 0;
  private waiting: Data | null = null;
  private sending: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closed = false;
  constructor(private hooks: Hooks, private pause = PAUSE_MS, private retry = RETRY_MS) {}

  async load(): Promise<void> {
    try {
      const found = await get("/workspace", WorkspaceSchema);
      if (this.closed) return;
      this.version = found.version;
      this.hooks.onLoad(found.data);
    } catch (error) {
      if (this.closed) return;
      if (error instanceof ApiError && error.status === 401) return this.hooks.onLost();
      this.hooks.onError(error instanceof ApiError ? error.message : "Không tải được dữ liệu.");
      this.timer = setTimeout(() => void this.load(), this.retry);
    }
  }
  save(data: Data): void {
    this.waiting = data;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.pause);
  }
  get dirty(): boolean { return this.waiting !== null || this.sending !== null; }
  /** Gửi ngay phần còn chờ. Xong hàm này mà dirty vẫn true là chưa lưu được. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    while (this.sending) await this.sending;
    if (!this.waiting || this.closed) return;
    const data = this.waiting;
    this.waiting = null;
    this.sending = this.push(data).finally(() => { this.sending = null; });
    await this.sending;
  }
  private async push(data: Data): Promise<void> {
    try {
      this.version = (await post("/workspace", { version: this.version, data }, SavedSchema, "PUT")).version;
      if (!this.closed) this.hooks.onError(null);
    } catch (error) {
      if (this.closed) return;
      const status = error instanceof ApiError ? error.status : undefined, message = error instanceof ApiError ? error.message : "Không lưu được thay đổi.";
      if (status && status < 500 && status !== 429 && status !== 401) {
        // Máy chủ từ chối hẳn: gửi lại cũng vậy, nên quay về bản đang có trên máy chủ
        this.waiting = null;
        await this.load();
        if (!this.closed) this.hooks.onError(status === 409 ? "Người khác vừa sửa dữ liệu nên đã tải bản mới nhất. Thay đổi cuối của bạn chưa được lưu, hãy làm lại." : `${message} Thay đổi này chưa được lưu.`);
        return;
      }
      this.waiting ??= data;
      this.hooks.onError(status === 401 ? "Phiên đăng nhập đã hết. Hãy đăng nhập lại ở một tab mới, thay đổi ở đây sẽ tự được lưu." : `${message} Thay đổi chưa được lưu, đang thử lại.`);
      this.timer = setTimeout(() => void this.flush(), this.retry);
    }
  }
  close(): void { this.closed = true; clearTimeout(this.timer); }
}
