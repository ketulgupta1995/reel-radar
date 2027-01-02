import type { StatementApp } from "@/lib/money/gpayStatement";
import { ME, entryOf, isImported, isTheirs, normalizeName, spentOf, unnamed, valueOf, type CategoryId, type MoneySettings, type Txn, type Value } from "@/lib/money/money";
import type { BigExpense, Holding, Recurring, SavingsDoc } from "@/lib/money/savings";
import { daysInMonth, keptBy, monthOf, monthsBetween, paymentsFor, recurringActiveIn, recurringChecklist, saveEachMonth, shiftMonth, taxRate, termEnd, tickedWithoutPayment, upcomingExpenses } from "@/lib/money/savingsMath";

// What the Money screens say, worked out from payments, bills, balances and big expenses together.
// Pure: `now` (ms) and `today` (YYYY-MM-DD, local) are passed in, nothing is stored, nothing is rounded.
//
// The rules (see docs/money/screens.md):
//  - A balance you typed is the truth at that moment. Only what happened after it moves the number.
//  - A bill that is ticked but has no payment here still took money out of the bank.
//  - Money kept for big expenses sits in the same bank account, in its sweep-in FD first, so only what doesn't fit there is
//    taken off the everyday part.

export type MoneyData = { settings: MoneySettings; txns: Txn[]; savings: SavingsDoc; today: string; now: number };

const DAY = 86400000;
export const round = (n: number) => Math.round(n * 100) / 100;
export const sum = <T>(list: T[], of: (x: T) => number) => list.reduce((n, x) => n + of(x), 0);
export const dayMs = (date: string, time = "00:00") => new Date(`${date}T${time}:00`).getTime();
export const daysFrom = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dateOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------------- Payday ----------------

export type Period = {
  set: boolean; // a salary and its day are known
  payMonth: string; // the month whose salary is the latest one due
  arrived: boolean; // that salary has come (always true when nothing is set)
  start: string; // the payday this stretch of money began on
  until: string; // the next payday; today or earlier when the salary is due and not here
  days: number; // days left, today included; 0 while the salary is late
};

export const salaryDay = (settings: MoneySettings): number | undefined => valueOf(settings, "salaryDay");
export const paydayIn = (month: string, day: number) => `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, "0")}`;

export function period({ settings, today }: Pick<MoneyData, "settings" | "today">): Period {
  const day = salaryDay(settings) ?? 1;
  const set = salaryDay(settings) !== undefined && valueOf(settings, "income") !== undefined;
  const month = monthOf(today);
  const payMonth = today >= paydayIn(month, day) ? month : shiftMonth(month, -1);
  const arrived = !set || entryOf(settings, `salary:${payMonth}`) !== undefined;
  const start = paydayIn(arrived ? payMonth : shiftMonth(payMonth, -1), day);
  const until = paydayIn(arrived ? shiftMonth(payMonth, 1) : payMonth, day);
  return { set, payMonth, arrived, start, until, days: arrived ? daysFrom(today, until) : 0 };
}

// Older salaries count as come: only the latest one is ever waited for.
const salaryIn = (p: Period) => (month: string) => month < p.payMonth || (month === p.payMonth && p.arrived);

// ---------------- Accounts you spend from ----------------

export const spendAccount = (savings: SavingsDoc, kind: "bank" | "cash"): Holding | undefined => savings.holdings.find((h) => h.spend === kind && !h.archivedMonth);

// A payment with no time counts from the start of its day, so a balance typed that day covers it.
export const txnMs = (t: Txn) => dayMs(t.date, t.time);

// Cash is only its own pot once it has been counted. Until then there is nothing for a cash payment to come out of, so one
// counts as paid from the bank; so does one from before the first count.
export function withoutUncountedCash(savings: SavingsDoc, txns: Txn[]): Txn[] {
  const first = Math.min(...(spendAccount(savings, "cash")?.balances ?? []).map((b) => b.at));
  return txns.map((t) => (t.source === "cash" && !(txnMs(t) > first) ? { ...t, source: "manual" as const } : t));
}

// What a payment does to your bank account. One from a family member's own statement never touches it.
export function bankMove(t: Txn): number {
  if (t.cashOut) return -t.amount;
  if (t.source === "cash") return 0;
  if (t.kind === "settlement") return -t.amount;
  if (isTheirs(t)) return 0;
  if (t.kind === "income") return t.amount;
  if (t.kind !== "transfer") return -spentOf(t);
  return t.dir === "in" ? t.amount : t.dir === "out" || t.saved ? -t.amount : 0;
}

export function cashMove(t: Txn): number {
  if (t.cashOut) return t.amount;
  if (t.source !== "cash") return 0;
  return t.kind === "settlement" ? -t.amount : t.kind === "income" ? t.amount : -spentOf(t);
}

