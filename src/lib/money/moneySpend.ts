import { ME, normalizeName, reviewQueue, valueOf, type CategoryId, type Txn } from "@/lib/money/money";
import { addDays, balanceOf, keptRows, lastPaid, monthFlow, owedTo, partMonth, period, priceChanges, round, statementGaps, sum, unrecorded, usualBy, whyChanged, type Entry, type MoneyData, type PriceChange, type Source, type Unrecorded } from "@/lib/money/moneyNow";
import { stillFree } from "@/lib/money/moneyPlan";
import { daysInMonth, monthOf, recurringActiveIn, shiftMonth, termEnd } from "@/lib/money/savingsMath";

// Around the month's plan (moneyPlan): whether something fits in it, payments you make again and again, what keeps the
// numbers right, and what a month's days and categories say. Pure, like moneyNow.

// What an ordinary day costs: a usual month's share, else this month's own pace. Null when nothing says.
export function usualDay(data: MoneyData): number | null {
  const month = monthOf(data.today);
  const usual = usualBy(data, month, 31);
  if (usual) return usual.full / (sum(usual.months, daysInMonth) / usual.months.length);
  const days = Number(data.today.slice(8));
  const { daily } = monthFlow(data, month);
  return daily > 0 && days >= 3 ? daily / days : null;
}

// ---------------- Adding a payment ----------------

export type Repeat = { payee: string; amount: number; category: CategoryId; source: Txn["source"] };

