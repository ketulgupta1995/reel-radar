import { ME, entryOf, normalizeName, reviewQueue, unnamed, valueOf, type CategoryId, type Txn } from "@/lib/money/money";
import { addDays, keptRows, monthFlow, monthGaps, partMonth, period, priceChanges, round, salaryMonth, sum, unrecorded, usualBy, type Entry, type MoneyData, type PriceChange, type Unrecorded } from "@/lib/money/moneyNow";
import { FAMILY, monthPlan, stillFree, whoOf } from "@/lib/money/moneyPlan";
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
      if (unnamed(t)) continue;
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

export type CatchUp = { id: "gap"; gap: Unrecorded } | { id: "payday" } | { id: "sort"; payees: number; total: number };

// The few things only you can answer that keep the numbers right, in the order worth doing them.
export function catchUp(data: MoneyData): CatchUp[] {
  const gap = unrecorded(data);
  const sort = reviewQueue(data.txns, data.settings.rules, data.settings.values);
  return [
    ...(gap && Math.abs(gap.missing) >= 100 ? [{ id: "gap" as const, gap }] : []),
    ...(!period(data).set ? [{ id: "payday" as const }] : []),
    ...(sort.length ? [{ id: "sort" as const, payees: sort.length, total: sum(sort, (i) => i.total) }] : []),
  ];
}

// ---------------- A month, day by day ----------------

export type DayBar = { date: string; amount: number; categories: CategoryId[] };

// Everyday spending on each day of a month, with what took the most of it first.
export function dayBars(data: MoneyData, month: string, who = ALL): DayBar[] {
  const days = Array.from({ length: daysInMonth(month) }, (_, n): DayBar & { by: Map<CategoryId, number> } => ({ date: `${month}-${String(n + 1).padStart(2, "0")}`, amount: 0, categories: [], by: new Map() }));
  for (const e of entriesFor(data, month, who)) {
    if (e.part !== "daily") continue;
    const d = days[Number(e.date.slice(8)) - 1];
    d.amount = round(d.amount + e.amount);
    d.by.set(e.category, (d.by.get(e.category) ?? 0) + e.amount);
  }
  return days.map(({ by, ...d }) => ({ ...d, categories: [...by].sort((a, b) => b[1] - a[1]).map(([id]) => id) }));
}

// ---------------- Month by month ----------------

// salary: what came for the month, else the usual one (`guessed`). spent: as on the month's own page, so what left the bank
// without a record is in it, and in `regular`. part: some of the month was never imported.
export type MonthBar = { month: string; salary: number; guessed: boolean; other: number; income: number; regular: number; oneOff: number; spent: number; left: number; part: boolean };

// The `most` months up to this one, or up to `month` when that is further back, from the first that has anything recorded.
export function monthBars(data: MoneyData, month: string, most: number): MonthBar[] {
  const now = monthOf(data.today);
  const last = month > shiftMonth(now, -most) ? now : month;
  const months = Array.from({ length: most }, (_, i) => shiftMonth(last, i + 1 - most));
  const has = (m: string) => entryOf(data.settings, `salary:${m}`) !== undefined || monthPlan(data, m).spent !== 0 || data.txns.some((t) => t.kind === "income" && t.personId === ME && monthOf(t.date) === m);
  const first = months.findIndex(has);
  return (first < 0 ? [] : months.slice(first)).map((m) => {
    const { income, oneOffs } = monthFlow(data, m);
    const { salary, spent } = monthPlan(data, m);
    const guessed = salary > 0 && entryOf(data.settings, `salary:${m}`) === undefined && !data.txns.some((t) => salaryMonth(data.settings, t) === m);
    return { month: m, salary, guessed, other: round(income - salary), income, regular: round(spent - oneOffs), oneOff: oneOffs, spent, left: round(income - spent), part: partMonth(data, m) || monthGaps(data, m).length > 0 };
  });
}

// What an average month of these brings in, costs and leaves; only finished months with everything in them. Null under two.
export function averageMonth(bars: MonthBar[], now: string): { months: string[]; income: number; spent: number; left: number; guessed: string[] } | null {
  const whole = bars.filter((b) => b.month < now && !b.part);
  if (whole.length < 2) return null;
  const of = (key: "income" | "spent" | "left") => round(sum(whole, (b) => b[key]) / whole.length);
  return { months: whole.map((b) => b.month), income: of("income"), spent: of("spent"), left: of("left"), guessed: whole.filter((b) => b.guessed).map((b) => b.month) };
}