// Which month's salary an income payment is, if it is one: about the amount set, and within days of that payday. The salary
// is counted from Settings and "Yes, it came", so the same money seen on a statement isn't counted again.
export function salaryMonth(settings: MoneySettings, t: Txn): string | undefined {
  if (t.kind !== "income" || t.personId !== ME || t.source === "cash") return undefined;
  const day = salaryDay(settings);
  const m = monthOf(t.date);
  return (day === undefined ? [m] : [m, shiftMonth(m, 1), shiftMonth(m, -1)]).find((month) => {
    const salary = entryOf(settings, `salary:${month}`)?.value ?? valueOf(settings, "income");
    if (!salary || Math.abs(t.amount - salary) > salary / 10) return false;
    const off = day === undefined ? 0 : daysFrom(paydayIn(month, day), t.date);
    return off >= -7 && off <= 10;
  });
}

export function nearestPayday(settings: MoneySettings, date: string): string {
  const m = monthOf(date);
  const off = (month: string) => Math.abs(daysFrom(paydayIn(month, salaryDay(settings) ?? 1), date));
  return [m, shiftMonth(m, 1), shiftMonth(m, -1)].sort((a, b) => off(a) - off(b))[0];
}

const MOVED = /^moved:(.+):\d{4}-\d{2}$/;

// What you said you put into other accounts, less what payments here already show going there in the month before, so a
// SIP on a statement isn't taken off the bank twice.
function movedOut(data: MoneyData, inside: (at: number) => boolean): number[] {
  const byTime = new Map<number, number>();
  for (const v of data.settings.values) {
    const at = v.at ?? v.updatedAt;
    if (MOVED.test(v.key) && inside(at)) byTime.set(at, (byTime.get(at) ?? 0) + v.value);
  }
  const sips = new Set(data.savings.recurring.filter((r) => r.kind === "saving").map((r) => r.id));
  return [...byTime].map(([at, total]) => {
    const months = [monthOf(dateOf(at)), shiftMonth(monthOf(dateOf(at)), -1)];
    const paid = new Set(months.flatMap((m) => [...paidIn(data, m)].flatMap(([id, t]) => (sips.has(id) ? t.id : []))));
    const seen = sum(data.txns.filter((t) => t.dir !== "in" && ((t.kind === "transfer" && t.saved) || paid.has(t.id)) && txnMs(t) <= at && txnMs(t) > at - 31 * DAY), (t) => t.amount);
    return -(total > 0 ? Math.max(0, total - seen) : total);
  });
}

// Money that went between the bank and your other accounts without being a payment: what you said you put in or took out,
// and FDs that started or were cashed in. A renewal moves nothing, and an FD with its own transfer here isn't counted twice.
function transfersBetween(data: MoneyData, inside: (at: number) => boolean): number[] {
  const { holdings } = data.savings;
  const renewals = new Set(holdings.map((h) => h.renewedTo));
  const recorded = (amount: number, date: string) => data.txns.some((t) => t.kind === "transfer" && bankMove(t) !== 0 && Math.abs(t.amount - amount) < 1 && Math.abs(daysFrom(t.date, date)) <= 3);
  return [
    ...movedOut(data, inside),
    ...holdings.flatMap((h) => {
      if (!h.fd) return [];
      const out = !renewals.has(h.id) && inside(dayMs(h.fd.start)) && !recorded(h.fd.deposit, h.fd.start) ? [-h.fd.deposit] : [];
      const end = h.archivedMonth && !h.renewedTo ? termEnd({ ...h.fd, autoRenew: false }, h.fd.start, 0) : null;
      return end && inside(dayMs(end.date)) && !recorded(end.before, end.date) ? [...out, end.before] : out;
    }),
  ];
}

// Every move in (over 0) and out (under 0) of an account after `from` and up to `to`.
export function movesIn(data: MoneyData, kind: "bank" | "cash", from: number, to: number): number[] {
  const move = kind === "bank" ? bankMove : cashMove;
  const inside = (at: number) => at > from && at <= to;
  const confirmed = (t: Txn) => {
    const month = salaryMonth(data.settings, t);
    return month !== undefined && entryOf(data.settings, `salary:${month}`) !== undefined;
  };
  const moves = data.txns.filter((t) => inside(txnMs(t)) && !(kind === "bank" && confirmed(t))).map(move).filter(Boolean);
  if (kind === "cash") return moves;
  for (const v of data.settings.values) if (/^salary:\d{4}-\d{2}$/.test(v.key) && inside(v.at ?? v.updatedAt)) moves.push(v.value);
  // Ticked by hand and paid some way no statement shows.
  const { recurring, ticks } = data.savings;
  for (let m = shiftMonth(monthOf(dateOf(from)), -1); m <= shiftMonth(monthOf(dateOf(to)), 1); m = shiftMonth(m, 1)) moves.push(...tickedWithoutPayment(recurring, m, ticks, data.txns).filter((x) => inside(x.at)).map((x) => -x.item.amount));
  return [...moves, ...transfersBetween(data, inside)];
}
const movesBetween = (data: MoneyData, kind: "bank" | "cash", from: number, to: number) => sum(movesIn(data, kind, from, to), (n) => n);

export type Balance = { id: string; name: string; value: number; typed: number; at: number; daysOld: number };

