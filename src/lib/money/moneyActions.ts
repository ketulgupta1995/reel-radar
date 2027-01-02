"use client";

import type { StatementApp } from "@/lib/money/gpayStatement";
import { ME, addAlias, addTxn, deleteTxn, entryOf, loadAllTxns, loadSettings, monthKey, monthOf, normalizeName, putValues, replaceTxns, shiftMonth, syncMoney, updateTxn, valueOf, type Txn, type Value } from "@/lib/money/money";
import { CASH_ID, loadSavings, saveBalance, saveHolding, saveSnapshots, setKept, setSpendAccount, syncSavings, type SavingsDoc } from "@/lib/money/savings";
import { daysInMonth, withFdValues } from "@/lib/money/savingsMath";
import { flush } from "@/lib/sync";
import { getTodayDate, toDateString } from "@/lib/todos/todos";
import { ABOUT, ANSWER, LATER_DAYS, type About, type Answer, type TipId } from "@/lib/money/moneyTips";
import { FRESH_KEY, dayMs, gaps, joinTyped, period, nearestPayday, salaryMonth, shareKept, spendAccount, txnMs, unrecorded, withBalance, withoutUncountedCash, type MoneyData } from "@/lib/money/moneyNow";

// What the Money screens do that touches more than one record. Each action reads the latest copy, makes its change with
// the helpers in money.ts and savings.ts (which save and queue the sync), and leaves the screen to reload.

export function loadMoneyData(): MoneyData {
  const savings = withFds(loadSavings());
  return { settings: loadSettings(), txns: withoutUncountedCash(savings, loadAllTxns()), savings, today: getTodayDate(), now: Date.now() };
}
// FDs are never typed in: their value each month is worked out.
const withFds = (d: SavingsDoc): SavingsDoc => ({ ...d, snapshots: withFdValues(d.holdings, d.snapshots, getTodayDate()) });

const timeOf = (ms: number) => new Date(ms).toTimeString().slice(0, 5);

// ---------------- Salary and balances ----------------

// Type what the bank (or cash) holds now. A jump about the size of the salary that is due means the salary has come.
export function typeBalance(kind: "bank" | "cash", value: number): void {
  const data = loadMoneyData();
  if (kind === "cash") return saveBalance(spendAccount(data.savings, "cash")?.id ?? CASH_ID, value);
  const account = spendAccount(data.savings, "bank");
  if (!account) return;
  const { salary } = withBalance(data, value);
  if (salary) putValues([salary]);
  saveBalance(account.id, value);
}

// Say what left the bank with no record between the last two balances: for the family, for you, or into savings.
export function placeMissing(as: "home" | "me" | "saved"): void {
  const g = gaps(loadMoneyData()).at(-1);
  if (!g || g.missing <= 0) return;
  const at = g.to - 60000; // before the balance that showed it
  const when = { date: toDateString(new Date(at)), time: timeOf(at), amount: g.missing, personId: ME, category: "other" as const };
  if (as === "saved") return void addTxn({ ...when, payee: "Moved to savings", kind: "transfer", saved: true, dir: "out" });
  addTxn({ ...when, payee: "Not recorded", kind: "spend", oneOff: true, unknown: true, home: as === "home" });
}

