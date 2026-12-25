import { ME, normalizeName, reviewQueue, valueOf, type CategoryId, type Txn } from "@/lib/money";
import { billsToCome, daysFrom, freeToSpend, futureAccounts, keepEach, keptRows, lastPaid, monthFlow, owedTo, paydayIn, period, priceChanges, round, salaryDay, sources, statementGaps, sum, unrecorded, usualBy, whyChanged, type BillRow, type Entry, type Free, type MoneyData, type PriceChange, type Source, type Unrecorded } from "@/lib/moneyNow";
import { categoryOf, daysInMonth, fdMatured, holdingValue, monthOf, recurringActiveIn, shiftMonth, termEnd } from "@/lib/savingsMath";

// "You can spend": one number from your own limit and what the bank holds, and everything Now, Catch up, Add a payment and
// Month say around it. Pure, like moneyNow: `today` and `now` come in with the data and nothing is stored.
//
// The rules (see CLAUDE.md, "Money: Now, Month, Future"):
//  - Your limit runs from payday to payday, so it ends the day the next money comes.
//  - The lower of the two decides: what is left of the limit, or what is free in the bank.
//  - Payments that stop some days ago make the number a guess, and it says so.

const DAY_MS = 86400000;
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const localDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------------- Spending between two days ----------------

export type Spend = { total: number; bills: number; daily: number; oneOffs: number; byCategory: Partial<Record<CategoryId, number>>; entries: Entry[] };

const counts = (e: Entry) => !e.txn?.offLimit;

// What counts toward your limit from `from` up to, not including, `until`. Payments you left out of it aren't here.
export function spendIn(data: MoneyData, from: string, until: string): Spend {
  const s: Spend = { total: 0, bills: 0, daily: 0, oneOffs: 0, byCategory: {}, entries: [] };
  for (let m = monthOf(from); m <= monthOf(until); m = shiftMonth(m, 1)) {
    for (const e of monthFlow(data, m).entries) if (e.date >= from && e.date < until && counts(e)) s.entries.push(e);
  }
  for (const e of s.entries) {
    s[e.part === "bills" ? "bills" : e.part === "oneOff" ? "oneOffs" : "daily"] += e.amount;
    s.byCategory[e.category] = round((s.byCategory[e.category] ?? 0) + e.amount);
  }
  for (const k of ["bills", "daily", "oneOffs"] as const) s[k] = round(s[k]);
  s.total = round(s.bills + s.daily + s.oneOffs);
  return s;
}

// The stretch of money a month's limit is about. This month: the one running now. An earlier month: the one that covers
// most of it, so a payday near a month's end belongs to the month after.
export function limitSpan(data: MoneyData, month = monthOf(data.today)): { from: string; until: string } {
  if (month === monthOf(data.today)) {
    const p = period(data);
    return { from: p.start, until: p.until };
  }
  const day = salaryDay(data.settings) ?? 1;
  const first = day <= 15 ? month : shiftMonth(month, -1);
  return { from: paydayIn(first, day), until: paydayIn(shiftMonth(first, 1), day) };
}

export type LimitLeft = Spend & { limit: number; unknown: number; toCome: number; left: number; from: string; until: string };

// What is left of your limit: everything spent since payday, money that left the bank unexplained, and bills (not SIPs)
// still due before the next payday are taken off. Null without a limit.
export function limitLeft(data: MoneyData): LimitLeft | null {
  const limit = valueOf(data.settings, "limit:total");
  if (!limit) return null;
  const { from, until } = limitSpan(data);
  const late = data.today >= until; // the salary is due and not here: today still belongs to the old stretch
  const spent = spendIn(data, from, late ? addDays(data.today, 1) : until);
  const gap = unrecorded(data);
  const unknown = gap && gap.missing >= 100 ? gap.missing : 0;
  const toCome = round(sum(billsToCome(data, from, until).filter((b) => b.item.kind === "expense"), (b) => b.amount));
  return { ...spent, limit, unknown, total: round(spent.total + unknown), toCome, left: round(limit - spent.total - unknown - toCome), from, until };
}

