import type { BigExpense, FdTerms, Holding, Recurring, SavingsCategory, Snapshot, Tick } from "@/lib/savings";
import { normalizeName, type Txn } from "@/lib/money";

// Every number the Savings screens show (spec §6.1, §7, §8), pure: no React, no storage, and
// `today` is always passed in. Dates are `YYYY-MM` / `YYYY-MM-DD` strings. Nothing is rounded
// here; screens round for display only.
//
// The data has no tombstones, so after cross-device merges there can be orphans. They are
// ignored: snapshots whose holding is gone, ticks whose recurring item is gone, and a holding
// with an unknown category counts as "other".

export const OTHER_CATEGORY = "other";
export const CESS = 1.04;
export const TDS_LIMIT = 50000;
export const TDS_RATE = 0.1;

// ---------------- Dates ----------------

const DAY = 86400000;
const utc = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const monthOf = (date: string) => date.slice(0, 7);
export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Months from `from` to `to` (YYYY-MM), negative when `to` is earlier. */
export const monthsBetween = (from: string, to: string) => {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
};

/** `month` (YYYY-MM) moved by n months. */
export const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};

/** A date moved by n months; a day past the end of the new month clamps to its last day. */
export const addMonths = (date: string, n: number) => {
  const month = shiftMonth(monthOf(date), n);
  return `${month}-${String(Math.min(Number(date.slice(8, 10)), daysInMonth(month))).padStart(2, "0")}`;
};

/** Days between two dates / 365 (spec §7.1). */
export const years = (a: string, b: string) => (utc(b) - utc(a)) / DAY / 365;

/** The 1 April the financial year containing `today` began on. */
export const fyStart = (today: string) => {
  const y = Number(today.slice(0, 4));
  return `${Number(today.slice(5, 7)) >= 4 ? y : y - 1}-04-01`;
};
const fyEnd = (today: string) => `${Number(fyStart(today).slice(0, 4)) + 1}-03-31`;

// ---------------- Months, totals, growth (§6.1) ----------------

const liveSnapshots = (holdings: Holding[], snapshots: Snapshot[]) => {
  const ids = new Set(holdings.map((h) => h.id));
  return snapshots.filter((s) => ids.has(s.holdingId));
};

/** Every month from the first one with a snapshot to the current month (orphan snapshots don't count). */
export function monthsShown(holdings: Holding[], snapshots: Snapshot[], today: string): string[] {
  const now = monthOf(today);
  const first = liveSnapshots(holdings, snapshots)
    .map((s) => s.month)
    .sort()[0];
  if (!first || first > now) return [];
  return Array.from({ length: monthsBetween(first, now) + 1 }, (_, i) => shiftMonth(first, i));
}

/** A holding's value in `month`: its snapshot, else the last earlier one, else 0; 0 after `archivedMonth`. */
export function holdingValue(holding: Holding, month: string, snapshots: Snapshot[]): number {
  if (holding.archivedMonth && month > holding.archivedMonth) return 0;
  let best: Snapshot | undefined;
  for (const s of snapshots) {
    if (s.holdingId === holding.id && s.month <= month && (!best || s.month > best.month)) best = s;
  }
  return best?.value ?? 0;
}

/** The holding's category id, or "other" when the doc has no such category. */
export const categoryOf = (holding: Holding, categories: { id: string }[]) =>
  categories.some((c) => c.id === holding.categoryId) ? holding.categoryId : OTHER_CATEGORY;

/** Sum of every holding's value, for each month shown. */
export function monthTotals(holdings: Holding[], snapshots: Snapshot[], today: string): { month: string; total: number }[] {
  return monthsShown(holdings, snapshots, today).map((month) => ({
    month,
    total: holdings.reduce((sum, h) => sum + holdingValue(h, month, snapshots), 0),
  }));
}

/** Category id -> total for `month`. Holdings with an unknown category land in "other". */
export function categoryTotals(
  holdings: Holding[],
  snapshots: Snapshot[],
  month: string,
  categories: Pick<SavingsCategory, "id">[],
): Record<string, number> {
  const totals: Record<string, number> = { [OTHER_CATEGORY]: 0 };
  for (const c of categories) totals[c.id] = 0;
  for (const h of holdings) totals[categoryOf(h, categories)] += holdingValue(h, month, snapshots);
  return totals;
}

/** This month against last, in rupees and in % of last month; null for the first month. */
export function change(prev: number | null | undefined, cur: number): { amount: number; pct: number | null } | null {
  if (prev === null || prev === undefined) return null;
  return { amount: cur - prev, pct: prev === 0 ? null : ((cur - prev) / prev) * 100 };
}

// ---------------- FDs (§7.1, §7.2) ----------------

export type FdTerm = { start: string; end: string | null; principal: number; rate: number };

const perYear = { monthly: 12, quarterly: 4, "half-yearly": 2, yearly: 1 } as const;

