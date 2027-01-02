import { valueOf } from "@/lib/money/money";
import { inflationOf, round, savingAccounts, slabTax, sum, sweepOf, type MoneyData } from "@/lib/money/moneyNow";
import { usualMonth } from "@/lib/money/moneySpend";
import type { Holding } from "@/lib/money/savings";
import { isLocked } from "@/lib/money/savingsAnalytics";
import { afterTax, categoryOf, fdMatured, fdRate, holdingValue, monthOf, monthTotals, monthsBetween, shiftMonth, termEnd } from "@/lib/money/savingsMath";

// Everything you have: how much, how it grew, when it reaches your target, and what of it can be used. Pure, like moneyNow.

export const everything = (data: MoneyData): number => round(sum(savingAccounts(data), (h) => holdingValue(h, monthOf(data.today), data.savings.snapshots)));

// ---------------- The last 12 months ----------------

export type YearChange = { since: string; change: number; saved: number; earned: number }; // since: the month it is counted from

// How much these accounts rose from the end of `since` to `now` (months), and how much of that they earned by themselves.
export function growth({ savings, settings }: Pick<MoneyData, "savings" | "settings">, accounts: Holding[], since: string, now: string): { change: number; earned: number } {
  const renewals = new Set(accounts.map((h) => h.renewedTo));
  let earned = 0;
  let change = 0;
  for (const h of accounts) {
    const was = holdingValue(h, since, savings.snapshots);
    const is = holdingValue(h, now, savings.snapshots);
    change += is - was;
    if (h.fd) {
      const put = monthOf(h.fd.start) > since && monthOf(h.fd.start) <= now && !renewals.has(h.id) ? h.fd.deposit : 0;
      const end = h.archivedMonth && !h.renewedTo && h.archivedMonth < now ? termEnd({ ...h.fd, autoRenew: false }, h.fd.start, 0) : null;
      earned += is - was - put + (end ? end.before : 0);
    } else if (categoryOf(h, savings.categories) !== "bank" && h.spend !== "bank") {
      const months = savings.snapshots.filter((s) => s.holdingId === h.id).sort((a, b) => a.month.localeCompare(b.month));
      const opened = months[0] && months[0].month > since && months[0].month <= now ? months[0].value : 0; // new here: you put it in
      const closed = h.archivedMonth && h.archivedMonth < now ? holdingValue(h, h.archivedMonth, savings.snapshots) : 0; // sold, not lost
      const moved = sum(settings.values.filter((v) => v.key.startsWith(`moved:${h.id}:`) && v.key.slice(-7) > since && v.key.slice(-7) <= now && v.key.slice(-7) !== (opened ? months[0].month : "")), (v) => v.value);
      earned += is - was - opened - moved + closed;
    }
  }
  return { change, earned };
}

// What the last 12 months added (or the months since the first recorded one), and how much of it you put in. A bank account's change is money you kept or spent. Anything with a
// price of its own (funds, shares, gold, PPF, NPS) earned whatever you didn't say you put in; an FD, whatever is over its deposit.
export function yearChange(data: MoneyData): YearChange | null {
  const { savings, today, settings } = data;
  const now = monthOf(today);
  const accounts = savingAccounts(data);
  const totals = monthTotals(accounts, savings.snapshots, today);
  if (totals.length < 2) return null;
  const first = totals[0].month;
  const yearAgo = shiftMonth(now, -12);
  const since = first > yearAgo ? first : yearAgo;
  if (since >= now) return null;
  const { change, earned } = growth({ savings, settings }, accounts, since, now);
  return { since, change: round(change), saved: round(change - earned), earned: round(earned) };
}

// The total at the end of each of those months, up to now, for a graph.
export function yearTotals(data: MoneyData): number[] {
  const since = shiftMonth(monthOf(data.today), -12);
  return monthTotals(savingAccounts(data), data.savings.snapshots, data.today).filter((m) => m.month >= since).map((m) => round(m.total)).slice(-13);
}

// ---------------- The target ----------------

// A target is in today's prices: it moves up with them, and so do the big expenses that come out on the way.

