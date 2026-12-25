import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { bundle } from "../scripts/build-rules.mjs";

test("bộ quy tắc của máy chủ là bản mới nhất. Nếu lỗi: npm run build:rules", async () => {
  const fresh = (await bundle(false)).outputFiles![0].text;
  expect(readFileSync("../backend/rules/rules.mjs", "utf8") === fresh).toBe(true);
});