// ---------------- How far to trust it ----------------

export const OLD_AFTER = 3; // days without your statement before the number is a guess
const OLD_TYPED = 8; // the same when you type a balance and import nothing

// Your own Google Pay or Paytm, whichever you use most lately: how far it is imported says how far payments are known.
export function mainSource(data: MoneyData): Source | undefined {
  const mine = sources(data).filter((s) => s.person === ME && daysFrom(s.upTo, data.today) <= 70);
  const since = addDays(data.today, -60);
  const uses = (s: Source) => data.txns.filter((t) => t.source === s.app && t.personId === ME && t.date >= since).length;
  return mine.sort((a, b) => uses(b) - uses(a))[0];
}

export type Seen = { date: string | null; days: number; old: boolean };

// Up to which day the money is known, for the bank's number and for the limit's. A typed balance is true for the bank by
// itself; for the limit it needs an earlier one to compare with, or it can't say what was spent.
function seen(data: MoneyData, free: Free, of: "bank" | "limit"): Seen {
  const source = mainSource(data);
  const typedCount = data.savings.holdings.find((h) => h.id === free.bank?.id)?.balances?.length ?? 0;
  const balance = free.bank && (of === "bank" || !source || typedCount > 1) ? localDate(free.bank.at) : "";
  const typed = !source && !free.bank ? (data.txns.find((t) => t.personId === ME && t.date <= data.today)?.date ?? "") : "";
  const date = [source?.upTo ?? "", balance, typed].sort().at(-1)!;
  if (!date) return { date: null, days: 0, old: false };
  const days = Math.max(0, daysFrom(date, data.today));
  return { date, days, old: days >= (source ? OLD_AFTER : OLD_TYPED) };
}

// What an ordinary day costs: a usual month's share, else this stretch's own pace. Null when nothing says.
export function usualDay(data: MoneyData): number | null {
  const usual = usualBy(data, monthOf(data.today), 31);
  if (usual) return usual.full / (sum(usual.months, daysInMonth) / usual.months.length);
  const { from } = limitSpan(data);
  const days = daysFrom(from, data.today) + 1;
  const { daily } = spendIn(data, from, addDays(data.today, 1));
  return daily > 0 && days >= 3 ? daily / days : null;
}

// ---------------- You can spend ----------------

export type CanSpend = {
  // short: the bank can't cover what it must; over: your limit is used up; old: a guess; none: nothing to go on yet
  state: "short" | "over" | "old" | "ok" | "none";
  by: "limit" | "bank";
  left: number; // what the number says (rounded to 100 when it's a guess)
  known: number; // the same on the last day payments are known for
  usual: number; // what the days since then usually cost (0 unless it is a guess)
  seen: Seen;
  limit: LimitLeft | null;
  free: Free;
  today: { left: number; after: number | null } | null; // what is left of today's share, and each day after it
  end: number | null; // what would be left at payday at the usual pace; under 0 when it runs out
};

export function canSpend(data: MoneyData): CanSpend {
  const free = freeToSpend(data);
  const limit = limitLeft(data);
  const a = usualDay(data);
  const number = (by: "limit" | "bank", known: number) => {
    const s = seen(data, free, by);
    const usual = s.old ? round((a ?? 0) * s.days) : 0;
    return { by, known, usual, seen: s, left: s.old ? Math.round((known - usual) / 100) * 100 : known };
  };
  const both = [...(limit ? [number("limit", limit.left)] : []), ...(free.known ? [number("bank", free.free)] : [])];
  const base = { limit, free, today: null, end: null };
  if (!both.length) return { state: "none", by: "bank", left: 0, known: 0, usual: 0, seen: { date: null, days: 0, old: false }, ...base };
  const bank = both.find((n) => n.by === "bank");
  if (bank && !bank.seen.old && bank.left <= -1) return { state: "short", ...bank, ...base };
  // Payments still missing would only put it further over.
  if (limit && limit.left <= -1) return { state: "over", ...number("limit", limit.left), left: limit.left, usual: 0, ...base };
  const low = both.sort((x, y) => x.left - y.left)[0];
  if (low.seen.old) return { state: "old", ...low, ...base };
  const { days } = free.period;
  const spentToday = Math.max(0, round(sum(spendIn(data, data.today, addDays(data.today, 1)).entries.filter((e) => e.part !== "bills"), (e) => e.amount)));
  return { state: "ok", ...low, ...base, today: days > 0 ? shareOut(low.left, days, spentToday) : null, end: days > 1 ? paceEnd(data, low.left, days, a) : null };
}

