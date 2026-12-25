import { planAnswer } from "../assistant";
import type { z } from "../zod";
import { ApiError, AnalysisSchema, AnswerSchema, JobSchema, LeadsSchema } from "./contract";
import type { Api } from "./contract";
import { json, parse, send } from "./http";

const POLL_MS = 1500;
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(new DOMException("Đã dừng", "AbortError")); };
  const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
  if (signal?.aborted) stop(); else signal?.addEventListener("abort", stop, { once: true });
});

interface Options { pollMs?: number; askHere?: Api["ask"]; /** Khách dùng thử: chưa có phiên thì tự mở phiên khách */ isGuest?: () => boolean }
/** Nối với FastAPI theo web/API.md. Mọi phản hồi đều được kiểm khuôn trước khi dùng. */
export function serverApi(base: string, { pollMs = POLL_MS, askHere, isGuest = () => true }: Options = {}): Api {
  const root = base.replace(/\/+$/, "");
  async function call<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
    const once = async () => parse(await send(`${root}${path}`, init, signal), schema);
    try { return await once(); } catch (error) {
      if (!(error instanceof ApiError && error.status === 401 && isGuest())) throw error;
      await send(`${root}/v1/sessions/guest`, { method: "POST" }, signal);
      return once();
    }
  }
  return {
    mode: "server",
    async analyze(file, onProgress, signal) {
      const body = new FormData();
      body.append("file", file, "ho-so.pdf");
      let job = await call("/v1/analyses", JobSchema, { method: "POST", body }, signal);
      while (job.state === "running") {
        onProgress({ stage: job.stage, done: job.done, total: job.total });
        await wait(pollMs, signal);
        job = await call(`/v1/analyses/${encodeURIComponent(job.id)}`, JobSchema, {}, signal);
      }
      if (job.state === "failed" || !job.result) throw new ApiError(job.error ?? "Không đọc được hồ sơ này.");
      // Máy chủ quên trạng thái kiểm chéo thì coi là chưa xác nhận, không mặc nhiên cho Đạt
      const result = AnalysisSchema.parse(job.result);
      return { ...result, analysisId: job.id, criteria: result.criteria.map((c) => ({ ...c, review: c.review ?? "none" as const })) };
    },
    ask: async (data, tender, question, signal) => planAnswer(data, tender, question)
      ?? (!tender.analysisId && askHere ? askHere(data, tender, question, signal) : call(`/v1/analyses/${encodeURIComponent(tender.analysisId ?? "")}/questions`, AnswerSchema, json("POST", { question }), signal)),
    leads: (signal) => call("/v1/leads", LeadsSchema, {}, signal),
  };
}
