import { ME, entryOf, normalizeName, peopleOf, valueOf, type CategoryId, type Txn } from "@/lib/money/money";
import { billsToCome, freeToSpend, monthFlow, notRecordedIn, partMonth, perMonth, round, savingAccounts, sum, type Entry, type Free, type MoneyData } from "@/lib/money/moneyNow";
import { daysInMonth, holdingValue, monthOf, shiftMonth } from "@/lib/money/savingsMath";

// A month's plan: what you want to save comes first, the rest is what the family and you can spend. And whether
// this month's values are recorded. Pure, like moneyNow.
//
// The rules (see docs/money/screens.md):
//  - Spent = payments and bills recorded + what left the bank without a record. Balances decide, so payments can be missing.
//  - The month is the calendar month, whatever day the salary comes.
//  - What is still free is the lower of the plan and the everyday part of the bank; a sweep-in FD never counts.

// ---------------- Who it was for ----------------

const HOME: CategoryId[] = ["groceries", "bills", "education", "family"];
export const homeKey = (payee: string) => `home:${normalizeName(payee)}`;
export const homeByCategory = (category: CategoryId) => HOME.includes(category);

export const FAMILY = "family"; // everyone at home, no one in particular

// Whom a payment was for: FAMILY, one member's id, or ME. What you said, then what you said about the payee, then the category.
export function whoOf({ settings }: Pick<MoneyData, "settings">, t: Pick<Txn, "home" | "member" | "payee" | "personId" | "category"> & { kind?: Txn["kind"] }): string {
  const known = (id: string) => (peopleOf(settings).some((p) => p.id === id) ? id : FAMILY); // removed since: the family's
  if (t.kind === "settlement" && t.personId !== ME) return known(t.personId);
  if (t.member) return known(t.member);
  if (t.home === false) return ME;
  if (t.personId !== ME) return known(t.personId);
  if (t.home) return FAMILY;
  const rule = entryOf(settings, homeKey(t.payee));
  return (rule ? rule.value === 1 : homeByCategory(t.category)) ? FAMILY : ME;
}
export const homeOf = (...args: Parameters<typeof whoOf>): boolean => whoOf(...args) !== ME; // the family's amount covers its members

export type Side = "home" | "me" | "none"; // none: it left the bank and nobody said for whom
export const sideOf = (data: MoneyData, e: Entry): Side => (e.txn?.unknown && e.txn.home === undefined ? "none" : homeOf(data, e.txn ?? e) ? "home" : "me");

// ---------------- The month ----------------

export type MonthPlan = {
  month: string;
  salary: number;
  goal: number | undefined;
  budget: number | null; // salary - goal; without a goal, your spending limit
  spent: number;
  notRecorded: number;
  home: { spent: number; budget: number | undefined };
  me: { spent: number; budget: number | undefined };
  entries: Entry[];
  toCome: number; // bills (not SIPs) still due this month
  part: boolean; // before Start fresh, so nobody can say what was left of its budget
  left: number | null; // of the budget, those bills taken off
  saved: number; // salary - spent
};

export const monthPlan = perMonth((data, month): MonthPlan => {
  const { settings } = data;
  const flow = monthFlow(data, month);
  const salary = entryOf(settings, `salary:${month}`)?.value ?? valueOf(settings, "income") ?? 0;
  const goal = valueOf(settings, "goal");
  const budget = goal && salary > goal ? salary - goal : (valueOf(settings, "limit:total") ?? null);
  const by = { home: 0, me: 0, none: notRecordedIn(data, month) };
  for (const e of flow.entries) by[sideOf(data, e)] += e.amount;
  const forHome = valueOf(settings, "budget:home");
  const spent = round(by.home + by.me + by.none);
  const part = partMonth(data, month);
  const toCome = month === monthOf(data.today) ? round(sum(billsToCome(data, `${month}-01`, `${shiftMonth(month, 1)}-01`).filter((b) => b.item.kind === "expense"), (b) => b.amount)) : 0;
  return {
    month, salary, goal, budget, spent, toCome, part,
    notRecorded: round(by.none),
    home: { spent: round(by.home), budget: forHome },
    me: { spent: round(by.me), budget: budget !== null && forHome !== undefined && budget > forHome ? budget - forHome : undefined },
    entries: flow.entries,
    left: budget === null || part ? null : round(budget - spent - toCome),
    saved: round(salary - spent),
  };
});

export type StillFree = { plan: MonthPlan; bank: Free; amount: number | null; by: "plan" | "bank"; days: number; perDay: number; state: "good" | "fast" | "over" };

const FAST = 0.15; // spent this much more of the plan than of the month: a bit fast

// What is still free to spend this month. Null amount when there is no plan and no balance to go by.
export function stillFree(data: MoneyData): StillFree {
  const month = monthOf(data.today);
  const plan = monthPlan(data, month);
  const bank = freeToSpend(data);
  const by = plan.left === null || (bank.known && bank.free < plan.left) ? "bank" : "plan";
  const amount = by === "plan" ? plan.left : bank.known ? bank.free : null;
  const length = daysInMonth(month);
  const day = Number(data.today.slice(8));
  const days = length - day + 1;
  const fast = plan.budget !== null && plan.spent / plan.budget > day / length + FAST;
  return { plan, bank, amount, by, days, perDay: amount !== null && amount > 0 ? amount / days : 0, state: amount !== null && amount <= -1 ? "over" : fast ? "fast" : "good" };
}

// ---------------- Once a month ----------------

// Accounts whose value only you know: not FDs (worked out), not the bank you spend from (its statement says).
export const typedAccounts = (data: MoneyData) => {
  const month = monthOf(data.today);
  return savingAccounts(data).filter((h) => !h.fd && h.spend !== "bank" && (!h.archivedMonth || h.archivedMonth >= month));
};

// Whether this month's values are still to be recorded. Null when no account needs typing.
export function toRecord(data: MoneyData): { waiting: boolean } | null {
  const month = monthOf(data.today);
  const accounts = typedAccounts(data);
  return accounts.length ? { waiting: accounts.some((h) => !data.savings.snapshots.some((s) => s.id === `${h.id}:${month}`)) } : null;
}

// What an account held when it was last typed before this month.
export const heldBefore = (data: MoneyData, id: string) => holdingValue(data.savings.holdings.find((h) => h.id === id)!, shiftMonth(monthOf(data.today), -1), data.savings.snapshots);