// What an account holds now: the last balance typed, and everything recorded since.
export function balanceOf(data: MoneyData, kind: "bank" | "cash"): Balance | null {
  const account = spendAccount(data.savings, kind);
  const last = account?.balances?.at(-1);
  if (!account || !last) return null;
  return { id: account.id, name: account.name, value: round(last.value + movesBetween(data, kind, last.at, data.now)), typed: last.value, at: last.at, daysOld: daysFrom(dateOf(last.at), data.today) };
}

// ---------------- Counting spending from a day ----------------

// Set by Start fresh, `at` = the start of that day. The payments before it are deleted, so what the balances did before it
// says nothing about spending. The balances themselves stay.
export const FRESH_KEY = "spend:from";
export const countedFrom = (data: Pick<MoneyData, "settings">): number => entryOf(data.settings, FRESH_KEY)?.at ?? 0;
// A month before the one Start fresh was pressed in: whatever is left of it says nothing about what was saved or what is
// usual, unless a bank statement has all of it. That month itself is whole, since the payments kept are all of it so far.
export const partMonth = (data: Pick<MoneyData, "settings">, month: string) => countedFrom(data) > 0 && month < monthOf(dateOf(countedFrom(data))) && valueOf(data.settings, `cover:icici:${ME}:${month}`) !== daysInMonth(month);
const countedBalances = (data: MoneyData) => (spendAccount(data.savings, "bank")?.balances ?? []).filter((b) => b.at >= countedFrom(data));

export type Unrecorded = { accountId: string; from: number; to: number; should: number; really: number; missing: number };

// Between two typed balances: what the later one should have been from the payments here, and what's missing. It looks
// back to the first balance of this stretch of money, so typing again doesn't hide a gap nobody has explained.
export function unrecorded(data: MoneyData): Unrecorded | null {
  const account = spendAccount(data.savings, "bank");
  const list = countedBalances(data);
  const last = list.at(-1);
  if (!account || !last || list.length < 2) return null;
  const before = list.slice(0, -1);
  const start = dayMs(period(data).start) + DAY;
  const first = before.filter((b) => b.at <= start).at(-1) ?? before[0];
  const should = round(first.value + movesBetween(data, "bank", first.at, last.at));
  return { accountId: account.id, from: first.at, to: last.at, should, really: last.value, missing: round(should - last.value) };
}

// Payments with no time on the day a balance was typed count as already in it. These are the ones on the day a stretch that
// doesn't add up began, and the time that puts one after that balance instead.
export function sameDayPayments(data: MoneyData, from: number): { after: string; txns: Txn[] } {
  const next = new Date(from + 60000);
  const after = `${String(next.getHours()).padStart(2, "0")}:${String(next.getMinutes()).padStart(2, "0")}`;
  const date = dateOf(from);
  if (dateOf(next.getTime()) !== date) return { after, txns: [] };
  return { after, txns: data.txns.filter((t) => t.date === date && !isImported(t) && bankMove(t) !== 0 && (!t.time || t.time === after)) };
}

export type Gap = { from: number; to: number; came: number; left: number; missing: number }; // left: payments recorded; missing: under 0 when more is there than expected

const gapsKept = new WeakMap<MoneyData, Gap[]>();
// Each stretch between one typed bank balance and the next: what is recorded, and what left without a record.
export function gaps(data: MoneyData): Gap[] {
  const had = gapsKept.get(data);
  if (had) return had;
  const list = countedBalances(data);
  const income = valueOf(data.settings, "income") ?? Infinity;
  const out = list.slice(1).map((b, i): Gap => {
    const a = list[i];
    const moves = movesIn(data, "bank", a.at, b.at);
    const came = round(sum(moves.filter((n) => n > 0), (n) => n));
    const left = round(-sum(moves.filter((n) => n < 0), (n) => n));
    const missing = round(a.value + came - left - b.value);
    // Half a salary more than expected: the salary came and nobody said so.
    return missing <= -income / 2 ? { from: a.at, to: b.at, came: round(came + income), left, missing: round(missing + income) } : { from: a.at, to: b.at, came, left, missing };
  });
  gapsKept.set(data, out);
  return out;
}

// What left the bank in a month without a record. A stretch over a month's end is shared by its days in each.
export function notRecordedIn(data: MoneyData, month: string): number {
  const [start, end] = [dayMs(`${month}-01`), dayMs(`${shiftMonth(month, 1)}-01`)];
  const total = sum(gaps(data), (g) => (g.missing * Math.max(0, Math.min(g.to, end) - Math.max(g.from, start))) / (g.to - g.from));
  return total >= 100 ? round(total) : 0;
}

