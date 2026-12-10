import type { Holding, SavingsCategory, Snapshot } from "@/lib/savings";
import { categoryOf, fdEvents, holdingValue, monthsShown, rateBars, shiftMonth } from "@/lib/savingsMath";

// The Savings analytics (the overview's charts) as pure functions: series by category, bank or
// holding, the bank split, monthly changes, what moved, how quickly money can be used, FD
// maturities and the holdings table. `today` is passed in; nothing here reads the browser.

/** Chart colours in a fixed order (checked for colour-blind separation on the dark panel); a group past the last folds into "Other". */
export const CHART_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef"];
export const OTHER_COLOR = "#6b6b78";
/** Deposit insurance cover per bank (DICGC): savings accounts and FDs above this at one bank aren't insured. */
export const DEPOSIT_COVER = 500000;
const DEPOSIT_CATEGORIES = ["bank", "fd"];

export type GroupBy = "category" | "bank" | "holding";
export type Group = { id: string; name: string; color: string; values: number[] };
export type Series = { months: string[]; totals: number[]; groups: Group[] };

/** Where a holding is kept: its bank, else its own name. */
export const bankOf = (h: Holding) => h.bank?.trim() || h.name;

function keyOf(h: Holding, by: GroupBy, categories: SavingsCategory[]): { id: string; name: string } {
  if (by === "bank") return { id: bankOf(h).toLowerCase(), name: bankOf(h) };
  if (by === "holding") return { id: h.id, name: h.name };
  const id = categoryOf(h, categories);
  return { id, name: categories.find((c) => c.id === id)?.name ?? "Other" };
}

/**
 * Every month from the first snapshot to now, the total, and one group per category, bank or
 * holding. Groups are ordered by their latest value (biggest first, the same whatever range is
 * shown) and coloured in that order; past `CHART_COLORS.length` the rest share an "Other" group.
 * A group with nothing in any month is left out.
 */
export function analyticsSeries(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], today: string, by: GroupBy): Series {
  const months = monthsShown(holdings, snapshots, today);
  const byKey = new Map<string, { id: string; name: string; values: number[] }>();
  for (const h of holdings) {
    const k = keyOf(h, by, categories);
    const g = byKey.get(k.id) ?? { ...k, values: months.map(() => 0) };
    months.forEach((m, i) => (g.values[i] += holdingValue(h, m, snapshots)));
    byKey.set(k.id, g);
  }
  const last = months.length - 1;
  const ranked = [...byKey.values()]
    .filter((g) => g.values.some((v) => v !== 0))
    .sort((a, b) => b.values[last] - a.values[last] || Math.max(...b.values) - Math.max(...a.values) || a.name.localeCompare(b.name));
  const room = ranked.length > CHART_COLORS.length ? CHART_COLORS.length - 1 : CHART_COLORS.length;
  const groups: Group[] = ranked.slice(0, room).map((g, i) => ({ ...g, color: CHART_COLORS[i] }));
  const rest = ranked.slice(room);
  if (rest.length > 0) groups.push({ id: "__other", name: `Other (${rest.length})`, color: OTHER_COLOR, values: months.map((_, i) => rest.reduce((n, g) => n + g.values[i], 0)) });
  const totals = months.map((_, i) => groups.reduce((n, g) => n + g.values[i], 0));
  return { months, totals, groups };
}

/** The last `count` months of a series (all of it for Infinity). */
export function lastMonths(series: Series, count: number): Series {
  const from = Math.max(0, series.months.length - count);
  return { months: series.months.slice(from), totals: series.totals.slice(from), groups: series.groups.map((g) => ({ ...g, values: g.values.slice(from) })) };
}

export type BankRow = { name: string; color: string; value: number; share: number; change: number; deposits: number; uninsured: number };

/** The latest month by bank, biggest first: value, share of the total, change on the month before, and deposits (savings accounts and FDs) above the insurance cover. */
export function bankBreakdown(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], today: string): BankRow[] {
  const series = analyticsSeries(holdings, snapshots, categories, today, "bank");
  const last = series.months.length - 1;
  if (last < 0) return [];
  const month = series.months[last];
  const total = series.totals[last];
  const depositsAt = (name: string) =>
    holdings.filter((h) => bankOf(h) === name && DEPOSIT_CATEGORIES.includes(categoryOf(h, categories))).reduce((n, h) => n + holdingValue(h, month, snapshots), 0);
  return series.groups.map((g) => {
    const deposits = g.id === "__other" ? 0 : depositsAt(g.name);
    return {
      name: g.name,
      color: g.color,
      value: g.values[last],
      share: total ? g.values[last] / total : 0,
      change: last > 0 ? g.values[last] - g.values[last - 1] : 0,
      deposits,
      uninsured: Math.max(0, deposits - DEPOSIT_COVER),
    };
  });
}

export type MonthChange = { month: string; amount: number };

/** The total's change in each month shown (the first month shown counts against the month before it when there is one). */
export function monthlyChanges(series: Series, full: Series): MonthChange[] {
  const offset = full.months.length - series.months.length;
  return series.months.flatMap((month, i) => (i + offset === 0 ? [] : [{ month, amount: full.totals[i + offset] - full.totals[i + offset - 1] }]));
}

export type Mover = { id: string; name: string; color: string; amount: number };