// ---------------- Against the month before ----------------

// `who`: ALL, or what whoOf (moneyPlan) says: FAMILY, a member, ME. FAMILY here takes in its members.
export const ALL = "all";
const isFor = (data: MoneyData, who: string) => (e: Entry) => {
  if (who === ALL) return true;
  if (e.txn?.unknown && e.txn.home === undefined) return false; // nobody said for whom
  const w = whoOf(data, e.txn ?? e);
  return w === who || (who === FAMILY && w !== ME);
};
export const entriesFor = (data: MoneyData, month: string, who: string): Entry[] => monthFlow(data, month).entries.filter(isFor(data, who));

export type Base = { kind: "last" | "usual"; months: string[]; day: number }; // what a month is held against, up to this day of it

// The same days of the month before; once there are three whole months, their average. Null when the month before has nothing to
// compare with. A month counts when it isn't from before Start fresh and its statements reach that day.
export function baseOf(data: MoneyData, month: string): Base | null {
  const day = month < monthOf(data.today) ? 31 : Number(data.today.slice(8));
  const whole = (m: string) => !partMonth(data, m) && monthFlow(data, m).entries.length > 0 && monthGaps(data, m).every((s) => (s.months.get(m)?.day ?? 0) >= Math.min(day, daysInMonth(m)));
  const months = [1, 2, 3].map((n) => shiftMonth(month, -n));
  if (months.every(whole)) return { kind: "usual", months, day };
  return whole(months[0]) ? { kind: "last", months: [months[0]], day } : null;
}

export type Change = { id: CategoryId; amount: number; usual: number; diff: number; more: number; who: string | null }; // more: payments over (or under) the base; who: whom most of the change was for, when it was for several

// Whether a change from usual is worth a word.
export const differs = (diff: number, usual: number) => Math.abs(diff) >= Math.max(200, usual * 0.08);

type Tally = { amount: number; usual: number; count: number; usualCount: number; by: Map<string, number> };

// A month against its base, one-offs left out of both: the whole difference, every category, and
// the ones that clearly differ, the biggest difference first. This is the one "usual" the pages show.
export function compared(data: MoneyData, month: string, who = ALL): { base: Base; diff: number; all: Change[]; changed: Change[] } | null {
  const base = baseOf(data, month);
  if (!base) return null;
  const rows = new Map<CategoryId, Tally>();
  const add = (m: string, part: number) => {
    for (const e of entriesFor(data, m, who)) {
      if (e.part === "oneOff" || (part < 0 && Number(e.date.slice(8)) > base.day)) continue;
      const r = rows.get(e.category) ?? { amount: 0, usual: 0, count: 0, usualCount: 0, by: new Map() };
      const w = whoOf(data, e.txn ?? e);
      if (part > 0) { r.amount += e.amount; r.count += 1; } else { r.usual -= e.amount * part; r.usualCount -= part; }
      r.by.set(w, (r.by.get(w) ?? 0) + e.amount * part);
      rows.set(e.category, r);
    }
  };
  add(month, 1);
  for (const m of base.months) add(m, -1 / base.months.length);
  const all = [...rows].map(([id, r]): Change => {
    const diff = round(r.amount - r.usual);
    const most = [...r.by].sort((a, b) => (diff > 0 ? b[1] - a[1] : a[1] - b[1]))[0];
    return { id, amount: round(r.amount), usual: round(r.usual), diff, more: r.count - Math.round(r.usualCount), who: r.by.size > 1 ? most[0] : null };
  }).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  return { base, diff: round(sum(all, (c) => c.diff)), all, changed: all.filter((c) => differs(c.diff, c.usual)) };
}
export const whatChanged = (data: MoneyData, month: string): Change[] => compared(data, month)?.changed ?? [];

export type PayeeRow = { payee: string; key: string; count: number; amount: number; usual: number; usualCount: number };