// The first check-in of a month: what each account holds now, and what of that you put in from the bank (under 0: took out).
export function saveMonth(values: Record<string, number>, moved: Record<string, number>): void {
  const { now, today } = loadMoneyData();
  const month = monthOf(today);
  if (Object.keys(values).length) saveSnapshots(month, values);
  const entries = Object.entries(moved).map(([id, value]) => ({ key: `moved:${id}:${month}`, value: value || null, at: now - 1 }) as { key: string; value: null });
  if (entries.length) putValues(entries);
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

// ---------------- Imports ----------------

export type ImportInput = { app: StatementApp; person: string; txns: Txn[]; moved: Txn[]; same: Map<string, Txn>; salaries?: Set<string>; period?: { from: string; to: string } };

// Save a checked statement as one import that can be taken back. `same`: the hand-typed payment each imported one is.
// `moved`: payments already here as someone else's. The statement's dates are kept as what has been covered.
export function saveImport({ app, person, txns, moved, same, salaries, period: dates }: ImportInput): string {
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
  for (const t of joined) {
    const typed = same.get(t.id);
    // Money you said went to someone, under a name the statement didn't give away: known from now on.
    if (app === "icici" && typed?.kind === "settlement" && typed.personId !== ME) addAlias(typed.personId, t.payee);
    // The salary counts as what you said came; the bank knows to the rupee.
    // One the bank calls a salary is one, however much it is; it's for the payday it came nearest to.
    const month = salaries?.has(t.id) ? nearestPayday(settings, t.date) : salaryMonth(settings, t);
    const said = month ? entryOf(settings, `salary:${month}`) : undefined;
    if (month && said?.value !== t.amount && (said || salaries?.has(t.id))) entries.push({ key: `salary:${month}`, value: t.amount, at: said?.at ?? (said ? said.updatedAt : dayMs(t.date, "12:00")), batch, ...(said && { prev: said.value }) });
  }
  if (entries.length) putValues(entries);
  shrinkUnknown();
  return batch;
}

export type PastImport = { batch: string; app: StatementApp; person: string; at: number; count: number };

// Imports that can still be taken back, newest first.
export function pastImports(txns: Txn[]): PastImport[] {
  const counts = new Map<string, number>();
  for (const t of txns) if (t.batch) counts.set(t.batch, (counts.get(t.batch) ?? 0) + 1);
  return [...counts]
    .flatMap(([batch, count]) => {
      const m = batch.match(/^(gpay|paytm|icici):(.+):(\d+)$/);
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
  replaceTxns([...new Map(back.map((t) => [t.id, t])).values()], gone); // one typed payment can have become several
  const covered = loadSettings().values.filter((v) => v.batch === batch);
  if (covered.length) putValues(covered.map((v) => (v.prev ? { key: v.key, value: v.prev, ...(v.at !== undefined && { at: v.at }) } : { key: v.key, value: null })));
  return gone.length;
}

// ---------------- Start fresh ----------------

// When a payment was added: its import says, else its last change (all there is for a typed one).
const addedAt = (t: Txn) => Number(t.batch?.split(":").at(-1)) || t.updatedAt;
export const freshSplit = (data: MoneyData): { go: Txn[]; stay: Txn[] } => {
  const start = dayMs(data.today);
  const old = (t: Txn) => addedAt(t) < start && t.date < data.today;
  return { go: data.txns.filter(old), stay: data.txns.filter((t) => !old(t)) };
};

// Get the latest of everything, so what is offered for deleting is all there is. False when offline.
export const readyForFresh = async (): Promise<boolean> => (await syncMoney(true)) !== null && (await syncSavings(true)) !== null;

// Delete these payments; the ones left are this month so far, and unrecorded spending is looked for from today on. Balances, accounts, bills and what was learned stay. What older
// imports covered is forgotten, so their statements can be imported again.
export async function startFresh(ids: Set<string>): Promise<void> {
  const { today, settings, txns } = loadMoneyData();
  const start = dayMs(today);
  const gone = txns.filter((t) => ids.has(t.id));
  replaceTxns([], gone);
  const covers = settings.values.filter((v) => v.key.startsWith("cover:") && (Number(v.batch?.split(":").at(-1)) || v.updatedAt) < start);
  putValues([...covers.map((v) => ({ key: v.key, value: null })), { key: FRESH_KEY, value: 1, at: start }]);
  await flush(["money-settings", ...new Set(gone.map((t) => monthKey(monthOf(t.date))))]);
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


// ---------------- Suggestions ----------------

export const answerTip = (id: TipId, answer: Answer | null): void =>
  void putValues([answer ? { key: `tip:${id}`, value: ANSWER[answer], ...(answer === "later" && { at: Date.now() + LATER_DAYS * 86400000 }) } : { key: `tip:${id}`, value: null }]);

export const saveAbout = (about: About): void => void putValues(ABOUT.map((k) => ({ key: `about:${k}`, value: about[k] })));
