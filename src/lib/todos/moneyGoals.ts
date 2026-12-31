"use client";

// Money's side of a goal linked to it: which accounts or kinds of spending there are, and what they say about a goal.
// Everything is worked out from this browser's copy of Money when it's shown. Nothing here is saved, logged or sent:
// the goal keeps account and category ids only, because the planner's docs aren't encrypted and Money's are. Imported
// on demand (lib/todos/goalLinks.ts), so a planner without a linked goal never loads Money's code or data.
import type { Measured } from "./goalProgress";
import { SAVINGS_SOURCE, type GoalPlan } from "./goals";
import { CATEGORIES, loadMonth, loadSettings, monthKey, spentOf } from "@/lib/money/money";
import { growth } from "@/lib/money/moneyWealth";
import { loadSavings, SAVINGS_DOC, type Holding } from "@/lib/money/savings";
import { daysInMonth, holdingValue, monthOf, monthsBetween, shiftMonth, withFdValues } from "@/lib/money/savingsMath";
import { syncKeys } from "@/lib/sync";

const MONEY_SETTINGS = "money-settings"; // says what was put into each account
type LinkedGoal = GoalPlan & { start: string }; // start: YYYY-MM-DD, the day the goal counts from

const here = (doc: string) => localStorage.getItem(`reel-radar-${doc}`) !== null;
const monthEnd = (month: string) => `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;

// The months a goal's spending is read from, oldest first.
const monthsOf = (start: string, today: string) => {
  const first = monthOf(start);
  const n = monthsBetween(first, monthOf(today));
  return n < 0 ? [] : Array.from({ length: Math.min(n, 23) + 1 }, (_, i) => shiftMonth(monthOf(today), i - Math.min(n, 23)));
};

// Pull what these goals need: the savings doc, and for spending this month, the last one, and any earlier one this
// device doesn't have. Only docs a linked goal uses are asked for.
export async function syncMoneyGoals(goals: LinkedGoal[], today: string): Promise<void> {
  const keys = new Set<string>();
  for (const g of goals) {
    if (g.source === SAVINGS_SOURCE) {
      keys.add(SAVINGS_DOC);
      if (g.count === "saved") keys.add(MONEY_SETTINGS);
    } else for (const m of monthsOf(g.start, today)) if (monthsBetween(m, monthOf(today)) < 2 || !here(monthKey(m))) keys.add(monthKey(m));
  }
  if (keys.size) await syncKeys([...keys]);
}

// An account and the ones it was renewed into, so a deposit that matures into a new one keeps counting.
function withRenewals(ids: string[], holdings: Holding[]): Holding[] {
  const byId = new Map(holdings.map((h) => [h.id, h]));
  const out = new Map<string, Holding>();
  for (const id of ids) for (let h = byId.get(id); h && !out.has(h.id); h = h.renewedTo ? byId.get(h.renewedTo) : undefined) out.set(h.id, h);
  return [...out.values()];
}

// The savings with each FD's value worked out, as Money itself shows them.
const savingsNow = (today: string) => {
  const d = loadSavings();
  return { holdings: d.holdings, snapshots: withFdValues(d.holdings, d.snapshots, today) };
};

export type AccountChoice = { id: string; name: string; value: number };

// The savings accounts a goal can count, the largest first. Null when Money's savings can't be read here.
export function accountChoices(today: string): AccountChoice[] | null {
  if (!here(SAVINGS_DOC)) return null;
  const { holdings, snapshots } = savingsNow(today);
  const month = monthOf(today);
  return holdings
    .filter((h) => (!h.archivedMonth || h.archivedMonth >= month) && h.spend !== "cash")
    .map((h) => ({ id: h.id, name: h.name, value: holdingValue(h, month, snapshots) }))
    .sort((a, b) => b.value - a.value);
}

export const spendingChoices = () => CATEGORIES.map(({ id, label }) => ({ id: id as string, label }));

// What Money says about one goal, or null when it can't be read on this device.
export function measureMoney(g: LinkedGoal, today: string): Measured | null {
  if (g.source !== SAVINGS_SOURCE) {
    const months = monthsOf(g.start, today);
    if (months.length && !months.some((m) => here(monthKey(m)))) return null;
    return { amounts: months.flatMap((m) => loadMonth(m).filter((t) => t.category === g.category && spentOf(t)).map((t): [string, number] => [t.date, spentOf(t)])) };
  }
  if (!here(SAVINGS_DOC)) return null;
  const { holdings, snapshots } = savingsNow(today);
  const ids = g.accounts ?? [];
  const missing = ids.filter((id) => !holdings.some((h) => h.id === id));
  const accounts = withRenewals(ids, holdings);
  const now = monthOf(today);
  const filled = snapshots.filter((s) => s.month <= now && accounts.some((h) => h.id === s.holdingId)).map((s) => s.month).sort();
  if (!filled.length) return { points: [], missing };
  // What was there before the goal started: the month before it, or the first month filled in when Money knows nothing older.
  const before = shiftMonth(monthOf(g.start), -1);
  const base = filled[0] > before ? filled[0] : before;
  const last = filled[filled.length - 1];
  const worth = (month: string) => accounts.reduce((sum, h) => sum + holdingValue(h, month, snapshots), 0);
  // Of a rise, only what was put in: growth and interest are taken off, by the same rule as Money's own "this year".
  const money = g.count === "saved" ? { savings: { ...loadSavings(), snapshots }, settings: loadSettings() } : null;
  const earned = (month: string) => (money && month > base ? growth(money, accounts, base, month).earned : 0);
  const off = g.count === "balance" ? 0 : worth(base);
  const points: { date: string; total: number }[] = [];
  for (let m = base; m <= last; m = shiftMonth(m, 1)) points.push({ date: m === now ? today : monthEnd(m), total: Math.round((worth(m) - off - earned(m)) * 100) / 100 });
  // Nothing filled in since the start: the last known worth is where it begins.
  if (!points.length) points.push({ date: monthEnd(before), total: g.count === "balance" ? worth(last) : 0 });
  return { points, missing };
}