// Who a category's money went to in a month, biggest first, against what each got in the month's base. One-offs are left out.
export function payeesFor(data: MoneyData, month: string, category: CategoryId, who = ALL): PayeeRow[] {
  const base = baseOf(data, month);
  const rows = new Map<string, PayeeRow>();
  const regular = (m: string) => entriesFor(data, m, who).filter((e) => e.category === category && e.part !== "oneOff");
  for (const e of regular(month)) {
    const key = normalizeName(e.payee);
    const r = rows.get(key) ?? { payee: e.payee, key, count: 0, amount: 0, usual: 0, usualCount: 0 };
    rows.set(key, { ...r, count: r.count + 1, amount: round(r.amount + e.amount) });
  }
  for (const m of base?.months ?? []) {
    for (const e of regular(m)) {
      const r = rows.get(normalizeName(e.payee));
      if (!r || Number(e.date.slice(8)) > base!.day) continue;
      r.usual += e.amount / base!.months.length;
      r.usualCount += 1 / base!.months.length;
    }
  }
  return [...rows.values()].sort((a, b) => b.amount - a.amount);
}

export type CategoryRow = { id: CategoryId; amount: number; count: number };
export function categoriesFor(entries: Entry[]): CategoryRow[] {
  const rows = new Map<CategoryId, CategoryRow>();
  for (const e of entries) {
    const r = rows.get(e.category) ?? { id: e.category, amount: 0, count: 0 };
    rows.set(e.category, { ...r, amount: round(r.amount + e.amount), count: r.count + 1 });
  }
  return [...rows.values()].sort((a, b) => b.amount - a.amount);
}

// What an ordinary month costs: the average of up to three finished whole months, else the month's budget. Null when nothing says.
export function usualMonth(data: MoneyData): number | null {
  const now = monthOf(data.today);
  const months = [1, 2, 3].map((n) => shiftMonth(now, -n)).filter((m) => !partMonth(data, m) && monthFlow(data, m).entries.length > 0);
  return months.length ? sum(months, (m) => monthPlan(data, m).spent) / months.length : monthPlan(data, now).budget;
}

export type Watch = { id: string } & ({ kind: "price"; change: PriceChange } | { kind: "expense"; name: string; due: string; needs: number } | { kind: "fd"; name: string; date: string; holdingId: string } | { kind: "category"; category: CategoryId; diff: number });
export type MonthEnd = { month: string; saved: number | null; goal: number | undefined; spent: number; changed: Change[]; watch: Watch[] };

// A finished month in a few lines: what it left (not said when part of it was never recorded), what was different, and what the next one should look out for.
export function monthEnd(data: MoneyData, month: string): MonthEnd {
  const flow = monthFlow(data, month);
  const { spent } = monthPlan(data, month); // what nobody recorded is in it, as on the month's own page
  const next = shiftMonth(month, 1);
  const changed = whatChanged(data, month);
  const dearer = priceChanges(data, month).filter((c) => c.now > c.was);
  const up = changed.find((c) => c.diff > 0 && !dearer.some((d) => d.item.category === c.id)); // a dearer bill is said by name
  const soon = shiftMonth(next, 1);
  const watch: Watch[] = [
    ...dearer.map((change) => ({ id: `price:${change.item.id}`, kind: "price" as const, change })),
    ...keptRows(data).filter((e) => e.due >= next && e.due <= soon && e.amount > e.keptNow).map((e) => ({ id: `expense:${e.id}`, kind: "expense" as const, name: e.name, due: e.due, needs: e.amount - e.keptNow })),
    ...data.savings.holdings.flatMap((h) => {
      const end = h.fd && !h.fd.autoRenew && !h.archivedMonth && !h.useAtEnd ? termEnd(h.fd, data.today, 0)?.date : undefined;
      return end && monthOf(end) >= next && monthOf(end) <= soon ? [{ id: `fd:${h.id}`, kind: "fd" as const, name: h.name, date: end, holdingId: h.id }] : [];
    }),
    ...(up ? [{ id: `category:${up.id}`, kind: "category" as const, category: up.id, diff: up.diff }] : []),
  ];
  return { month, saved: flow.income && !partMonth(data, month) && !monthGaps(data, month).length ? round(flow.income - spent) : null, goal: valueOf(data.settings, "goal"), spent, changed: changed.slice(0, 3), watch };
}
