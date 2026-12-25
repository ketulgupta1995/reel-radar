import { valueOf } from "@/lib/money/money";
import { round, savingAccounts, sum, sweepOf, type MoneyData } from "@/lib/money/moneyNow";
import type { Holding } from "@/lib/money/savings";
import { categoryOf, fdMatured, holdingValue, monthOf, monthTotals, shiftMonth, termEnd } from "@/lib/money/savingsMath";

// Everything you have: how much, how it grew, when it reaches your target, and what of it can be used. Pure, like moneyNow.

export const GROWTH = 6; // % a year it is taken to grow by itself, on top of what you save

export const everything = (data: MoneyData): number => round(sum(savingAccounts(data), (h) => holdingValue(h, monthOf(data.today), data.savings.snapshots)));

// ---------------- This year ----------------

export type YearChange = { since: string; change: number; saved: number; earned: number }; // since: the month it is counted from

// What this year added, and how much of it you put in. A bank account's change is money you kept or spent. Anything with a
// price of its own (funds, shares, gold, PPF, NPS) earned whatever you didn't say you put in; an FD, whatever is over its deposit.
export function yearChange(data: MoneyData): YearChange | null {
  const { savings, today, settings } = data;
  const now = monthOf(today);
  const accounts = savingAccounts(data);
  const totals = monthTotals(accounts, savings.snapshots, today);
  if (totals.length < 2) return null;
  const first = totals[0].month;
  // In January a year has hardly begun, so it is the last 12 months.
  const newYear = now.endsWith("-01") ? shiftMonth(now, -12) : `${Number(now.slice(0, 4)) - 1}-12`;
  const since = first > newYear ? first : newYear;
  if (since >= now) return null;
  const renewals = new Set(accounts.map((h) => h.renewedTo));
  let earned = 0;
  let change = 0;
  for (const h of accounts) {
    const was = holdingValue(h, since, savings.snapshots);
    const is = holdingValue(h, now, savings.snapshots);
    change += is - was;
    if (h.fd) {
      const put = monthOf(h.fd.start) > since && !renewals.has(h.id) ? h.fd.deposit : 0;
      const end = h.archivedMonth && !h.renewedTo && h.archivedMonth < now ? termEnd({ ...h.fd, autoRenew: false }, h.fd.start, 0) : null;
      earned += is - was - put + (end ? end.before : 0);
    } else if (categoryOf(h, savings.categories) !== "bank" && h.spend !== "bank") {
      const months = savings.snapshots.filter((s) => s.holdingId === h.id).sort((a, b) => a.month.localeCompare(b.month));
      const opened = months[0] && months[0].month > since ? months[0].value : 0; // new here: you put it in
      const closed = h.archivedMonth && h.archivedMonth < now ? holdingValue(h, h.archivedMonth, savings.snapshots) : 0; // sold, not lost
      const moved = sum(settings.values.filter((v) => v.key.startsWith(`moved:${h.id}:`) && v.key.slice(-7) > since && v.key.slice(-7) !== (opened ? months[0].month : "")), (v) => v.value);
      earned += is - was - opened - moved + closed;
    }
  }
  return { since, change: round(change), saved: round(change - earned), earned: round(earned) };
}

// ---------------- The target ----------------

export type TargetPlan = { target: number; share: number; reached: boolean; month: string | null; sooner: string | null; extra: number };

const EXTRA = 10000;
const FAR = 600; // months: past this, no date is worth saying

// How many months until it is there, growing at GROWTH and with `each` added every month.
export function monthsTo(target: number, have: number, each: number): number | null {
  let total = have;
  for (let n = 0; n <= FAR; n++) {
    if (total >= target) return n;
    total += (total * GROWTH) / 1200 + each;
  }
  return null;
}

export function targetPlan(data: MoneyData): TargetPlan | null {
  const target = valueOf(data.settings, "target");
  if (!target) return null;
  const have = everything(data);
  const each = valueOf(data.settings, "goal") ?? 0;
  const at = (n: number | null) => (n === null ? null : shiftMonth(monthOf(data.today), n));
  return { target, share: have / target, reached: have >= target, month: at(monthsTo(target, have, each)), sooner: at(monthsTo(target, have, each + EXTRA)), extra: EXTRA };
}

// ---------------- What can be used ----------------

// PF, PPF and NPS are locked until you're older, unless you said otherwise about the account.
const LOCKED_NAME = /\b(nps|ppf|epf|vpf|pf|pension)\b/i;
export const isLocked = (h: Holding, categories: { id: string }[]) => h.locked ?? (categoryOf(h, categories) === "pf-ppf" || LOCKED_NAME.test(h.name));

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
