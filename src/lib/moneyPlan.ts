import { ME, entryOf, normalizeName, valueOf, type CategoryId, type Txn } from "@/lib/money";
import { addDays, balanceOf, billsToCome, dateOf, daysFrom, freeToSpend, monthFlow, notRecordedIn, partMonth, perMonth, round, savingAccounts, spendAccount, sum, type Entry, type Free, type MoneyData } from "@/lib/moneyNow";
import { daysInMonth, holdingValue, monthOf, shiftMonth } from "@/lib/savingsMath";

// A month's plan: what you want to save comes first, the rest is what the family home and you can spend. And when the next
// check-in is due. Pure, like moneyNow.
//
// The rules (see CLAUDE.md, "Money: Now, Spending, Your money"):
//  - Spent = payments and bills recorded + what left the bank without a record. Balances decide, so payments can be missing.
//  - The month is the calendar month, whatever day the salary comes.
//  - What is still free is the lower of the plan and the everyday part of the bank; a sweep-in FD never counts.

// ---------------- Family home or you ----------------

const HOME: CategoryId[] = ["groceries", "bills", "education", "family"];
export const homeKey = (payee: string) => `home:${normalizeName(payee)}`;
export const homeByCategory = (category: CategoryId) => HOME.includes(category);

// Whether spending was for the family home: what you said, then what you said about the payee, then who paid and on what.
export function homeOf(data: Pick<MoneyData, "settings">, t: Pick<Txn, "home" | "payee" | "personId" | "category">): boolean {
  if (t.home !== undefined) return t.home;
  const rule = entryOf(data.settings, homeKey(t.payee));
  return rule ? rule.value === 1 : t.personId !== ME || homeByCategory(t.category);
}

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

export type CategoryRow = { id: CategoryId; amount: number; count: number; payees: string[] };

// One side's spending by category, biggest first, with who got it.
export function categoriesOf(data: MoneyData, plan: MonthPlan, side: Side): CategoryRow[] {
  const rows = new Map<CategoryId, CategoryRow>();
  for (const e of plan.entries) {
    if (sideOf(data, e) !== side) continue;
    const r = rows.get(e.category) ?? { id: e.category, amount: 0, count: 0, payees: [] };
    rows.set(e.category, { ...r, amount: round(r.amount + e.amount), count: r.count + 1, payees: r.payees.includes(e.payee) ? r.payees : [...r.payees, e.payee] });
  }
  return [...rows.values()].sort((a, b) => b.amount - a.amount);
}

// ---------------- Check-ins ----------------

export type CheckIn = {
  kind: "week" | "month"; // month: the first one of a month, with every account
  due: boolean; // Sunday has come and nothing was typed since
  next: string; // the Sunday it is (or was) for
  numbers: number; // how many there are to type
};

// Accounts whose value only you know: not FDs (worked out), not the bank you spend from (typed each week).
export const typedAccounts = (data: MoneyData) => {
  const month = monthOf(data.today);
  return savingAccounts(data).filter((h) => !h.fd && h.spend !== "bank" && (!h.archivedMonth || h.archivedMonth >= month));
};

// Check-ins are on Sundays. Null until there is an account you spend from.
export function checkIn(data: MoneyData): CheckIn | null {
  if (!spendAccount(data.savings, "bank")) return null;
  const month = monthOf(data.today);
  const accounts = typedAccounts(data);
  const waiting = accounts.some((h) => !data.savings.snapshots.some((s) => s.id === `${h.id}:${month}`));
  const sunday = addDays(data.today, -new Date(`${data.today}T00:00:00Z`).getUTCDay());
  const bank = balanceOf(data, "bank");
  const due = !bank || daysFrom(sunday, dateOf(bank.at)) < 0;
  return { kind: waiting ? "month" : "week", due, next: due ? sunday : addDays(sunday, 7), numbers: waiting ? accounts.length + 1 : 1 };
}

// What an account held when it was last typed before this month.
export const heldBefore = (data: MoneyData, id: string) => holdingValue(data.savings.holdings.find((h) => h.id === id)!, shiftMonth(monthOf(data.today), -1), data.savings.snapshots);