// The data as it would be with this bank balance typed now. A jump about the size of a salary that is due means it came.
export function withBalance(data: MoneyData, value: number): { data: MoneyData; salary: Omit<Value, "updatedAt"> | null } {
  const account = spendAccount(data.savings, "bank");
  if (!account) return { data, salary: null };
  const p = period(data);
  const was = balanceOf(data, "bank");
  const income = valueOf(data.settings, "income") ?? 0;
  const salary = !p.arrived && was && value - was.value >= income / 2 ? { key: `salary:${p.payMonth}`, value: income, at: data.now - 1 } : null;
  const balances = [...(account.balances ?? []).filter((b) => dateOf(b.at) !== data.today), { at: data.now, value }];
  return {
    salary,
    data: {
      ...data,
      settings: salary ? { ...data.settings, values: [...data.settings.values, { ...salary, updatedAt: data.now }] } : data.settings,
      savings: { ...data.savings, holdings: data.savings.holdings.map((h) => (h === account ? { ...h, balances } : h)) },
    },
  };
}

// ---------------- Bills ----------------

export type BillRow = { item: Recurring; date: string; amount: number; guess: boolean };

// A screen asks for the same months many times, so each month's answers are kept as long as its data object lives.
export function perMonth<T>(work: (data: MoneyData, month: string) => T) {
  const kept = new WeakMap<MoneyData, Map<string, T>>();
  return (data: MoneyData, month: string): T => {
    const byMonth = kept.get(data) ?? new Map<string, T>();
    kept.set(data, byMonth);
    if (!byMonth.has(month)) byMonth.set(month, work(data, month));
    return byMonth.get(month)!;
  };
}

const paidIn = perMonth((data, month) => paymentsFor(data.savings.recurring, month, data.savings.ticks, data.txns));

// What a bill will probably be: the average of its last three payments when they vary, else its own amount.
export function billGuess(data: MoneyData, item: Recurring, month: string): { amount: number; guess: boolean } {
  const past = [1, 2, 3].flatMap((n) => paidIn(data, shiftMonth(month, -n)).get(item.id)?.amount ?? []);
  if (past.length < 2 || past.every((a) => a === past[0])) return { amount: item.amount, guess: false };
  // A price that went up once and stayed isn't a guess either.
  if (past[0] === past[1]) return { amount: past[0], guess: false };
  return { amount: Math.round(sum(past, (a) => a) / past.length / 10) * 10, guess: true };
}