/** The rate in force at `date`: the last entry starting on or before it (else the opening one). */
export function rateAt(fd: FdTerms, date: string): number {
  const rates = [...fd.rates].sort((a, b) => a.from.localeCompare(b.from));
  let rate = rates[0]?.rate ?? 0;
  for (const r of rates) if (r.from <= date) rate = r.rate;
  return rate;
}

// Value of a term's principal at `date` inside the term, uncapped.
function termValue(fd: FdTerms, t: FdTerm, date: string): number {
  if (fd.payout !== "cumulative") return t.principal;
  const n = perYear[fd.compounding];
  return t.principal * Math.pow(1 + t.rate / 100 / n, n * years(t.start, date));
}

/** The terms that start on or before `until`, back to back from `start`; one endless term with no `termMonths`. */
export function fdTerms(fd: FdTerms, until: string): FdTerm[] {
  const len = fd.termMonths && fd.termMonths > 0 ? fd.termMonths : null;
  const terms: FdTerm[] = [];
  let principal = fd.deposit;
  for (let k = 0; ; k++) {
    const start = k === 0 ? fd.start : addMonths(fd.start, k * len!);
    if (start > until) break;
    const term: FdTerm = { start, end: len ? addMonths(fd.start, (k + 1) * len) : null, principal, rate: rateAt(fd, start) };
    terms.push(term);
    if (!len || !fd.autoRenew) break;
    principal = termValue(fd, term, term.end!);
  }
  return terms;
}

/** What the FD is worth at `date`; 0 before it starts, flat at the end value once matured. */
export function fdValue(fd: FdTerms, date: string): number {
  const t = fdTerms(fd, date).at(-1);
  if (!t) return 0;
  return termValue(fd, t, t.end && date > t.end ? t.end : date);
}

/** Matured: auto-renew off and the (only) term has ended. */
export const fdMatured = (fd: FdTerms, date: string): boolean => {
  if (fd.autoRenew || !fd.termMonths || fd.termMonths <= 0) return false;
  return date >= addMonths(fd.start, fd.termMonths);
};

// The term running at `date` (the first one before the FD starts).
const currentTerm = (fd: FdTerms, date: string): FdTerm => fdTerms(fd, date).at(-1) ?? fdTerms(fd, fd.start)[0];

/** The rate the FD earns at `date`. */
export const fdRate = (fd: FdTerms, date: string): number => currentTerm(fd, date).rate;

/** Interest a year on the current term (cumulative: growth over a year; payout: principal x rate). */
export function interestPerYear(fd: FdTerms, date: string): number {
  const t = currentTerm(fd, date);
  return fd.payout === "cumulative" ? termValue(fd, t, addMonths(t.start, 12)) - t.principal : (t.principal * t.rate) / 100;
}

export type TermEnd = { date: string; before: number; after: number; interest: number; tax: number };

/** The current term's end, before and after tax (`taxRate` is a fraction, 0 for a tax-free FD); null when endless. */
export function termEnd(fd: FdTerms, date: string, taxRate: number): TermEnd | null {
  const t = currentTerm(fd, date);
  if (!t.end) return null;
  const before = termValue(fd, t, t.end);
  const interest = before - t.principal;
  return { date: t.end, before, after: t.principal + interest * (1 - taxRate), interest, tax: interest * taxRate };
}

/** An auto-renewed term that started in `month` whose rate nobody has confirmed (the opening rate counts as confirmed). */
export function renewalDue(fd: FdTerms, month: string): { date: string; rate: number } | null {
  if (!fd.autoRenew) return null;
  const terms = fdTerms(fd, `${month}-31`);
  const i = terms.findIndex((x, k) => k > 0 && monthOf(x.start) === month);
  if (i < 0) return null;
  const t = terms[i];
  // Confirmed only by an entry made for this renewal: a confirmed one dated after the previous term
  // started and by this term's start (an earlier renewal's entry doesn't count).
  const confirmed = [...fd.rates].sort((a, b) => a.from.localeCompare(b.from)).slice(1).some((r) => r.confirmed && r.from > terms[i - 1].start && r.from <= t.start);
  return confirmed ? null : { date: t.start, rate: t.rate };
}

// ---------------- Rates and tax (§7.3, §7.4) ----------------

/** The tax rate as a fraction: slab + 4% cess, so a 30 slab is 0.312. */
export const taxRate = (slab: number) => (slab * CESS) / 100;

/** A rate (%) after tax; a tax-free holding keeps its rate. */
export const afterTax = (rate: number, rateOfTax: number, taxFree?: boolean) => (taxFree ? rate : rate * (1 - rateOfTax));

/** After-tax rate minus inflation, in percentage points. */
export const realRate = (afterTaxRate: number, inflationPct: number) => afterTaxRate - inflationPct;