const FUNDS = 6; // % a year for shares, funds and gold, a careful guess
export const RAISE = 5; // % a year the salary (and what is saved of it) may rise; never certain, so the date without it is always said too
const PF = 7; // tax-free, for a PF or PPF with no rate typed
const SWEEP = 6; // before tax, for the sweep-in FD of the account you spend from
const BANK = 3; // before tax, for any other account with no rate
const FAR = 720; // months: past this, no date is worth saying

const MARKET = new Set(["shares", "mutual-funds", "gold"]);
const inMarket = (data: MoneyData, h: Holding) => MARKET.has(categoryOf(h, data.savings.categories));

export type Assumed = { grow: number; funds: number; prices: number; raise: number };

// What everything you have grows by in a year, after tax: each account's own rate by its share of the total.
export function assumed(data: MoneyData): Assumed {
  const { savings, settings, today } = data;
  const tax = slabTax(settings);
  const funds = valueOf(settings, "grow:funds") ?? FUNDS;
  const rateOf = (h: Holding, value: number): number => {
    const own = h.fd ? fdRate(h.fd, today) : h.rate;
    if (own !== undefined) return afterTax(own, tax, h.taxFree);
    if (inMarket(data, h)) return funds;
    if (isLocked(h, savings.categories)) return PF;
    const sweep = h.spend === "bank" && value > 0 ? sweepOf(h, value) / value : 0;
    return afterTax(SWEEP * sweep + BANK * (1 - sweep), tax);
  };
  const held = savingAccounts(data).map((h) => ({ h, value: holdingValue(h, monthOf(today), savings.snapshots) })).filter((x) => x.value > 0);
  const total = sum(held, (x) => x.value);
  const own = total ? sum(held, (x) => rateOf(x.h, x.value) * x.value) / total : afterTax(SWEEP, tax);
  return { grow: valueOf(settings, "grow") ?? Math.round(own * 10) / 10, funds, prices: inflationOf(settings), raise: valueOf(settings, "raise") ?? RAISE };
}

// `buy` comes out `buyAt` months from now, in today's prices. For the first `off` months nothing is earned and a usual month is spent.
export type Try = { save: number; raise: number; buy: number; buyAt: number; off: number };

// How many months until everything reaches the target. Null when it doesn't within FAR.
export function monthsTo(data: MoneyData, target: number, t: Try, usual = usualMonth(data) ?? 0): number | null {
  const a = assumed(data);
  const month = monthOf(data.today);
  const grow = (1 + a.grow / 100) ** (1 / 12);
  const price = (1 + a.prices / 100) ** (1 / 12);
  const due = data.savings.expenses.filter((e) => !e.paidOn).map((e) => ({ amount: e.amount, yearly: e.yearly, at: Math.max(1, monthsBetween(month, e.due)) }));
  let have = everything(data);
  if (have >= target) return 0;
  for (let n = 1; n <= FAR; n++) {
    const cost = price ** n;
    have *= grow;
    have += n <= t.off ? -usual * cost : t.save * (1 + t.raise / 100) ** Math.floor(n / 12);
    for (const e of due) if (e.at === n || (e.yearly && n > e.at && (n - e.at) % 12 === 0)) have -= e.amount * cost;
    if (t.buy && t.buyAt === n) have -= t.buy * cost;
    if (have >= target * cost) return n;
  }
  return null;
}

const THOUSAND = 1000;
// The least to save each month, in whole thousands, to reach the target within `n` months. Null when no sane amount does.
export function saveFor(data: MoneyData, target: number, n: number, t: Try): number | null {
  const usual = usualMonth(data) ?? 0;
  const gets = (k: number) => {
    const at = monthsTo(data, target, { ...t, save: k * THOUSAND }, usual);
    return at !== null && at <= n;
  };
  let [no, yes] = [-1, 1e5]; // ten crore a month
  if (n < 1 || !gets(yes)) return null;
  while (yes - no > 1) {
    const mid = Math.floor((no + yes) / 2);
    if (gets(mid)) yes = mid;
    else no = mid;
  }
  return yes * THOUSAND;
}

export const yourPlan = (data: MoneyData): Try => ({ save: valueOf(data.settings, "goal") ?? 0, raise: assumed(data).raise, buy: 0, buyAt: 12, off: 0 });

