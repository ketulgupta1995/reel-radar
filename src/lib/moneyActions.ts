"use client";

import { ME, addTxn, deleteTxn, entryOf, loadAllTxns, loadSettings, monthOf, normalizeName, putValues, replaceTxns, shiftMonth, updateTxn, valueOf, type Txn, type Value } from "@/lib/money";
import { CASH_ID, loadSavings, saveBalance, saveHolding, setKept, setSpendAccount, type SavingsDoc } from "@/lib/savings";
import { daysInMonth, withFdValues } from "@/lib/savingsMath";
import { getTodayDate, toDateString } from "@/lib/todos";
import { balanceOf, joinTyped, period, salaryMonth, shareKept, spendAccount, txnMs, unrecorded, type MoneyData } from "@/lib/moneyNow";

// What the Money screens do that touches more than one record. Each action reads the latest copy, makes its change with
// the helpers in money.ts and savings.ts (which save and queue the sync), and leaves the screen to reload.

export const loadMoneyData = (): MoneyData => ({ settings: loadSettings(), txns: loadAllTxns(), savings: withFds(loadSavings()), today: getTodayDate(), now: Date.now() });
// FDs are never typed in: their value each month is worked out.
const withFds = (d: SavingsDoc): SavingsDoc => ({ ...d, snapshots: withFdValues(d.holdings, d.snapshots, getTodayDate()) });

const timeOf = (ms: number) => new Date(ms).toTimeString().slice(0, 5);

// ---------------- Salary and balances ----------------

// "Yes, it came". If a balance typed on or after payday already looks like it has the salary in it, the salary counts as
// from before that balance, so it isn't added twice.
export function confirmSalary(amount: number): void {
  const data = loadMoneyData();
  const p = period(data);
  const bank = balanceOf(data, "bank");
  const list = spendAccount(data.savings, "bank")?.balances ?? [];
  const last = list.at(-1);
  // A statement may already show it: then it came at that moment, before any balance typed since.
  const seen = data.txns.find((t) => salaryMonth(data.settings, t) === p.payMonth);
  let at = seen ? txnMs(seen) : data.now;
  if (!seen && last && bank && toDateString(new Date(last.at)) >= p.until) {
    const u = unrecorded(data);
    // With one balance only there is nothing to compare: a balance smaller than half the salary can't hold it.
    if (last.value - (u?.should ?? 0) >= amount / 2) at = last.at - 1;
  }
  putValues([{ key: `salary:${p.payMonth}`, value: amount, at }]);
}

// Type what the bank (or cash) holds now. A jump about the size of the salary that is due means the salary has come.
export function typeBalance(kind: "bank" | "cash", value: number): void {
  const data = loadMoneyData();
  if (kind === "cash") return saveBalance(spendAccount(data.savings, "cash")?.id ?? CASH_ID, value);
  const account = spendAccount(data.savings, "bank");
  if (!account) return;
  const p = period(data);
  const was = balanceOf(data, "bank");
  const salary = valueOf(data.settings, "income") ?? 0;
  if (!p.arrived && was && value - was.value >= salary / 2) putValues([{ key: `salary:${p.payMonth}`, value: salary, at: data.now - 1 }]);
  saveBalance(account.id, value);
}

// The money that left the bank with no record: cash you took out, or spending nobody can place.
export function explainMissing(as: "cash" | "unknown"): void {
  const data = loadMoneyData();
  const u = unrecorded(data);
  if (!u || u.missing <= 0) return;
  const when = { date: toDateString(new Date(u.to)), time: timeOf(u.to), amount: u.missing, personId: ME, category: "other" as const };
  if (as === "unknown") return void addTxn({ ...when, payee: "Unknown spending", kind: "spend", oneOff: true, unknown: true });
  addTxn({ ...when, payee: "Cash taken out", kind: "transfer", dir: "out", cashOut: true });
  if (!spendAccount(data.savings, "cash")) saveBalance(CASH_ID, u.missing, u.to);
}

// Payments found later take the place of "unknown spending" already counted for the same stretch.
function shrinkUnknown(): void {
  const data = loadMoneyData();
  const u = unrecorded(data);
  if (!u || u.missing >= -0.5) return;
  let over = -u.missing;
  for (const t of data.txns.filter((x) => x.unknown && txnMs(x) > u.from && txnMs(x) <= u.to)) {
    if (over >= t.amount - 0.5) {
      deleteTxn(t);
      over -= t.amount;
    } else {
      updateTxn(t, { amount: Math.round((t.amount - over) * 100) / 100 });
      return;
    }
  }
}

// ---------------- Family ----------------

