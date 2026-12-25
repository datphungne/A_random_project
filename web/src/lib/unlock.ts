// Bản TypeScript của prototype/unlock.py. Không gọi AI, không gọi mạng.
export type Status = "met" | "blocked" | "unclear";
export type Fact = boolean | number | string[];

export interface Rule {
  id: string;
  field: string;
  op: "true" | ">=" | ">" | "in";
  value: Fact;
  /** total: cộng cả liên danh; each: từng bên; each_share: từng bên theo phần việc */
  jv: "total" | "each" | "each_share";
  canAsk?: boolean;
}

export interface Company {
  facts: Record<string, Fact>;
  unverified: string[];
}

export interface Partner {
  id: string;
  company: Company;
}

export interface RouteAction {
  kind: "verify" | "clarify" | "joint_venture";
  target: string;
}

export interface Route {
  actions: RouteAction[];
  range: [number, number] | null;
}

export type Scores = Record<string, Status>;

const PRIORITY: Record<RouteAction["kind"], number> = { verify: 0, clarify: 1, joint_venture: 2 };
const MAX_UNMET = 8;
const SHARES = Array.from({ length: 99 }, (_, i) => i + 1);

function factOf(company: Company, field: string): Fact | undefined {
  return company.unverified.includes(field) ? undefined : company.facts[field];
}

function check(rule: Rule, actual: Fact | undefined, share = 1): Status {
  if (actual === undefined) return "unclear";
  switch (rule.op) {
    case "true":
      return actual === true ? "met" : "blocked";
    case ">=":
      return (actual as number) >= (rule.value as number) * share ? "met" : "blocked";
    case ">":
      return (actual as number) > (rule.value as number) ? "met" : "blocked";
    case "in":
      return (actual as string[]).some((v) => (rule.value as string[]).includes(v)) ? "met" : "blocked";
  }
}

export function scoreRule(rule: Rule, members: Company[], shares: number[]): Status {
  const values = members.map((m) => factOf(m, rule.field));
  if (rule.jv === "total" && rule.op === ">=") {
    const known = values.reduce<number>((sum, v) => sum + ((v as number | undefined) ?? 0), 0);
    if (known >= (rule.value as number)) return "met";
    return values.includes(undefined) ? "unclear" : "blocked";
  }
  const states = values.map((v, i) => check(rule, v, rule.jv === "each_share" ? shares[i] : 1));
  if (rule.jv === "total") return states.includes("met") ? "met" : states.includes("unclear") ? "unclear" : "blocked";
  return states.includes("blocked") ? "blocked" : states.includes("unclear") ? "unclear" : "met";
}

export function score(rules: Rule[], members: Company[], shares: number[] = [1]): Scores {
  if (members.length !== shares.length || Math.abs(shares.reduce((a, b) => a + b, 0) - 1) > 1e-9) {
    throw new Error("Shares must match the members and add up to 100%");
  }
  return Object.fromEntries(rules.map((r) => [r.id, scoreRule(r, members, shares)]));
}

export const isAllMet = (scores: Scores) => Object.values(scores).every((s) => s === "met");

/** Khoảng phần việc (%) của nhà thầu chính để liên danh không còn tiêu chí Vướng. */
export function jointRange(rules: Rule[], lead: Company, partner: Company): [number, number] | null {
  const ok = SHARES.filter((p) =>
    rules.every((r) => scoreRule(r, [lead, partner], [p / 100, 1 - p / 100]) !== "blocked"),
  );
  return ok.length ? [ok[0], ok[ok.length - 1]] : null;
}

function* combinations<T>(pool: T[], size: number, start = 0): Generator<T[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let i = start; i <= pool.length - size; i++) {
    for (const rest of combinations(pool, size - 1, i + 1)) yield [pool[i], ...rest];
  }
}

function tryRoute(rules: Rule[], lead: Company, partners: Partner[], actions: RouteAction[]): Route | null {
  const targets = (kind: RouteAction["kind"]) => actions.filter((a) => a.kind === kind).map((a) => a.target);
  const active = rules.filter((r) => !targets("clarify").includes(r.id));
  const joined = targets("joint_venture");
  if (joined.length > 1) return null;
  const joint = partners.find((p) => p.id === joined[0])?.company ?? null;
  const range = joint ? jointRange(active, lead, joint) : null;
  if (joint && !range) return null;
  const share = range ? range[1] / 100 : 1;
  const scores = joint ? score(active, [lead, joint], [share, 1 - share]) : score(active, [lead]);
  const verified = targets("verify");
  const done = Object.entries(scores).every(([id, s]) => s === "met" || (s === "unclear" && verified.includes(id)));
  return done ? { actions, range } : null;
}

/** Thử mọi tổ hợp 1, 2, 3... hành động và dừng ở số hành động nhỏ nhất. */
export function findRoutes(rules: Rule[], lead: Company, partners: Partner[]): { routes: Route[]; tried: number } {
  const scores = score(rules, [lead]);
  const unmet = rules.filter((r) => scores[r.id] !== "met");
  if (unmet.length === 0 || unmet.length > MAX_UNMET) return { routes: [], tried: 0 };
  const pool: RouteAction[] = [
    ...rules.filter((r) => scores[r.id] === "unclear").map((r) => ({ kind: "verify" as const, target: r.id })),
    ...unmet.filter((r) => scores[r.id] === "blocked" && r.canAsk).map((r) => ({ kind: "clarify" as const, target: r.id })),
    ...partners.map((p) => ({ kind: "joint_venture" as const, target: p.id })),
  ];
  const cost = (route: Route) => route.actions.reduce((sum, a) => sum + PRIORITY[a.kind], 0);
  let tried = 0;
  for (let size = 1; size <= pool.length; size++) {
    const routes: Route[] = [];
    for (const combo of combinations(pool, size)) {
      tried += 1;
      const route = tryRoute(rules, lead, partners, combo);
      if (route) routes.push(route);
    }
    if (routes.length) return { routes: routes.sort((a, b) => cost(a) - cost(b)), tried };
  }
  return { routes: [], tried };
}
