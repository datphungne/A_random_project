"use client";
import { answer } from "../assistant";
import { extract } from "../extract";
import { pagesOf, readPages } from "../pdf";
import { confirmByRule } from "./check";
import type { Api } from "./contract";

const stopIf = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException("Đã dừng", "AbortError"); };

/** Chạy hết trong trình duyệt, không AI. Dùng khi chưa đặt NEXT_PUBLIC_API_URL. */
export const browserApi: Api = {
  mode: "browser",
  async analyze(file, onProgress, signal) {
    const pages = await readPages(file, (done, total) => { stopIf(signal); onProgress({ stage: "read", done, total }); });
    onProgress({ stage: "extract", done: 0, total: 1 });
    const found = extract(pages);
    const total = found.criteria.length;
    onProgress({ stage: "confirm", done: 0, total });
    const criteria = confirmByRule(pages, found.criteria);
    onProgress({ stage: "match", done: total, total });
    stopIf(signal);
    return { ...found, pages, criteria, analysisId: null, checker: "Quy tắc" };
  },
  ask: async (data, tender, question) => answer(data, tender, tender.fileId ? await pagesOf(tender.fileId) : [], question),
  leads: async () => null,
};