// Payments you make again and again: the same amount to the same payee, twice or more in 60 days.
export function repeats(data: MoneyData, most = 3): Repeat[] {
  const since = addDays(data.today, -60);
  const seenBy = new Map<string, Repeat & { times: number }>();
  for (const m of [0, 1, 2]) {
    for (const { part, txn: t } of monthFlow(data, shiftMonth(monthOf(data.today), -m)).entries) {
      if (part !== "daily" || !t || t.date < since || t.kind !== "spend" || t.personId !== ME || t.unknown) continue;
      const name = normalizeName(t.payee);
      if (!name || name === "cash" || name === "payment") continue;
      const key = `${name}:${t.amount}`;
      const had = seenBy.get(key);
      seenBy.set(key, had ? { ...had, times: had.times + 1 } : { payee: t.payee, amount: t.amount, category: t.category, source: t.source, times: 1 });
    }
  }
  return [...seenBy.values()]
    .filter((r) => r.times > 1)
    .sort((a, b) => b.times - a.times || b.amount - a.amount)
    .slice(0, most)
    .map(({ times: _, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
}

export type Afford = {
  fits: boolean;
  plan: { after: number; saves: number | undefined } | null; // what the month's plan would have left; the goal it protects
  bank: { free: number; after: number } | null;
  later: { date: string; left: number } | null; // buy it next month: what that month would have left
  save: { each: number; months: number; due: string } | null; // or keep some of each month for it
};

const SAVE_AT_MOST = 12;

// Whether `amount` fits in what is left of this month, and if not, how it could.
export function afford(data: MoneyData, amount: number): Afford {
  const { plan: p, bank: b } = stillFree(data);
  const plan = p.left === null ? null : { after: round(p.left - amount), saves: p.goal };
  const bank = b.known ? { free: b.free, after: round(b.free - amount) } : null;
  const fits = (plan ? plan.after >= 0 : true) && (bank ? bank.after >= 0 : true) && !!(plan || bank);
  // An ordinary month after this one: what its plan leaves over once bills and daily life are paid.
  const next = shiftMonth(p.month, 1);
  const bills = sum(data.savings.recurring.filter((r) => r.kind === "expense" && recurringActiveIn(r, next)), (r) => r.amount);
  const daily = usualDay(data);
  const spare = daily === null || p.budget === null ? null : p.budget - bills - daily * daysInMonth(next);
  if (fits || amount <= 0 || spare === null || spare < 1) return { fits, plan, bank, later: null, save: null };
  const months = Math.max(2, Math.ceil(amount / spare));
  return {
    fits,
    plan,
    bank,
    later: spare >= amount ? { date: `${next}-01`, left: round(spare - amount) } : null,
    save: months <= SAVE_AT_MOST ? { each: Math.ceil(amount / months), months, due: shiftMonth(p.month, months) } : null,
  };
}

// ---------------- Catch up ----------------

export type CatchUp =
  | { id: "balance"; expected: number | null; days: number | null }
  | { id: "gap"; gap: Unrecorded }
  | { id: "payday" }
  | { id: `statement:${string}`; source: Source & { days: number } }
  | { id: "sort"; payees: number; total: number }
  | { id: `owed:${string}`; person: { id: string; name: string }; amount: number; since?: string };

// The few things that keep the numbers right, in the order worth doing them.
export function catchUp(data: MoneyData): CatchUp[] {
  const bank = balanceOf(data, "bank");
  const gap = unrecorded(data);
  const sort = reviewQueue(data.txns, data.settings.rules, data.settings.values);
  const paid = lastPaid(data.txns);
  return [
    ...(!bank || bank.daysOld >= 7 ? [{ id: "balance" as const, expected: bank?.value ?? null, days: bank?.daysOld ?? null }] : []),
    ...(gap && Math.abs(gap.missing) >= 100 ? [{ id: "gap" as const, gap }] : []),
    ...(!period(data).set ? [{ id: "payday" as const }] : []),
    ...statementGaps(data).map((source) => ({ id: `statement:${source.key}` as const, source })),
    ...(sort.length ? [{ id: "sort" as const, payees: sort.length, total: sum(sort, (i) => i.total) }] : []),
    ...owedTo(data).map(({ id, name, amount }) => ({ id: `owed:${id}` as const, person: { id, name }, amount, since: paid[id] })),
  ];
}

// ---------------- A month, day by day ----------------

export type DayBar = { date: string; amount: number; payees: string[] };

// Everyday spending on each day of a month, with who got the most of it first.
export function dayBars(data: MoneyData, month: string): DayBar[] {
  const days = Array.from({ length: daysInMonth(month) }, (_, n): DayBar & { by: Map<string, number> } => ({ date: `${month}-${String(n + 1).padStart(2, "0")}`, amount: 0, payees: [], by: new Map() }));
  for (const e of monthFlow(data, month).entries) {
    if (e.part !== "daily") continue;
    const d = days[Number(e.date.slice(8)) - 1];
    d.amount = round(d.amount + e.amount);
    d.by.set(e.payee, (d.by.get(e.payee) ?? 0) + e.amount);
  }
  return days.map(({ by, ...d }) => ({ ...d, payees: [...by].sort((a, b) => b[1] - a[1]).map(([name]) => name) }));
}

export type Change = { id: CategoryId; amount: number; usual: number; diff: number; why: string };

// Whether a change from usual is worth a word.
export const differs = (diff: number, usual: number) => Math.abs(diff) >= Math.max(200, usual * 0.08);

// Categories that are up or down on usual, the biggest change first.
export function whatChanged(data: MoneyData, month: string): Change[] {
  const now = monthOf(data.today);
  const flow = monthFlow(data, month);
  const usual = usualBy(data, month, month < now ? 31 : Number(data.today.slice(8)));
  if (!usual) return [];
  return (Object.keys({ ...flow.byCategory, ...usual.byCategory }) as CategoryId[])
    .map((id) => ({ id, amount: flow.byCategory[id] ?? 0, usual: usual.byCategory[id] ?? 0 }))
    .map((c) => ({ ...c, diff: round(c.amount - c.usual), why: whyChanged(flow, c.id, usual) }))
    .filter((c) => differs(c.diff, c.usual))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}

export type Watch = { id: string } & ({ kind: "price"; change: PriceChange } | { kind: "expense"; name: string; due: string; needs: number } | { kind: "fd"; name: string; date: string; holdingId: string } | { kind: "category"; category: CategoryId; diff: number });
export type MonthEnd = { month: string; saved: number | null; goal: number | undefined; spent: number; changed: Change[]; watch: Watch[] };

// A finished month in a few lines: what it left, what was different, and what the next one should look out for.
export function monthEnd(data: MoneyData, month: string): MonthEnd {
  const flow = monthFlow(data, month);
  const next = shiftMonth(month, 1);
  const changed = whatChanged(data, month);
  const up = changed.find((c) => c.diff > 0);
  const soon = shiftMonth(next, 1);
  const watch: Watch[] = [
    ...priceChanges(data, month).filter((c) => c.now > c.was).map((change) => ({ id: `price:${change.item.id}`, kind: "price" as const, change })),
    ...keptRows(data).filter((e) => e.due >= next && e.due <= soon && e.amount > e.keptNow).map((e) => ({ id: `expense:${e.id}`, kind: "expense" as const, name: e.name, due: e.due, needs: e.amount - e.keptNow })),
    ...data.savings.holdings.flatMap((h) => {
      const end = h.fd && !h.fd.autoRenew && !h.archivedMonth && !h.useAtEnd ? termEnd(h.fd, data.today, 0)?.date : undefined;
      return end && monthOf(end) >= next && monthOf(end) <= soon ? [{ id: `fd:${h.id}`, kind: "fd" as const, name: h.name, date: end, holdingId: h.id }] : [];
    }),
    ...(up ? [{ id: `category:${up.id}`, kind: "category" as const, category: up.id, diff: up.diff }] : []),
  ];
  return { month, saved: flow.income && !partMonth(data, month) ? round(flow.income - flow.spent) : null, goal: valueOf(data.settings, "goal"), spent: flow.spent, changed: changed.slice(0, 3), watch };
}