/** The same gap on a value: percentage points and rupees a year. */
export const realGap = (value: number, afterTaxRate: number, inflationPct: number) => {
  const pct = realRate(afterTaxRate, inflationPct);
  return { pct, rupees: (value * pct) / 100 };
};

const activeIn = (h: Holding, month: string) => !h.archivedMonth || month <= h.archivedMonth;

/** Value-weighted average rate of the active, unmatured FDs, before and after tax; null when none. */
export function combinedFdRate(holdings: Holding[], today: string, rateOfTax: number): { before: number; after: number } | null {
  let weight = 0;
  let before = 0;
  let after = 0;
  for (const h of holdings) {
    if (!h.fd || !activeIn(h, monthOf(today)) || fdMatured(h.fd, today)) continue;
    const value = fdValue(h.fd, today);
    const rate = fdRate(h.fd, today);
    weight += value;
    before += value * rate;
    after += value * afterTax(rate, rateOfTax, h.taxFree);
  }
  return weight > 0 ? { before: before / weight, after: after / weight } : null;
}

// FD interest earned in [from, to], added up across terms.
function fdInterestBetween(h: Holding, from: string, to: string): number {
  const fd = h.fd!;
  // A renewed FD's interest stops at its term end (unless it was switched to auto-renew, which the new FD now covers), not at the month before it was renewed.
  if (h.archivedMonth && !(h.renewedTo && !fd.autoRenew)) to = to < `${h.archivedMonth}-31` ? to : `${h.archivedMonth}-${daysInMonth(h.archivedMonth)}`;
  let sum = 0;
  for (const t of fdTerms(fd, to)) {
    const a = [from, t.start, fd.start].sort().at(-1)!;
    const b = t.end && t.end < to ? t.end : to;
    if (b <= a) continue;
    sum += fd.payout === "cumulative" ? termValue(fd, t, b) - termValue(fd, t, a) : (t.principal * t.rate * years(a, b)) / 100;
  }
  return sum;
}

export type BankInterest = { bank: string; toDate: number; projected: number };
export type FyInterest = { byBank: BankInterest[]; fd: number; other: number; total: number };

/** Taxable interest earned this financial year so far: FDs (grouped by bank, with the full-year projection) and other taxable holdings with a rate. */
export function fyInterest(holdings: Holding[], snapshots: Snapshot[], today: string): FyInterest {
  const start = fyStart(today);
  const end = fyEnd(today);
  const banks = new Map<string, BankInterest>();
  let other = 0;
  for (const h of holdings) {
    if (h.taxFree) continue;
    if (h.fd) {
      const name = h.bank ?? h.name;
      const key = name.trim().toLowerCase();
      const row = banks.get(key) ?? { bank: name, toDate: 0, projected: 0 };
      row.toDate += fdInterestBetween(h, start, today);
      row.projected += fdInterestBetween(h, start, end);
      banks.set(key, row);
    } else if (h.rate) {
      for (let m = monthOf(start); m <= monthOf(today); m = shiftMonth(m, 1)) other += (holdingValue(h, m, snapshots) * h.rate) / 100 / 12;
    }
  }
  const byBank = [...banks.values()];
  const fd = byBank.reduce((s, b) => s + b.toDate, 0);
  return { byBank, fd, other, total: fd + other };
}

export type BankTds = BankInterest & { tds: number };

/** TDS estimate: a bank whose projected full-year FD interest is over Rs 50,000 deducts 10% of the interest so far. */
export function tdsEstimate(fy: FyInterest): { banks: BankTds[]; total: number } {
  const banks = fy.byBank.map((b) => ({ ...b, tds: b.projected > TDS_LIMIT ? b.toDate * TDS_RATE : 0 }));
  return { banks, total: banks.reduce((s, b) => s + b.tds, 0) };
}

/** Tax still to pay on this year's interest: interest x tax rate, less TDS, never below 0. */
export const taxDue = (fy: FyInterest, rateOfTax: number) => Math.max(0, fy.total * rateOfTax - tdsEstimate(fy).total);

// ---------------- Holding page, renewals, rates card (§7.2, §7.3) ----------------

/** A confirmed rate entry added to the FD: "Yes, still 7.0%" or a typed new rate. A same-day entry is replaced. */
export const confirmRenewal = (fd: FdTerms, date: string, rate: number): FdTerms => ({
  ...fd,
  rates: [...fd.rates.filter((r) => r.from !== date), { from: date, rate, confirmed: true }],
});

export type RenewalPrompt = { holdingId: string; name: string; date: string; rate: number };

/** Active FDs that renewed in `month` with a rate nobody has confirmed. */
export function renewalPrompts(holdings: Holding[], month: string): RenewalPrompt[] {
  const out: RenewalPrompt[] = [];
  for (const h of holdings) {
    const due = h.fd && activeIn(h, month) ? renewalDue(h.fd, month) : null;
    if (due) out.push({ holdingId: h.id, name: h.name, ...due });
  }
  return out;
}