export type TargetPlan = { target: number; share: number; reached: boolean; month: string | null; flat: string | null; raise: number }; // flat: when the salary never rises

export function targetPlan(data: MoneyData, t: Try = yourPlan(data)): TargetPlan | null {
  const target = valueOf(data.settings, "target");
  if (!target) return null;
  const have = everything(data);
  const at = (x: Try) => {
    const n = monthsTo(data, target, x);
    return n === null ? null : shiftMonth(monthOf(data.today), n);
  };
  return { target, share: have / target, reached: have >= target, month: at(t), flat: at({ ...t, raise: 0 }), raise: t.raise };
}

// How long the money would last with no pay: what is in the bank and FDs, then what shares and funds would add if sold.
export type Lasts = { usual: number; months: number; ready: number; more: number; market: number };
export function lasts(data: MoneyData): Lasts | null {
  const usual = usualMonth(data);
  if (!usual || usual <= 0) return null;
  const rows = heldGroups(data).filter((g) => g.id !== "locked").flatMap((g) => g.rows);
  const market = sum(rows.filter((r) => inMarket(data, r.holding)), (r) => r.value);
  const ready = sum(rows, (r) => r.value) - market;
  const months = Math.floor(ready / usual);
  return { usual: round(usual), ready: round(ready), months, market: round(market), more: Math.floor((ready + market) / usual) - months };
}

// ---------------- What can be used ----------------

export type HeldRow = { id: string; holding: Holding; part?: "everyday" | "sweep"; value: number; was: number }; // was: last month
export type HeldGroup = { id: "ready" | "safe" | "locked"; value: number; rows: HeldRow[] };

// Every account in one of three groups. The account you spend from is split: its everyday part is ready to spend, the
// rest is its sweep-in FD, safe and earning interest.
export function heldGroups(data: MoneyData): HeldGroup[] {
  const { savings, today } = data;
  const month = monthOf(today);
  const groups: Record<HeldGroup["id"], HeldRow[]> = { ready: [], safe: [], locked: [] };
  for (const h of savingAccounts(data)) {
    const value = holdingValue(h, month, savings.snapshots);
    if (value <= 0) continue;
    const row = { id: h.id, holding: h, value, was: holdingValue(h, shiftMonth(month, -1), savings.snapshots) };
    const sweep = h.spend === "bank" ? sweepOf(h, value) : 0;
    if (isLocked(h, savings.categories)) groups.locked.push(row);
    else if (sweep > 0) {
      if (value > sweep) groups.ready.push({ ...row, part: "everyday", value: round(value - sweep) });
      groups.safe.push({ ...row, id: `${h.id}:sweep`, part: "sweep", value: sweep });
    } else if (h.fd ? !fdMatured(h.fd, today) : categoryOf(h, savings.categories) === "fd") groups.safe.push(row);
    else groups.ready.push(row);
  }
  return (["ready", "safe", "locked"] as const)
    .map((id) => ({ id, value: round(sum(groups[id], (r) => r.value)), rows: groups[id].sort((a, b) => Number(b.part === "everyday") - Number(a.part === "everyday") || b.value - a.value) }))
    .filter((g) => g.rows.length);
}

export type AccountCard = { holding: Holding; value: number; was: number; locked: boolean; toSpend: number | null }; // toSpend: the everyday part of an account with a sweep-in FD

// Each account once: the one you spend from first, then what can be used, then what is locked, the largest first.
export function accountCards(data: MoneyData): AccountCard[] {
  const cards = new Map<string, AccountCard>();
  for (const g of heldGroups(data))
    for (const { holding, part, value, was } of g.rows) {
      const had = cards.get(holding.id);
      cards.set(holding.id, { holding, value: round((had?.value ?? 0) + value), was, locked: g.id === "locked", toSpend: part === "everyday" ? value : (had?.toSpend ?? null) });
    }
  return [...cards.values()].sort((a, b) => Number(b.holding.spend === "bank") - Number(a.holding.spend === "bank") || Number(a.locked) - Number(b.locked) || b.value - a.value);
}