// Money sent to a family member. It settles everything, unless `rest` says how much stays owed.
export function payFamily(person: { id: string; name: string }, amount: number, rest = 0): Txn {
  return addTxn({ date: getTodayDate(), amount, payee: person.name, category: "family", kind: "settlement", personId: person.id, ...(rest > 0 && { owedAfter: rest }) });
}

// ---------------- Imports ----------------

export type ImportInput = { app: "gpay" | "paytm"; person: string; txns: Txn[]; moved: Txn[]; same: Map<string, Txn>; period?: { from: string; to: string } };

// Save a checked statement as one import that can be taken back. `same`: the hand-typed payment each imported one is.
// `moved`: payments already here as someone else's. The statement's dates are kept as what has been covered.
export function saveImport({ app, person, txns, moved, same, period: dates }: ImportInput): string {
  const batch = `${app}:${person}:${Date.now()}`;
  const joined = txns.map((t) => ({ ...(same.has(t.id) ? joinTyped(t, same.get(t.id)!) : t), batch }));
  const gone = txns.flatMap((t) => same.get(t.id) ?? []);
  replaceTxns([...joined, ...moved], gone);
  const settings = loadSettings();
  const entries: Omit<Value, "updatedAt">[] = [];
  if (dates && dates.from <= dates.to) {
    for (let m = monthOf(dates.from); m <= monthOf(dates.to); m = shiftMonth(m, 1)) {
      const key = `cover:${app}:${person}:${m}`;
      const had = valueOf(settings, key) ?? 0;
      const from = m === monthOf(dates.from) ? Number(dates.from.slice(8)) : 1;
      const to = m === monthOf(dates.to) ? Number(dates.to.slice(8)) : daysInMonth(m);
      if (from > had + 1 || to <= had) continue; // a hole before it, or nothing new
      entries.push({ key, value: to, batch, prev: had });
    }
  }
  if (entries.length) putValues(entries);
  shrinkUnknown();
  return batch;
}

export type PastImport = { batch: string; app: "gpay" | "paytm"; person: string; at: number; count: number };

// Imports that can still be taken back, newest first.
export function pastImports(txns: Txn[]): PastImport[] {
  const counts = new Map<string, number>();
  for (const t of txns) if (t.batch) counts.set(t.batch, (counts.get(t.batch) ?? 0) + 1);
  return [...counts]
    .flatMap(([batch, count]) => {
      const m = batch.match(/^(gpay|paytm):(.+):(\d+)$/);
      return m ? [{ batch, app: m[1] as PastImport["app"], person: m[2], at: Number(m[3]), count }] : [];
    })
    .sort((a, b) => b.at - a.at);
}

// Take an import back: its payments go, and the hand-typed ones it replaced return.
export function undoImport(batch: string): number {
  const gone = loadAllTxns().filter((t) => t.batch === batch);
  const back = gone.flatMap((t): Txn[] => {
    if (!t.typed) return [];
    const { typed, batch: _b, time: _t, note: _n, ...rest } = t; // eslint-disable-line @typescript-eslint/no-unused-vars
    return [{ ...rest, ...typed, date: typed.date ?? t.date, updatedAt: Date.now() }];
  });
  replaceTxns(back, gone);
  const covered = loadSettings().values.filter((v) => v.batch === batch);
  if (covered.length) putValues(covered.map((v) => (v.prev ? { key: v.key, value: v.prev } : { key: v.key, value: null })));
  return gone.length;
}

export const notABill = (payee: string): void => void putValues([{ key: `notbill:${normalizeName(payee)}`, value: 1 }]);

// ---------------- First time ----------------

export const SETUP_KEY = "setup:money";
export const isSetUp = (data: MoneyData) => entryOf(data.settings, SETUP_KEY) !== undefined;

// The three questions: the account you spend from (a new one when `accountName` is given), payday, and what is already
// kept for big expenses. The salary of the month under way counts as come.
export function finishSetup(input: { accountId?: string; accountName?: string; day?: number; income?: number; kept?: number }): void {
  const id = input.accountId ?? (input.accountName?.trim() ? saveHolding({ name: input.accountName.trim(), categoryId: "bank" }).id : undefined);
  if (id) setSpendAccount(id);
  const entries: Omit<Value, "updatedAt">[] = [{ key: SETUP_KEY, value: 1 }];
  if (input.income) entries.push({ key: "income", value: input.income });
  if (input.day) entries.push({ key: "salaryDay", value: input.day });
  putValues(entries);
  const data = loadMoneyData();
  const p = period(data);
  if (p.set && !p.arrived) putValues([{ key: `salary:${p.payMonth}`, value: valueOf(data.settings, "income")!, at: new Date(`${p.until}T00:00:00`).getTime() }]);
  if (input.kept !== undefined) setKept(shareKept(data.savings.expenses, input.kept, p.payMonth), p.payMonth);
}