export type FdReport = {
  value: number;
  rate: number;
  afterRate: number;
  gap: { pct: number; rupees: number };
  taxRate: number;
  interestYear: number;
  tax: number;
  keep: number;
  end: TermEnd | null;
  endAfter: number | null;
  termNo: number;
  termStart: string;
  matured: string | null; // the maturity date once the FD has matured (auto-renew off)
};

/** Everything the FD page shows about the current term, at `today` (§7.1, §7.3). */
export function fdReport(h: Holding, today: string, rateOfTax: number, inflationPct: number): FdReport | null {
  const fd = h.fd;
  if (!fd) return null;
  const t = h.taxFree ? 0 : rateOfTax;
  const terms = fdTerms(fd, today);
  const term = currentTerm(fd, today);
  const value = fdValue(fd, today);
  const rate = fdRate(fd, today);
  const afterRate = afterTax(rate, rateOfTax, h.taxFree);
  const interestYear = interestPerYear(fd, today);
  const end = termEnd(fd, today, t);
  return {
    value,
    rate,
    afterRate,
    gap: realGap(value, afterRate, inflationPct),
    taxRate: t,
    interestYear,
    tax: interestYear * t,
    keep: interestYear * (1 - t),
    end,
    endAfter: end ? end.after : null,
    termNo: Math.max(1, terms.length),
    termStart: term.start,
    matured: fdMatured(fd, today) ? addMonths(fd.start, fd.termMonths!) : null,
  };
}

/** What the FDs at a bank earn in a year (active, unmatured, taxable) and whether that is over the TDS limit. */
export function tdsNote(holdings: Holding[], h: Holding, today: string): { bank: string; annual: number; likely: boolean } {
  const bank = h.bank ?? h.name;
  const key = bank.trim().toLowerCase();
  let annual = 0;
  for (const x of holdings) {
    if (!x.fd || x.taxFree || !activeIn(x, monthOf(today)) || fdMatured(x.fd, today)) continue;
    if ((x.bank ?? x.name).trim().toLowerCase() === key) annual += interestPerYear(x.fd, today);
  }
  return { bank, annual, likely: annual > TDS_LIMIT };
}

export type RateHistoryRow = { date: string; label: "opened" | "renewed"; principal: number; rate: number; pending: boolean };

/** The FD's terms, oldest first: the opening, then each renewal (pending while its rate is unconfirmed). */
export function rateHistory(fd: FdTerms, today: string): RateHistoryRow[] {
  return fdTerms(fd, today).map((t, i) => ({
    date: t.start,
    label: i === 0 ? "opened" : "renewed",
    principal: t.principal,
    rate: t.rate,
    pending: i > 0 && renewalDue(fd, monthOf(t.start)) !== null,
  }));
}

/** The new FD that renews a matured one (at `rate`, default the last one): same name and terms, deposit = the end value, starting at the maturity date; null if it hasn't matured. */
export function renewedFd(h: Holding, today: string, rate?: number): Pick<Holding, "name" | "categoryId" | "bank" | "taxFree" | "fd"> | null {
  const fd = h.fd;
  if (!fd || !fdMatured(fd, today)) return null;
  const end = termEnd(fd, today, 0)!;
  return {
    name: h.name,
    categoryId: h.categoryId,
    ...(h.bank && { bank: h.bank }),
    ...(h.taxFree && { taxFree: true }),
    fd: { ...fd, deposit: Math.round(end.before * 100) / 100, start: end.date, rates: [{ from: end.date, rate: rate ?? fdRate(fd, today), confirmed: true }] },
  };
}

export type RateBar = { id: string; name: string; rate: number; after: number; taxFree: boolean };

/** One bar per active holding with a rate (a matured FD earns nothing), highest after-tax rate first. */
export function rateBars(holdings: Holding[], today: string, rateOfTax: number): RateBar[] {
  const bars: RateBar[] = [];
  for (const h of holdings) {
    if (!activeIn(h, monthOf(today))) continue;
    const rate = h.fd ? (fdMatured(h.fd, today) ? undefined : fdRate(h.fd, today)) : h.rate;
    if (rate === undefined) continue;
    bars.push({ id: h.id, name: h.name, rate, after: afterTax(rate, rateOfTax, h.taxFree), taxFree: !!h.taxFree });
  }
  return bars.sort((a, b) => b.after - a.after || a.name.localeCompare(b.name));
}

export type HistoryRow = { month: string; value: number; change: { amount: number; pct: number | null } | null };