/** Each group's part of the latest month's change, biggest rise first; unchanged groups are left out. */
export function movers(series: Series): Mover[] {
  const last = series.months.length - 1;
  if (last < 1) return [];
  return series.groups
    .map((g) => ({ id: g.id, name: g.name, color: g.color, amount: g.values[last] - g.values[last - 1] }))
    .filter((m) => m.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
}

export type Bucket = { id: "now" | "days" | "locked"; name: string; color: string; value: number; share: number };

const NOW = ["bank"];
const LOCKED = ["fd", "pf-ppf"];

/** How quickly the latest month's money can be used: bank accounts now, FDs and PF/PPF locked, everything else (shares, funds, gold, your own categories) in a few days. */
export function liquidity(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], month: string): Bucket[] {
  const sum = (test: (cat: string) => boolean) => holdings.filter((h) => test(categoryOf(h, categories))).reduce((n, h) => n + holdingValue(h, month, snapshots), 0);
  const now = sum((c) => NOW.includes(c));
  const locked = sum((c) => LOCKED.includes(c));
  const days = sum((c) => !NOW.includes(c) && !LOCKED.includes(c));
  const total = now + days + locked;
  const share = (v: number) => (total ? v / total : 0);
  return [
    { id: "now", name: "Available now", color: CHART_COLORS[0], value: now, share: share(now) },
    { id: "days", name: "Sell in a few days", color: CHART_COLORS[2], value: days, share: share(days) },
    { id: "locked", name: "Locked (FD, PF, PPF)", color: CHART_COLORS[6], value: locked, share: share(locked) },
  ];
}

export type LadderMonth = { month: string; amount: number; names: string[] };

/** FD money maturing (not auto-renewing) in each of the 12 months from `month`. */
export function fdLadder(holdings: Holding[], month: string, today: string): LadderMonth[] {
  const events = fdEvents(holdings, month, today).filter((e) => e.kind === "matures");
  return Array.from({ length: 12 }, (_, i) => {
    const m = shiftMonth(month, i);
    const here = events.filter((e) => e.date.startsWith(m));
    return { month: m, amount: Math.round(here.reduce((n, e) => n + e.amount, 0)), names: here.map((e) => e.name) };
  });
}

/** Value-weighted after-tax rate of the holdings that have a rate, and the share of the total they cover; null with none. */
export function blendedReturn(holdings: Holding[], snapshots: Snapshot[], today: string, rateOfTax: number): { after: number; covered: number } | null {
  const month = today.slice(0, 7);
  const bars = rateBars(holdings, today, rateOfTax);
  const valueOf = (id: string) => holdingValue(holdings.find((h) => h.id === id)!, month, snapshots);
  const weight = bars.reduce((n, b) => n + valueOf(b.id), 0);
  if (weight <= 0) return null;
  const total = holdings.reduce((n, h) => n + holdingValue(h, month, snapshots), 0);
  return { after: bars.reduce((n, b) => n + b.after * valueOf(b.id), 0) / weight, covered: total ? weight / total : 0 };
}

export type HoldingRow = {
  id: string;
  name: string;
  bank: string;
  color: string; // its category's chart colour
  value: number;
  share: number;
  month: number | null; // % change on the month before; null when it had nothing then
  year: number | null; // % change on 12 months before
  rate: number | null; // after tax
  spark: number[]; // the last 12 months
};

/** One row per holding with a value in the latest month (archived ones drop out), biggest first. */
export function holdingRows(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], today: string, rateOfTax: number): HoldingRow[] {
  const months = monthsShown(holdings, snapshots, today);
  if (months.length === 0) return [];
  const month = months.at(-1)!;
  const colors = new Map(analyticsSeries(holdings, snapshots, categories, today, "category").groups.map((g) => [g.id, g.color]));
  const rates = new Map(rateBars(holdings, today, rateOfTax).map((b) => [b.id, b.after]));
  const total = holdings.reduce((n, h) => n + holdingValue(h, month, snapshots), 0);
  const pct = (now: number, then: number) => (then > 0 ? ((now - then) / then) * 100 : null);
  return holdings
    .map((h) => {
      const value = holdingValue(h, month, snapshots);
      return {
        id: h.id,
        name: h.name,
        bank: bankOf(h),
        color: colors.get(categoryOf(h, categories)) ?? OTHER_COLOR,
        value,
        share: total ? value / total : 0,
        month: pct(value, holdingValue(h, shiftMonth(month, -1), snapshots)),
        year: pct(value, holdingValue(h, shiftMonth(month, -12), snapshots)),
        rate: rates.get(h.id) ?? null,
        spark: Array.from({ length: 12 }, (_, i) => holdingValue(h, shiftMonth(month, i - 11), snapshots)),
      };
    })
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

export type Headline = { growth: { amount: number; pct: number | null; since: string } | null; average: number | null; fell: number; months: number };

/** The range's growth (latest against the month before the range, or its first month), the average monthly change and how many months fell. */
export function headline(series: Series, full: Series): Headline {
  const changes = monthlyChanges(series, full);
  const offset = full.months.length - series.months.length;
  const baseIdx = offset > 0 ? offset - 1 : 0;
  const base = full.totals[baseIdx];
  const now = full.totals.at(-1);
  const growth = now === undefined || full.months.length < 2 ? null : { amount: now - base, pct: base > 0 ? ((now - base) / base) * 100 : null, since: full.months[baseIdx] };
  return {
    growth,
    average: changes.length ? changes.reduce((n, c) => n + c.amount, 0) / changes.length : null,
    fell: changes.filter((c) => c.amount < 0).length,
    months: changes.length,
  };
}