// Bills and SIPs not paid yet that fall due before `until` (and, for months before today's, on or after `from`).
export function billsToCome(data: MoneyData, from: string, until: string): BillRow[] {
  const { recurring, ticks } = data.savings;
  const out: BillRow[] = [];
  for (let m = monthOf(from); m <= monthOf(until); m = shiftMonth(m, 1)) {
    const list = recurringChecklist(recurring, m, ticks, data.txns);
    for (const row of [...list.expense.rows, ...list.saving.rows]) {
      const date = `${m}-${String(row.day).padStart(2, "0")}`;
      if (row.state.paid || date >= until || dayMs(date) < countedFrom(data) || (m < monthOf(data.today) && date < from)) continue;
      out.push({ item: row.item, date, ...billGuess(data, row.item, m) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.item.name.localeCompare(b.item.name));
}

export type PriceChange = { item: Recurring; was: number; now: number };

// A bill that always cost the same and now costs something else.
export function priceChanges(data: MoneyData, month: string): PriceChange[] {
  return data.savings.recurring.flatMap((item) => {
    const now = paidIn(data, month).get(item.id)?.amount;
    if (item.kind !== "expense" || now === undefined) return [];
    const past = [1, 2].flatMap((n) => paidIn(data, shiftMonth(month, -n)).get(item.id)?.amount ?? []);
    if (!past.length || past.some((a) => a !== past[0]) || past[0] === now) return [];
    return [{ item, was: past[0], now }];
  });
}

export type BillIdea = { payee: string; key: string; amount: number; day: number; since: string }; // since: the first of the three months

// Someone you've paid about the same, about the same day, three months running, who isn't a bill yet.
export function billIdeas(data: MoneyData): BillIdea[] {
  const last = monthOf(data.today);
  const months = [0, 1, 2, 3].map((n) => shiftMonth(last, -n));
  const taken = new Set(months.flatMap((m) => [...paidIn(data, m).values()].map((t) => t.id)));
  // A bill added from now on has matched nothing yet, so its name counts too.
  const named = data.savings.recurring.map((r) => normalizeName(r.match ?? r.name)).filter(Boolean);
  const byPayee = new Map<string, Txn[]>();
  for (const t of data.txns) {
    const key = normalizeName(t.payee);
    if (!key || unnamed(t) || t.kind !== "spend" || t.personId !== ME || t.source === "cash" || t.oneOff || t.unknown || !months.includes(monthOf(t.date))) continue;
    byPayee.set(key, [...(byPayee.get(key) ?? []), t]);
  }
  const out: BillIdea[] = [];
  for (const [key, list] of byPayee) {
    if (list.some((t) => taken.has(t.id)) || named.some((n) => ` ${key} `.includes(` ${n} `)) || entryOf(data.settings, `notbill:${key}`)) continue;
    const run = [months.slice(0, 3), months.slice(1, 4)].map((ms) => ms.map((m) => list.filter((t) => monthOf(t.date) === m))).find((g) => g.every((x) => x.length === 1));
    if (!run || list.some((t) => list.some((u) => u !== t && monthOf(u.date) === monthOf(t.date)))) continue;
    const pays = run.map((g) => g[0]);
    const amounts = pays.map((t) => t.amount).sort((a, b) => a - b);
    const days = pays.map((t) => Number(t.date.slice(8)));
    if (amounts[0] < 50 || amounts[2] > amounts[0] * 1.15 || Math.max(...days) - Math.min(...days) > 4) continue;
    out.push({ payee: pays[0].payee, key, amount: pays[0].amount, day: days.sort((a, b) => a - b)[1], since: monthOf(pays[2].date) });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

// ---------------- Big-expense money ----------------

export type KeptRow = BigExpense & { keptNow: number; each: number; monthsLeft: number };

// Every big expense still to pay, with what is kept for it now and what to keep from each salary.
export function keptRows(data: MoneyData): KeptRow[] {
  const p = period(data);
  return upcomingExpenses(data.savings.expenses, p.payMonth).map((e) => ({ ...e, keptNow: keptBy(e, p.payMonth, salaryIn(p)), each: saveEachMonth(e, p.payMonth) }));
}
export const keptTotal = (data: MoneyData) => round(sum(keptRows(data), (e) => e.keptNow));
export const keepEach = (data: MoneyData) => sum(keptRows(data), (e) => e.each);

// Share an amount already kept between the expenses: the soonest are filled first, in proportion to how near they are.
export function shareKept(expenses: BigExpense[], amount: number, month: string): Record<string, number> {
  const open = expenses.filter((e) => !e.paidOn);
  // What each would have by now with an even pace over a year, used as its weight.
  const weight = (e: BigExpense) => e.amount * Math.max(0.05, 1 - Math.max(0, monthsBetween(month, e.due)) / 12);
  const out: Record<string, number> = Object.fromEntries(open.map((e) => [e.id, 0]));
  let left = Math.min(amount, sum(open, (e) => e.amount));
  for (let pass = 0; pass < open.length + 1 && left > 0.5; pass++) {
    const room = open.filter((e) => out[e.id] < e.amount);
    const all = sum(room, weight);
    const give = left;
    for (const e of room) {
      const part = Math.min(e.amount - out[e.id], (give * weight(e)) / all);
      out[e.id] += part;
      left -= part;
    }
  }
  const whole = Object.fromEntries(Object.entries(out).map(([id, n]) => [id, Math.floor(n)]));
  // The rupees lost to rounding go to the first one with room for them.
  const lost = Math.round(Math.min(amount, sum(open, (e) => e.amount)) - sum(Object.values(whole), (n) => n));
  const first = open.find((e) => whole[e.id] + lost <= e.amount);
  if (first && lost > 0) whole[first.id] += lost;
  return whole;
}

// ---------------- Free in the bank ----------------

export type Free = {
  known: boolean; // a bank balance was typed, so this is real money and not just the plan
  bank: Balance | null;
  cash: Balance | null;
  sweep: number; // of the bank's balance, what sits in its sweep-in FD: never counted as spending money
  have: number; // the rest of it, and cash
  bills: BillRow[];
  billsTotal: number;
  kept: number; // kept for big expenses, the part the sweep-in FD doesn't hold
  free: number;
};

// The part of a balance that is in the account's sweep-in FD: everything over its everyday part.
export const sweepOf = (h: Holding | undefined, balance: number) => (h?.everyday === undefined ? 0 : Math.max(0, round(balance - h.everyday)));

export function freeToSpend(data: MoneyData): Free {
  const bank = balanceOf(data, "bank");
  const cash = balanceOf(data, "cash");
  const month = monthOf(data.today);
  const bills = billsToCome(data, `${month}-01`, `${shiftMonth(month, 1)}-01`);
  const sweep = sweepOf(spendAccount(data.savings, "bank"), bank?.value ?? 0);
  const have = round((bank?.value ?? 0) - sweep + (cash?.value ?? 0));
  const billsTotal = round(sum(bills, (b) => b.amount));
  const kept = Math.max(0, round(keptTotal(data) - sweep));
  return { known: !!bank, bank, cash, sweep, have, bills, billsTotal, kept, free: round(have - billsTotal - kept) };
}

// ---------------- A month ----------------

export type MonthFlow = {
  month: string;
  income: number;
  bills: number; // bills paid (matched payments, the Bills category, and ticked ones no payment shows)
  daily: number;
  oneOffs: number;
  saved: number; // moved into savings
  spent: number; // bills + daily + one-offs
  dailyTxns: Txn[];
  oneOffTxns: Txn[];
  byCategory: Partial<Record<CategoryId, number>>; // of daily spending
  all: Partial<Record<CategoryId, number>>; // of everything spent (what a category's limit counts)
  entries: Entry[]; // everything in `spent`, dated, so it can be added up between any two days
};
// `txn` is missing for a bill ticked as paid that no payment shows; it counts on the day it was due.
export type Entry = { date: string; amount: number; part: "bills" | "daily" | "oneOff"; category: CategoryId; personId: string; payee: string; txn?: Txn };

export const monthFlow = perMonth((data, month): MonthFlow => {
  const { recurring, ticks } = data.savings;
  const kindOf = new Map([...paidIn(data, month)].map(([id, t]) => [t.id, recurring.find((r) => r.id === id)!.kind]));
  const f: MonthFlow = { month, income: entryOf(data.settings, `salary:${month}`)?.value ?? valueOf(data.settings, "income") ?? 0, bills: 0, daily: 0, oneOffs: 0, saved: 0, spent: 0, dailyTxns: [], oneOffTxns: [], byCategory: {}, all: {}, entries: [] };
  const count = (t: Pick<Txn, "category" | "personId" | "date" | "payee">, amount: number, part: Entry["part"], txn?: Txn) => {
    f.entries.push({ date: t.date, amount, part, category: t.category, personId: t.personId, payee: t.payee, ...(txn && { txn }) });
    f.all[t.category] = round((f.all[t.category] ?? 0) + amount);
  };
  for (const t of data.txns) {
    if (monthOf(t.date) !== month) continue;
    const item = kindOf.get(t.id);
    const spent = spentOf(t);
    if (t.kind === "income" && t.personId === ME) f.income += salaryMonth(data.settings, t) ? 0 : t.amount;
    else if (item === "saving" || (t.kind === "transfer" && t.saved)) f.saved += t.dir === "in" ? -t.amount : t.amount;
    else if (item === "expense" && (spent || t.kind === "transfer")) {
      f.bills += t.amount;
      count(t, t.amount, "bills", t);
    } else if (spent) {
      count(t, spent, t.oneOff ? "oneOff" : t.category === "bills" ? "bills" : "daily", t);
      if (t.oneOff) {
        f.oneOffs += spent;
        f.oneOffTxns.push(t);
      } else if (t.category === "bills") f.bills += spent;
      else {
        f.daily += spent;
        f.dailyTxns.push(t);
        f.byCategory[t.category] = round((f.byCategory[t.category] ?? 0) + spent);
      }
    }
  }
  for (const { item } of tickedWithoutPayment(recurring, month, ticks, data.txns)) {
    if (item.kind === "saving") f.saved += item.amount;
    else {
      f.bills += item.amount;
      count({ category: item.category ?? "bills", personId: ME, date: paydayIn(month, item.day), payee: item.name }, item.amount, "bills");
    }
  }
  for (const k of ["income", "bills", "daily", "oneOffs", "saved"] as const) f[k] = round(f[k]);
  f.spent = round(f.bills + f.daily + f.oneOffs);
  return f;
});

// ---------------- Statements: what has been imported ----------------

export type Source = { key: string; app: StatementApp; person: string; upTo: string; months: Map<string, { day: number; sure: boolean }> };
const COVER = /^cover:(gpay|paytm|icici):(.+):(\d{4}-\d{2})$/;

// Your Google Pay and Paytm and how far it has been imported: from the statements' own dates, or, for imports
// from before those were kept, from the last payment seen.
export function sources(data: MoneyData): Source[] {
  const out = new Map<string, Source>();
  const note = (app: Source["app"], person: string, month: string, day: number, sure: boolean) => {
    const key = `${app}:${person}`;
    const s = out.get(key) ?? { key, app, person, upTo: "", months: new Map() };
    const had = s.months.get(month);
    s.months.set(month, { day: Math.max(day, had?.day ?? 0), sure: sure || !!had?.sure });
    const date = `${month}-${String(day).padStart(2, "0")}`;
    if (date > s.upTo) s.upTo = date;
    out.set(key, s);
  };
  for (const t of data.txns) if (isImported(t) && !isTheirs(t) && t.personId === ME && t.source !== "manual" && t.source !== "cash" && (spentOf(t) || t.kind === "income")) note(t.source, t.personId, monthOf(t.date), Number(t.date.slice(8)), false);
  for (const v of data.settings.values) {
    const m = v.key.match(COVER);
    if (m) note(m[1] as Source["app"], m[2], m[3], Math.min(v.value, daysInMonth(m[3])), true);
  }
  // Everything an app pays is on the bank's statement too, so an app isn't behind while the bank reaches as far.
  const bank = out.get(`icici:${ME}`)?.upTo ?? "";
  return [...out.values()].filter((s) => s.person === ME && (s.app === "icici" || s.upTo > bank)).sort((a, b) => a.key.localeCompare(b.key));
}

const QUIET_DAYS = 70; // an app nothing came from for this long isn't in use any more

export const statementGaps = (data: MoneyData, atLeast = 7): (Source & { days: number })[] =>
  sources(data)
    .map((s) => ({ ...s, days: daysFrom(s.upTo, data.today) }))
    .filter((s) => s.days >= atLeast && s.days <= QUIET_DAYS)
    .sort((a, b) => b.days - a.days);

// The apps a past month is missing part of.
export function monthGaps(data: MoneyData, month: string, from = sources(data)): Source[] {
  if (month >= monthOf(data.today)) return [];
  const end = daysInMonth(month);
  return from.filter((s) => {
    const first = [...s.months.keys()].sort()[0];
    if (month < first) return false;
    const m = s.months.get(month);
    const later = monthOf(s.upTo) > month;
    if (m?.sure) return m.day < end;
    // With no statement dates, a month is short when it stops weeks before its end though every other month runs to it.
    const others = [...s.months].flatMap(([k, v]) => (k !== month && k < monthOf(s.upTo) ? v.day : []));
    if (m) return later ? m.day < end - 14 && others.length > 1 && others.every((d) => d > 23) : m.day < end - 6;
    return !later && monthsBetween(monthOf(s.upTo), month) <= 2;
  });
}

// ---------------- Usual ----------------

export type Usual = { months: string[]; left: string[]; total: number; full: number; byCategory: Partial<Record<CategoryId, number>>; payees: Map<string, { amount: number; count: number }> };

// What daily spending usually is by `day` of the month: the last three complete months before `month`. `left` lists recent
// ones skipped because they aren't complete. Null when no month can be used.
export function usualBy(data: MoneyData, month: string, day: number): Usual | null {
  const from = sources(data);
  const months: string[] = [];
  const left: string[] = [];
  for (let n = 1; n <= 12 && months.length < 3; n++) {
    const m = shiftMonth(month, -n);
    if (partMonth(data, m) || !data.txns.some((t) => monthOf(t.date) === m && spentOf(t))) continue;
    if (monthGaps(data, m, from).length) left.push(m);
    else months.push(m);
  }
  if (!months.length) return null;
  const u: Usual = { months, left, total: 0, full: 0, byCategory: {}, payees: new Map() };
  for (const m of months) {
    const flow = monthFlow(data, m);
    u.full += flow.daily / months.length;
    for (const t of flow.dailyTxns) {
      if (Number(t.date.slice(8)) > day) continue;
      const part = spentOf(t) / months.length;
      u.total += part;
      u.byCategory[t.category] = (u.byCategory[t.category] ?? 0) + part;
      const key = `${t.category}:${normalizeName(t.payee)}`;
      const p = u.payees.get(key) ?? { amount: 0, count: 0 };
      u.payees.set(key, { amount: p.amount + part, count: p.count + 1 / months.length });
    }
  }
  return u;
}

export type PayeeRow = { payee: string; key: string; count: number; amount: number; usual: number; usualCount: number };

// Who a category's daily money went to in `month`, biggest first, against what each usually gets by now.
export function payeesIn(flow: MonthFlow, category: CategoryId, usual: Usual | null): PayeeRow[] {
  const rows = new Map<string, PayeeRow>();
  for (const t of flow.dailyTxns) {
    if (t.category !== category) continue;
    const key = normalizeName(t.payee);
    const u = usual?.payees.get(`${category}:${key}`);
    const row = rows.get(key) ?? { payee: t.payee, key, count: 0, amount: 0, usual: u?.amount ?? 0, usualCount: u?.count ?? 0 };
    rows.set(key, { ...row, count: row.count + 1, amount: round(row.amount + spentOf(t)) });
  }
  return [...rows.values()].sort((a, b) => b.amount - a.amount);
}

export type Forecast = { total: number; bills: number; daily: number };

// Where the month is heading: bills paid and to come, one-offs, and daily spending at its pace so far (in the first week,
// when a pace says little, what the rest of a usual month costs).
export function forecast(data: MoneyData): Forecast {
  const month = monthOf(data.today);
  const day = Number(data.today.slice(8));
  const flow = monthFlow(data, month);
  const bills = flow.bills + sum(billsToCome(data, `${month}-01`, `${shiftMonth(month, 1)}-01`).filter((b) => b.item.kind === "expense"), (b) => b.amount);
  const usual = day < 7 ? usualBy(data, month, day) : null;
  const daily = usual ? flow.daily + Math.max(0, usual.full - usual.total) : (flow.daily / day) * daysInMonth(month);
  return { bills, daily, total: bills + daily + flow.oneOffs };
}

// ---------------- Same payment, typed and imported ----------------

// For each payment about to be imported, the hand-typed one it probably is: the same amount, a day apart at most.
// A bank statement has everything, so whatever you typed must be on it: there, what kind you called it doesn't matter, and
// income (often typed from memory) may be off by a little.
export function typedTwins(incoming: Txn[], existing: Txn[]): Map<string, Txn> {
  const counted = (t: Txn) => t.kind === "spend" || t.kind === "settlement" || t.kind === "refund";
  const typed = existing.filter((t) => !isImported(t) && t.source !== "cash" && !t.unknown);
  // Whom it was for can differ (the statement doesn't know); money sent to one person is never money sent to another.
  const onePerson = (x: Txn, t: Txn) => x.kind !== "settlement" || t.kind !== "settlement" || x.personId === t.personId;
  const close = (x: Txn, t: Txn, amount: number, days: number) => Math.abs(x.amount - t.amount) < amount && Math.abs(daysFrom(x.date, t.date)) <= days;
  const isTwin = (x: Txn, t: Txn) =>
    t.source !== "icici" ? counted(x) && x.kind === t.kind && onePerson(x, t) && close(x, t, 0.5, 1)
    : t.kind === "income" ? x.kind === "income" && close(x, t, Math.max(1, t.amount * 0.03), 3)
    : sameWay(x, t) && onePerson(x, t) && close(x, t, 1, 1);
  const out = new Map<string, Txn>();
  const used = new Set<string>();
  const pairs = incoming
    .filter((t) => counted(t) || t.source === "icici")
    .flatMap((t) => typed.filter((x) => isTwin(x, t)).map((x) => ({ t, x, gap: Math.abs(daysFrom(x.date, t.date)) })))
    .sort((a, b) => a.gap - b.gap || a.t.id.localeCompare(b.t.id));
  for (const { t, x } of pairs) {
    if (out.has(t.id) || used.has(x.id)) continue;
    out.set(t.id, x);
    used.add(x.id);
  }
  // Left over on a bank statement: the same day and nearly the same amount is probably a slip in typing.
  for (const t of incoming) {
    if (t.source !== "icici" || out.has(t.id)) continue;
    const x = typed.filter((p) => !used.has(p.id) && sameWay(p, t) && onePerson(p, t) && close(p, t, t.amount * 0.05, 0)).sort((a, b) => Math.abs(a.amount - t.amount) - Math.abs(b.amount - t.amount))[0];
    if (x) out.set(t.id, x), used.add(x.id);
  }
  return out;
}

const sameWay = (x: Txn, t: Txn) => bankMove(x) !== 0 && Math.sign(bankMove(x)) === Math.sign(bankMove(t));

const LUMP_FROM = 1000; // small amounts add up to each other by chance
// Several payments typed as one: two to four on a bank statement, within three days, that add up to it. `twins` are taken.
export function typedLumps(incoming: Txn[], existing: Txn[], twins: Map<string, Txn>): Map<string, Txn> {
  const out = new Map<string, Txn>();
  const used = new Set([...twins.values()].map((x) => x.id));
  const typed = existing.filter((x) => !isImported(x) && !x.unknown && !used.has(x.id) && bankMove(x) < 0).sort((a, b) => b.amount - a.amount);
  for (const x of typed) {
    if (x.amount < LUMP_FROM) continue;
    const apart = (t: Txn) => Math.abs(daysFrom(x.date, t.date));
    const near = incoming
      .filter((t) => t.source === "icici" && sameWay(x, t) && !twins.has(t.id) && !out.has(t.id) && t.amount < x.amount && apart(t) <= 3)
      .sort((a, b) => apart(a) - apart(b) || b.amount - a.amount)
      .slice(0, 16);
    let best: { set: Txn[]; far: number } | null = null;
    const look = (from: number, set: Txn[], total: number) => {
      if (set.length > 1 && Math.abs(total - x.amount) < 1) {
        const far = sum(set, apart) + set.length / 10;
        if (!best || far < best.far) best = { set, far };
      }
      if (set.length === 4 || total >= x.amount + 1) return;
      for (let i = from; i < near.length; i++) look(i + 1, [...set, near[i]], total + near[i].amount);
    };
    look(0, [], 0);
    for (const t of (best as { set: Txn[] } | null)?.set ?? []) out.set(t.id, x);
  }
  return out;
}

// The imported payment with the typed one's note and category, remembering it so the import can be taken back.
export const joinTyped = (imported: Txn, typed: Txn): Txn => ({
  ...imported,
  category: typed.category,
  // What you said it was goes before what a bank's short name suggests.
  ...(imported.source === "icici" && imported.kind !== typed.kind && { kind: typed.kind, personId: typed.personId, saved: typed.saved, dir: typed.dir }),
  ...(!imported.time && typed.time && { time: typed.time }),
  ...(typed.note ? { note: typed.note } : !unnamed(typed) && normalizeName(typed.payee) !== normalizeName(imported.payee) ? { note: typed.payee } : {}),
  ...(typed.oneOff && { oneOff: true as const }),
  ...(typed.home !== undefined && { home: typed.home }),
  ...(typed.kind !== "settlement" && (typed.member ?? (typed.personId !== ME && typed.personId)) && { member: typed.member ?? typed.personId, home: true }),
  typed: { id: typed.id, payee: typed.payee, source: typed.source, category: typed.category, date: typed.date, ...(typed.note && { note: typed.note }), ...(typed.time && { time: typed.time }), ...(typed.amount !== imported.amount && { amount: typed.amount }) },
});

// ---------------- Rates and accounts ----------------

export const slabTax = (settings: MoneySettings) => taxRate(valueOf(settings, "taxSlab") ?? 30);
export const inflationOf = (settings: MoneySettings) => valueOf(settings, "inflation") ?? 5;
// What counts as savings: everything but cash in hand, which has no monthly values.
export const savingAccounts = (data: MoneyData): Holding[] => data.savings.holdings.filter((h) => h.spend !== "cash");