/** A holding's month-by-month values, newest first, from its first snapshot to now (or its archived month). */
export function holdingHistory(h: Holding, snapshots: Snapshot[], today: string): HistoryRow[] {
  const own = snapshots.filter((s) => s.holdingId === h.id).map((s) => s.month).sort();
  if (own.length === 0) return [];
  const last = h.archivedMonth && h.archivedMonth < monthOf(today) ? h.archivedMonth : monthOf(today);
  const rows: HistoryRow[] = [];
  for (let m = own[0]; m <= last; m = shiftMonth(m, 1)) {
    const value = holdingValue(h, m, snapshots);
    rows.push({ month: m, value, change: m === own[0] ? null : change(rows.at(-1)!.value, value) });
  }
  return rows.reverse();
}

// ---------------- Big expenses (§8.1, §8.2) ----------------

const unpaid = (expenses: BigExpense[]) => expenses.filter((e) => !e.paidOn);

/** Amount / months to the due month (at least 1). */
export const saveEachMonth = (e: BigExpense, month: string) => e.amount / Math.max(1, monthsBetween(month, e.due));

/** Save each month across every unpaid expense, however far away. */
export const saveEachMonthTotal = (expenses: BigExpense[], month: string) => unpaid(expenses).reduce((s, e) => s + saveEachMonth(e, month), 0);

/** Unpaid expenses due within 12 months, the current month being month 1 (overdue ones still count). */
export const dueIn12 = (expenses: BigExpense[], month: string) =>
  unpaid(expenses)
    .filter((e) => e.due <= shiftMonth(month, 11))
    .reduce((s, e) => s + e.amount, 0);

export type ExpenseRow = BigExpense & { monthsLeft: number; perMonth: number; beyond: boolean };

/** Unpaid expenses, soonest first, with the months left (negative when overdue), the save-each-month amount and whether it is more than 12 months away. */
export const upcomingExpenses = (expenses: BigExpense[], month: string): ExpenseRow[] =>
  unpaid(expenses)
    .map((e) => ({ ...e, monthsLeft: monthsBetween(month, e.due), perMonth: saveEachMonth(e, month), beyond: e.due > shiftMonth(month, 11) }))
    .sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name));

/** Paid expenses, newest first. */
export const pastExpenses = (expenses: BigExpense[]): BigExpense[] =>
  expenses.filter((e) => e.paidOn).sort((a, b) => b.paidOn!.localeCompare(a.paidOn!) || a.name.localeCompare(b.name));

export const freeSavings = (total: number, due: number, tax: number) => total - due - tax;

/** The follow-on expense when a yearly one is paid: same name and amount, 12 months later; null for a one-off. */
export const nextYearly = (e: BigExpense): Omit<BigExpense, "id" | "updatedAt" | "paidOn"> | null =>
  e.yearly ? { name: e.name, amount: e.amount, due: shiftMonth(e.due, 12), yearly: true, ...(e.note && { note: e.note }) } : null;

export type FdEvent = { kind: "matures" | "renews"; holdingId: string; name: string; date: string; amount: number };

