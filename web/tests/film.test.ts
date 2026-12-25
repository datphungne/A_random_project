import { expect, it } from "vitest";
import { filmMode } from "../src/lib/film";

const memory = () => {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
};

it("chế độ quay chỉ bật khi được yêu cầu, giữ khi sang trang khác và tắt được", () => {
  const store = memory();
  expect(filmMode("", store)).toBe(false);
  expect(filmMode("?quay=1", store)).toBe(true);
  expect(filmMode("?id=phan-mem", store)).toBe(true);
  expect(filmMode("?quay=0", store)).toBe(false);
  expect(filmMode("", store)).toBe(false);
});