// Today's part of what is left, `spentToday` already taken from it, and what each day after today can have.
export function shareOut(left: number, days: number, spentToday: number): { left: number; after: number | null } {
  const share = (left + spentToday) / days;
  const rest = share - spentToday;
  if (rest >= 0) return { left: rest, after: days > 1 ? share : null };
  return { left: 0, after: days > 1 ? Math.max(0, left / (days - 1)) : null };
}

// Ordinary days from tomorrow to payday, at this stretch's own pace once it is a week old.
function paceEnd(data: MoneyData, left: number, days: number, usual: number | null): number | null {
  const { from } = limitSpan(data);
  const gone = daysFrom(from, data.today) + 1;
  const rate = gone >= 7 ? spendIn(data, from, addDays(data.today, 1)).daily / gone : usual;
  return !rate ? null : round(left - rate * (days - 1));
}

export type Pushed = { title: string; sub: "oneOff" | "category"; amount: number; entry?: Entry; category?: CategoryId; usual?: number };

// What put you over the limit: the one-offs, and categories well above usual, biggest first. Two at most.
export function pushedOver(data: MoneyData): Pushed[] {
  const limit = limitLeft(data);
  if (!limit) return [];
  const least = Math.max(500, limit.limit * 0.02);
  const oneOffs: Pushed[] = limit.entries.filter((e) => e.part === "oneOff" && e.txn && e.amount >= least).map((e) => ({ title: e.payee, sub: "oneOff", amount: e.amount, entry: e }));
  const days = daysFrom(limit.from, data.today) + 1;
  const usual = usualBy(data, monthOf(data.today), Math.min(31, days));
  const spent: Partial<Record<CategoryId, number>> = {};
  for (const e of limit.entries) if (e.part === "daily") spent[e.category] = (spent[e.category] ?? 0) + e.amount;
  const cats: Pushed[] = usual ? (Object.keys(spent) as CategoryId[]).map((id) => ({ title: id, sub: "category" as const, category: id, usual: usual.byCategory[id] ?? 0, amount: round(spent[id]! - (usual.byCategory[id] ?? 0)) })).filter((c) => c.amount >= least) : [];
  return [...oneOffs, ...cats].sort((x, y) => y.amount - x.amount).slice(0, 2);
}

// ---------------- The days to payday ----------------

export type StripDay = { date: string; today: boolean; pay: boolean; bills: BillRow[]; amount: number };

// Today to payday, with what is due each day; when payday is far off, the first seven days and payday itself. A bill
// that is late sits on today. Empty while a salary is late.
export function dayStrip(data: MoneyData, bills: BillRow[]): StripDay[] {
  const p = period(data);
  if (p.days <= 0) return [];
  const dates = Array.from({ length: Math.min(7, p.days) }, (_, n) => addDays(data.today, n));
  const on = (date: string) => bills.filter((b) => (date === data.today ? b.date <= date : b.date === date));
  const cells = dates.map((date): StripDay => ({ date, today: date === data.today, pay: false, bills: on(date), amount: sum(on(date), (b) => b.amount) }));
  return [...cells, { date: p.until, today: false, pay: p.set, bills: [], amount: 0 }];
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
  limit: { limit: number; after: number } | null;
  bank: { free: number; after: number } | null;
  later: { date: string; left: number } | null; // buy it from the next payday: what that month would have left
  save: { each: number; months: number; due: string } | null; // or keep some of each salary for it
};

