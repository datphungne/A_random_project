import { evaluate } from "./evaluate";
import type { Data } from "./model";

export interface Report { total: number; ready: number; unlocked: number; submitted: number; won: number; lost: number; wonValue: number; stuck: number; reasons: { name: string; count: number }[] }
/** Mọi con số đếm từ dữ liệu đang có, không ước lượng. */
export function report(data: Data): Report {
  const rows = data.tenders.map((t) => ({ t, e: evaluate(data, t) }));
  const blockedAlone = (r: (typeof rows)[number]) => r.e.criteria.filter((c) => r.e.alone[c.id] === "blocked");
  const reasons = new Map<string, number>();
  for (const r of rows) for (const c of blockedAlone(r)) reasons.set(c.name, (reasons.get(c.name) ?? 0) + 1);
  const count = (test: (r: (typeof rows)[number]) => boolean) => rows.filter(test).length;
  return {
    total: rows.length, ready: count((r) => r.e.open), unlocked: count((r) => r.e.open && blockedAlone(r).length > 0), submitted: count((r) => r.t.submittedAt !== null),
    won: count((r) => r.t.result === "won"), lost: count((r) => r.t.result === "lost"), wonValue: rows.filter((r) => r.t.result === "won").reduce((s, r) => s + (r.t.price ?? r.t.value ?? 0), 0),
    stuck: count((r) => r.e.outcome === "blocked" && !r.e.routes.length),
    reasons: [...reasons].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count),
  };
}
