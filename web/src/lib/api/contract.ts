import type { Criterion, Extraction, TenderKind } from "../extract";
import { CriterionSchema, LeadSchema, SourceSchema } from "../model";
import type { Data, Source, StoredLead, Tender } from "../model";
import { z } from "../zod";

/** Các bước đọc một hồ sơ, đúng thứ tự đường ống trên máy chủ. */
export const STAGES = ["read", "extract", "confirm", "match"] as const;
export type Stage = (typeof STAGES)[number];
export interface Progress { stage: Stage; done: number; total: number }
export type Analysis = Extraction & { pages: string[]; analysisId: string | null; checker: string };
export interface Answer { text: string; sources: Source[] }
/** Lỗi có thể đưa thẳng cho người dùng đọc. */
export class ApiError extends Error { constructor(message: string, readonly status?: number) { super(message); } }

export interface Api {
  mode: "browser" | "server";
  analyze(file: Blob, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<Analysis>;
  ask(data: Data, tender: Tender, question: string, signal?: AbortSignal): Promise<Answer>;
  /** null khi không có nguồn tin nào ngoài tin mẫu hoặc tệp người dùng nhập. */
  leads(signal?: AbortSignal): Promise<StoredLead[] | null>;
}

const KINDS = ["goods", "works", "non_consulting", "consulting", "unknown"] as const satisfies readonly TenderKind[];
export const AnalysisSchema = z.object({
  name: z.string().nullable(), kind: z.enum(KINDS), pages: z.array(z.string()), criteria: z.array(CriterionSchema),
  leftovers: z.array(SourceSchema), scannedPages: z.array(z.number()),
  /** Ai làm bước kiểm chéo, do nơi chạy tự khai để màn hình ghi đúng tên. */
  checker: z.string().default("Hệ thống"),
});
export const JobSchema = z.object({
  id: z.string(), state: z.enum(["running", "done", "failed"]), stage: z.enum(STAGES), done: z.number(), total: z.number(),
  error: z.string().nullable().default(null), result: AnalysisSchema.nullable().default(null),
});
export const AnswerSchema = z.object({ text: z.string(), sources: z.array(SourceSchema) });
export const LeadsSchema = z.array(LeadSchema);
export type { Criterion };