const SAVE_AT_MOST = 12;

// Whether `amount` fits before payday, and if not, how it could.
export function afford(data: MoneyData, amount: number): Afford {
  const { free, limit } = canSpend(data);
  const p = free.period;
  const limited = limit && { limit: limit.limit, after: round(limit.left - amount) };
  const bank = free.known ? { free: free.free, after: round(free.free - amount) } : null;
  const fits = (limited ? limited.after >= 0 : true) && (bank ? bank.after >= 0 : true) && !!(limited || bank);
  // An ordinary month after payday: what it leaves over once bills and daily life are paid.
  const next = p.arrived ? shiftMonth(p.payMonth, 1) : p.payMonth;
  const active = (kind: "expense" | "saving") => sum(data.savings.recurring.filter((r) => r.kind === kind && recurringActiveIn(r, next)), (r) => r.amount);
  const income = valueOf(data.settings, "income");
  const daily = usualDay(data);
  const rooms = [...(limit ? [limit.limit - active("expense")] : []), ...(income !== undefined ? [income - active("expense") - active("saving") - keepEach(data)] : [])];
  const spare = daily === null || !rooms.length ? null : Math.min(...rooms) - daily * daysInMonth(next);
  if (fits || amount <= 0 || spare === null || spare < 1) return { fits, limit: limited, bank, later: null, save: null };
  const months = Math.max(2, Math.ceil(amount / spare));
  return {
    fits,
    limit: limited,
    bank,
    later: spare >= amount ? { date: p.until > data.today ? p.until : data.today, left: round(spare - amount) } : null,
    save: months <= SAVE_AT_MOST ? { each: Math.ceil(amount / months), months, due: shiftMonth(p.payMonth, months) } : null,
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
  const { bank } = freeToSpend(data);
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
  return { month, saved: flow.income ? round(flow.income - flow.spent) : null, goal: valueOf(data.settings, "goal"), spent: flow.spent, changed: changed.slice(0, 3), watch };
}

// The month whose summary is worth showing on Now: last month, in the first week of this one, if anything was spent in it.
export function freshSummary(data: MoneyData): string | null {
  const last = shiftMonth(monthOf(data.today), -1);
  return Number(data.today.slice(8)) <= 7 && monthFlow(data, last).spent > 0 ? last : null;
}

// ---------------- Savings: how soon ----------------

export type Soon = { id: "days" | "early" | "locked"; value: number; names: string[] };

// How quickly savings can be used: most things within days, an FD early for a penalty, PF and PPF not for years; and how
// many months of your bills and daily spending the quick part would pay for.
export function howSoon(data: MoneyData): { groups: Soon[]; months: number | null } {
  const { categories, snapshots, recurring } = data.savings;
  const month = monthOf(data.today);
  const groups: Record<Soon["id"], { value: number; list: [string, number][] }> = { days: { value: 0, list: [] }, early: { value: 0, list: [] }, locked: { value: 0, list: [] } };
  for (const h of futureAccounts(data)) {
    const value = holdingValue(h, month, snapshots);
    if (value <= 0) continue;
    const cat = categoryOf(h, categories);
    const g = groups[cat === "pf-ppf" ? "locked" : cat === "fd" && !(h.fd && fdMatured(h.fd, data.today)) ? "early" : "days"];
    g.value = round(g.value + value);
    g.list.push([h.name, value]);
  }
  const usual = usualBy(data, month, 31);
  const need = (usual?.full ?? 0) + sum(recurring.filter((r) => r.kind === "expense" && recurringActiveIn(r, month)), (r) => r.amount);
  return {
    groups: (["days", "early", "locked"] as const).filter((id) => groups[id].value > 0).map((id) => ({ id, value: groups[id].value, names: groups[id].list.sort((a, b) => b[1] - a[1]).map(([name]) => name) })),
    months: usual && need > 0 ? groups.days.value / need : null,
  };
}

export const importedFrom = (s: Source) => addDays(s.upTo, 1);