/** FD maturities (incoming money) and next renewals (grey) falling within 12 months from `month`, by date. Archived FDs are left out; with `today`, so are events already past. */
export function fdEvents(holdings: Holding[], month: string, today?: string): FdEvent[] {
  const last = shiftMonth(month, 11);
  const events: FdEvent[] = [];
  for (const h of holdings) {
    const fd = h.fd;
    if (!fd || !fd.termMonths || fd.termMonths <= 0 || h.archivedMonth) continue;
    const ev = (kind: FdEvent["kind"], date: string): FdEvent => ({ kind, holdingId: h.id, name: h.name, date, amount: fdValue(fd, date) });
    if (!fd.autoRenew) {
      const date = addMonths(fd.start, fd.termMonths);
      if (monthOf(date) >= month && monthOf(date) <= last) events.push(ev("matures", date));
      continue;
    }
    const next = fdTerms(fd, `${shiftMonth(last, 1)}-01`).find((t, i) => i > 0 && t.start >= (today ?? `${month}-01`) && monthOf(t.start) <= last);
    if (next) events.push(ev("renews", next.start));
  }
  return events.filter((e) => !today || e.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
}

// ---------------- Recurring items (§8.3) ----------------

export const recurringActiveIn = (item: Recurring, month: string) => item.startMonth <= month && (!item.endMonth || month <= item.endMonth);

/** The due day, clamped to the month's length. */
export const dueDay = (item: Recurring, month: string) => Math.min(item.day, daysInMonth(month));

export type PaidState = { paid: boolean; by: "tick" | "match" | null; actual?: number; txn?: Txn };

const MATCH_KINDS = new Set(["spend", "settlement", "transfer"]);

const candidates = (item: Recurring, month: string, txns: Txn[]): Txn[] => {
  const want = ` ${normalizeName(item.match ?? item.name)} `;
  if (want.trim() === "") return [];
  return txns.filter(
    (t) => monthOf(t.date) === month && MATCH_KINDS.has(t.kind) && ` ${normalizeName(t.payee)} `.includes(want) && t.amount >= item.amount * 0.5 && t.amount <= item.amount * 1.5
  );
};

/**
 * Which payment pays which item in `month`: every transaction counts once. Items ticked paid claim their
 * closest match first (so a hand tick isn't paid twice); the rest are paired closest amount first, ties by id.
 */
const EXACT_LIMIT = 12; // most payments (or items) the exact search takes on

function allocate(items: Recurring[], month: string, ticks: Tick[], txns: Txn[]): Map<string, Txn> {
  const out = new Map<string, Txn>();
  const used = new Set<string>();
  const tick = (i: Recurring) => ticks.find((t) => t.id === `${i.id}:${month}`);
  const gap = (i: Recurring, t: Txn) => Math.abs(t.amount - i.amount);
  const claim = (i: Recurring, t: Txn) => {
    out.set(i.id, t);
    used.add(t.id);
  };
  const active = items.filter((i) => recurringActiveIn(i, month));
  for (const i of active.filter((x) => tick(x)?.state === "paid").sort((a, b) => a.id.localeCompare(b.id))) {
    const best = candidates(i, month, txns).filter((t) => !used.has(t.id)).sort((a, b) => gap(i, a) - gap(i, b) || a.id.localeCompare(b.id))[0];
    if (best) used.add(best.id);
  }
  // The rest: pay as many items as possible, then the smallest total gap. Items are few, so search
  // them in id order (each paid by one of its unused candidates, or left unpaid), memoised on what is used.
  const rest = active.filter((i) => !tick(i)).sort((a, b) => a.id.localeCompare(b.id));
  const options = rest.map((i) => candidates(i, month, txns).filter((t) => !used.has(t.id)).sort((a, b) => gap(i, a) - gap(i, b) || a.id.localeCompare(b.id)));
  type Plan = { count: number; cost: number; picks: (Txn | null)[] };
  const memo = new Map<string, Plan>();
  const best = (n: number, taken: Set<string>): Plan => {
    if (n === rest.length) return { count: 0, cost: 0, picks: [] };
    const key = `${n}|${[...taken].sort().join(",")}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let top: Plan | undefined;
    const better = (p: Plan) => !top || p.count > top.count || (p.count === top.count && p.cost < top.cost - 1e-9);
    for (const t of options[n].filter((x) => !taken.has(x.id))) {
      const next = best(n + 1, new Set(taken).add(t.id));
      const plan = { count: next.count + 1, cost: next.cost + gap(rest[n], t), picks: [t, ...next.picks] };
      if (better(plan)) top = plan;
    }
    const skip = best(n + 1, taken);
    const plan = { count: skip.count, cost: skip.cost, picks: [null, ...skip.picks] };
    if (better(plan)) top = plan;
    memo.set(key, top!);
    return top!;
  };
  const pool = new Set(options.flat().map((t) => t.id));
  if (pool.size <= EXACT_LIMIT && rest.length <= EXACT_LIMIT) {
    best(0, new Set()).picks.forEach((t, k) => t && claim(rest[k], t));
  } else {
    // Too many to search (say 30 delivery payments): pair closest amount first. It can leave an item unpaid that a
    // better pairing would pay, but only in a month with this many payments for one text.
    const pairs = rest
      .flatMap((i, k) => options[k].map((t) => ({ i, t })))
      .sort((a, b) => gap(a.i, a.t) - gap(b.i, b.t) || a.i.id.localeCompare(b.i.id) || a.t.id.localeCompare(b.t.id));
    for (const { i, t } of pairs) if (!out.has(i.id) && !used.has(t.id)) claim(i, t);
  }
  return out;
}

/**
 * Paid or not in `month`: a tick decides; with none, a matching payment of 0.5x to 1.5x the estimate. Pass
 * every item as `all` so one payment is never counted for two of them (the closest amount wins).
 */
export function paidState(item: Recurring, month: string, ticks: Tick[], txns: Txn[], all: Recurring[] = [item]): PaidState {
  const tick = ticks.find((t) => t.id === `${item.id}:${month}`);
  if (tick) return { paid: tick.state === "paid", by: "tick" };
  const best = allocate(all.some((x) => x.id === item.id) ? all : [...all, item], month, ticks, txns).get(item.id);
  return best ? { paid: true, by: "match", actual: best.amount, txn: best } : { paid: false, by: null };
}

/** "N of M paid": over the items active in `month`. Ticks for items that no longer exist are ignored. */
export function paidCount(items: Recurring[], month: string, ticks: Tick[], txns: Txn[]): { paid: number; total: number } {
  const active = items.filter((i) => recurringActiveIn(i, month));
  return { paid: active.filter((i) => paidState(i, month, ticks, txns, items).paid).length, total: active.length };
}

// ---------------- Monthly plan (§8.4) ----------------

export type Plan = {
  hasIncome: boolean;
  income: number;
  recurringExpenses: number;
  canSave: number;
  sips: number;
  forBigExpenses: number;
  leftOver: number;
  shortBy: number;
};

export function monthlyPlan(input: { income?: number; recurring: Recurring[]; expenses: BigExpense[]; month: string }): Plan {
  const active = input.recurring.filter((r) => recurringActiveIn(r, input.month));
  const sum = (kind: Recurring["kind"]) => active.filter((r) => r.kind === kind).reduce((s, r) => s + r.amount, 0);
  const income = input.income ?? 0;
  const recurringExpenses = sum("expense");
  const canSave = income - recurringExpenses;
  const sips = sum("saving");
  const forBigExpenses = saveEachMonthTotal(input.expenses, input.month);
  const leftOver = canSave - sips - forBigExpenses;
  return { hasIncome: input.income !== undefined, income, recurringExpenses, canSave, sips, forBigExpenses, leftOver, shortBy: Math.max(0, -leftOver) };
}

export type RecurringRow = { item: Recurring; day: number; state: PaidState };
export type RecurringGroup = { rows: RecurringRow[]; total: number };

/** The checklist for `month`: active items in two groups (by due day), each with its estimate total, and "N of M paid". */
export function recurringChecklist(items: Recurring[], month: string, ticks: Tick[], txns: Txn[]): { expense: RecurringGroup; saving: RecurringGroup; paid: number; total: number } {
  const rows = items
    .filter((i) => recurringActiveIn(i, month))
    .map((item) => ({ item, day: dueDay(item, month), state: paidState(item, month, ticks, txns, items) }))
    .sort((a, b) => a.day - b.day || a.item.name.localeCompare(b.item.name));
  const group = (kind: Recurring["kind"]): RecurringGroup => {
    const of = rows.filter((r) => r.item.kind === kind);
    return { rows: of, total: of.reduce((s, r) => s + r.item.amount, 0) };
  };
  return { expense: group("expense"), saving: group("saving"), paid: rows.filter((r) => r.state.paid).length, total: rows.length };
}

/** Where a matched payment came from: "GPay", "Paytm", or "your entries" for ones typed in. */
export const sourceLabel = (source: Txn["source"]) => (source === "gpay" ? "GPay" : source === "paytm" ? "Paytm" : "your entries");

/** Left over for `month` if `draft` were added (or replaced the item with its id): the add form's preview. */
export const leftOverWith = (input: { income?: number; recurring: Recurring[]; expenses: BigExpense[]; month: string }, draft: Recurring): number =>
  monthlyPlan({ ...input, recurring: [...input.recurring.filter((r) => r.id !== draft.id), draft] }).leftOver;

// ---------------- Overview and growth screens (§9) ----------------

/** A rupee amount in lakh, for chart labels: 1569460 -> "15.69 L". */
export const lakh = (n: number) => `${(n / 100000).toFixed(2)} L`;

/** "Jul" or "Jul 2026". */
export const monthLabel = (month: string, withYear = false) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", ...(withYear && { year: "numeric" }), timeZone: "UTC" });

/** How many months the line chart shows: 6, or 12 once there are twelve with data. */
export const chartMonths = (available: number) => (available >= 12 ? 12 : 6);

export type SeriesPoint = { month: string; total: number; down: boolean };

/** The chart's months (the last `months`, by default `chartMonths`; Infinity for all), each flagged `down` when it fell below the month before. */
export function totalSeries(totals: { month: string; total: number }[], months = chartMonths(totals.length)): SeriesPoint[] {
  const from = Math.max(0, totals.length - months);
  return totals.slice(from).map((t, i) => ({ ...t, down: from + i > 0 && t.total < totals[from + i - 1].total }));
}

/** The latest month against the one before it; null with a single month. */
export const latestChange = (totals: { total: number }[]) => (totals.length < 2 ? null : change(totals.at(-2)!.total, totals.at(-1)!.total));

/** The chart read out for a screen reader: "Total savings from Jul to Dec 2026: 13.82 lakh rising to 15.69 lakh, with a dip in Sep". */
export function trendLabel(series: SeriesPoint[]): string {
  if (series.length === 0) return "No savings recorded";
  const first = series[0];
  const last = series.at(-1)!;
  if (series.length === 1) return `Total savings in ${monthLabel(last.month, true)}: ${lakh(last.total).replace(" L", " lakh")}`;
  const l = (n: number) => lakh(n).replace(" L", " lakh");
  const verb = last.total > first.total ? "rising to" : last.total < first.total ? "falling to" : "back at";
  const dips = series.filter((p) => p.down);
  const dip = dips.length === 0 ? "" : `, with ${dips.length === 1 ? "a dip" : "dips"} in ${dips.map((p) => monthLabel(p.month)).join(" and ")}`;
  const range = first.month.slice(0, 4) === last.month.slice(0, 4) ? `${monthLabel(first.month)} to ${monthLabel(last.month, true)}` : `${monthLabel(first.month, true)} to ${monthLabel(last.month, true)}`;
  return `Total savings from ${range}: ${l(first.total)} ${verb} ${l(last.total)}${dip}`;
}

export type GrowthCell = { month: string; value: number; change: { amount: number; pct: number | null } | null };
export type GrowthRow = { id: string; name: string; color: string; cells: GrowthCell[] };
export type GrowthTable = { months: string[]; total: GrowthRow; groups: (GrowthRow & { holdings: GrowthRow[] })[] };

const FALLBACK_CATEGORY = { id: OTHER_CATEGORY, name: "Other", color: "#94a3b8" };

/**
 * The growth table over the last `window` months: the total, each category and each holding (value
 * and change on the month before). The first month with data has no change. Categories and
 * holdings that are 0 in every column are left out.
 */
export function growthTable(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], today: string, window = Infinity): GrowthTable {
  const all = monthsShown(holdings, snapshots, today);
  const months = all.slice(Math.max(0, all.length - window));
  const row = (id: string, name: string, color: string, of: (month: string) => number): GrowthRow => ({
    id,
    name,
    color,
    cells: months.map((month) => ({ month, value: of(month), change: month > all[0] ? change(of(shiftMonth(month, -1)), of(month)) : null })),
  });
  const hasValue = (r: GrowthRow) => r.cells.some((c) => c.value !== 0);
  const groups = categories
    .concat(categories.some((c) => c.id === OTHER_CATEGORY) ? [] : [{ ...FALLBACK_CATEGORY, order: 999, updatedAt: 0 }])
    .map((c) => {
      const own = holdings.filter((h) => categoryOf(h, categories) === c.id);
      return {
        ...row(c.id, c.name, c.color, (m) => own.reduce((n, h) => n + holdingValue(h, m, snapshots), 0)),
        holdings: own.map((h) => row(h.id, h.name, c.color, (m) => holdingValue(h, m, snapshots))).filter(hasValue),
      };
    })
    .filter(hasValue);
  return { months, total: row("total", "Total", "#fff", (m) => holdings.reduce((n, h) => n + holdingValue(h, m, snapshots), 0)), groups };
}

export type MixSlice = { id: string; name: string; color: string; value: number; pct: number };

/** Each category's share of the total in column `index` of the table; zero categories left out. */
export function categoryMix(table: GrowthTable, index: number): MixSlice[] {
  const total = table.total.cells[index]?.value ?? 0;
  return table.groups
    .map((g) => ({ id: g.id, name: g.name, color: g.color, value: g.cells[index].value, pct: total > 0 ? (g.cells[index].value / total) * 100 : 0 }))
    .filter((s) => s.value > 0);
}

/** The latest month's change in rupees by category, biggest rise first, with the total; null with a single month. */
export function changeByAmount(table: GrowthTable): { rows: { id: string; name: string; color: string; amount: number }[]; total: number } | null {
  const last = table.months.length - 1;
  if (last < 1) return null;
  const delta = (r: GrowthRow) => r.cells[last].value - r.cells[last - 1].value;
  return {
    rows: table.groups.map((g) => ({ id: g.id, name: g.name, color: g.color, amount: delta(g) })).sort((a, b) => b.amount - a.amount),
    total: delta(table.total),
  };
}

export type Tiles = {
  due: number | null;
  free: { value: number; due: number; tax: number } | null;
  canSave: { value: number; leftOver: number } | null;
  fd: { before: number; after: number; gap: number } | null;
};

/**
 * The overview tiles. A tile that depends on data only later screens can enter (big expenses, the tax
 * slab, income and recurring items) is null until that data exists, and the screen shows "—".
 */
export function overviewTiles(input: {
  holdings: Holding[];
  snapshots: Snapshot[];
  expenses: BigExpense[];
  recurring: Recurring[];
  today: string;
  total: number;
  slab: number;
  slabSet: boolean;
  inflation: number;
  income?: number;
}): Tiles {
  const month = monthOf(input.today);
  const rateOfTax = taxRate(input.slab);
  const hasExpenses = input.expenses.length > 0;
  const due = hasExpenses ? dueIn12(input.expenses, month) : null;
  const tax = taxDue(fyInterest(input.holdings, input.snapshots, input.today), rateOfTax);
  const plan = monthlyPlan({ income: input.income, recurring: input.recurring, expenses: input.expenses, month });
  const fd = combinedFdRate(input.holdings, input.today, rateOfTax);
  return {
    due,
    free: hasExpenses || input.slabSet ? { value: freeSavings(input.total, due ?? 0, tax), due: due ?? 0, tax } : null,
    canSave: plan.hasIncome && (input.recurring.some((r) => recurringActiveIn(r, month)) || hasExpenses) ? { value: plan.canSave, leftOver: plan.leftOver } : null,
    fd: fd && { ...fd, gap: realRate(fd.after, input.inflation) },
  };
}
