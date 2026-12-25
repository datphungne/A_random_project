import { readFileSync } from "node:fs";
import { beforeAll, expect, test } from "vitest";
import cases from "./parity.json";
import dates from "./dates.json";
import { askDates } from "../src/lib/dates";
import { compareVersions, extract, quoteMatches } from "../src/lib/extract";
import type { Extraction } from "../src/lib/extract";
import { seed } from "../src/lib/seed";
import { findRoutes, jointRange, score } from "../src/lib/unlock";
import type { Company, Rule, Status } from "../src/lib/unlock";

const LABEL: Record<Status, string> = { met: "Đạt", blocked: "Vướng", unclear: "Chưa rõ" };
const label = (s: Record<string, Status>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, LABEL[v]]));
const PY_RULES = JSON.parse(readFileSync("../prototype/rules_phan_mem.json", "utf8")) as Rule[];

test("chấm và tìm đường gỡ khớp bản Python, 400 ca, 1 và 2 đối tác", () => {
  for (const c of cases) {
    const [a, b, d] = [c.a, c.b, c.c] as unknown as Company[];
    const s = c.share / 100;
    const names = (r: ReturnType<typeof findRoutes>) => r.routes.map((x) => x.actions.map((y) => `${y.kind}:${y.target}`).sort());
    expect(label(score(PY_RULES, [a]))).toEqual(c.alone);
    expect(label(score(PY_RULES, [a, b], [s, 1 - s]))).toEqual(c.joint);
    expect(jointRange(PY_RULES, a, b)).toEqual(c.range);
    expect(names(findRoutes(PY_RULES, a, [{ id: "B", company: b }]))).toEqual(c.routes);
    expect(names(findRoutes(PY_RULES, a, [{ id: "B", company: b }, { id: "C", company: d }]))).toEqual(c.routes2);
  }
});

test("mốc hỏi khớp bản Python, 60 ngày", () => {
  for (const [closing, value, recommended, last] of dates as [string, number, string, string][]) {
    expect(askDates(closing, value)).toEqual({ recommended, last });
  }
});

let pages: string[] = [];
let found: Extraction;
beforeAll(async () => {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdf.getDocument({ data: new Uint8Array(readFileSync("public/ho-so-mau.pdf")) }).promise;
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : "") : "")).join(""));
  }
  found = extract(pages);
}, 30_000);

test("trích đúng 6/6 tiêu chí từ PDF thật 171 trang", () => {
  expect(pages).toHaveLength(171);
  const expected = PY_RULES as (Rule & { page: number })[];
  expect(found.criteria.map((c) => [c.field, c.op, c.value, c.jv, c.page])).toEqual(expected.map((r) => [r.field, r.op, r.value, r.jv, r.page]));
  expect(found.kind).toBe("goods");
  expect(found.name).toMatch(/^Gia hạn bản quyền phần mềm/);
  const contract = found.criteria.find((c) => c.field === "largest_similar_contract");
  expect(contract?.nature).toBe("cung cấp phần mềm hoặc bản quyền phần mềm");
  expect(contract?.sinceYear).toBe(2022);
});

test("mọi câu trích khớp nguyên văn đúng trang; trang sai thì không khớp", () => {
  for (const c of found.criteria) {
    expect(quoteMatches(pages, c.page, c.quote)).toBe(true);
    expect(quoteMatches(pages, 10, c.quote)).toBe(false);
  }
});

test("bản scan không có chữ được báo, không đoán tiêu chí", () => {
  const scan = extract(["", "  ", "3"]);
  expect(scan.scannedPages).toEqual([1, 2, 3]);
  expect(scan.criteria).toEqual([]);
});

test("so phiên bản chỉ ra đúng dòng đã đổi", () => {
  const amended = extract(pages.map((p) => p.replace(/(?<![.\d])900\.000\.000/, "600.000.000")));
  const changes = compareVersions(found.criteria, amended.criteria);
  expect(changes.filter((c) => c.kind !== "same").map((c) => [c.kind, c.after?.field, c.after?.value])).toEqual([["changed", "largest_similar_contract", 600_000_000]]);
  expect(compareVersions(found.criteria, found.criteria.slice(1))).toContainEqual({ kind: "removed", before: found.criteria[0] });
});

test("câu còn sót có yêu cầu nhân sự ở trang 63, không có trong bảng năng lực", () => {
  expect(found.leftovers.some((l) => l.page === 63 && /NHÂN VIÊN KỸ THUẬT/.test(l.text))).toBe(true);
  expect(found.leftovers.length).toBeLessThan(12);
});

test("nạp lại đúng hồ sơ mẫu thì không báo tiêu chí nào đã đổi", () => {
  const sample = seed("2026-12-24").tenders[0].versions[0].criteria;
  expect(compareVersions(sample, found.criteria).filter((c) => c.kind !== "same").map((c) => c.after?.quote ?? c.before?.quote)).toEqual([]);
});
