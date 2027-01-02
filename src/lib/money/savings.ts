"use client";

import { useEffect } from "react";
import { MAX_AMOUNT, MAX_NAME, MAX_NOTE, MAX_TERM_MONTHS } from "@/lib/money/savingsLimits";
import { merge3, same } from "@/lib/syncDocs";
import { SYNC_EVENT, flush, markDirty, registerDocs, syncKeys, watchKeys } from "@/lib/sync";
import { confirmRenewal, fdValue, nextYearly, renewedFd, shiftMonth } from "@/lib/money/savingsMath";
import { CATEGORIES, currentMonth, loadSettings, monthKey, newer, readJson, setValue, valueOf, writeJson, type CategoryId } from "@/lib/money/money";

// The Savings tab's data: one synced, encrypted doc ("money-savings", localStorage
// "reel-radar-money-savings") with categories, holdings, monthly snapshots, big expenses,
// recurring items and paid ticks. Deleting a record removes it from its list; the three-way merge
// carries the delete to other devices, so there are no tombstones.

export type SavingsCategory = { id: string; name: string; color: string; order: number; updatedAt: number };

export type FdTerms = {
  deposit: number;
  start: string; // YYYY-MM-DD
  termMonths?: number; // none = endless, keeps compounding
  compounding: "monthly" | "quarterly" | "half-yearly" | "yearly";
  payout: "cumulative" | "monthly" | "quarterly";
  autoRenew: boolean;
  rates: { from: string; rate: number; confirmed: boolean }[]; // from = YYYY-MM-DD; the first is the opening rate
};

export type Holding = {
  id: string;
  name: string;
  categoryId: string;
  bank?: string; // groups FDs for the TDS estimate; defaults to the name
  rate?: number; // % a year
  taxFree?: boolean;
  fd?: FdTerms;
  archivedMonth?: string; // YYYY-MM: last month it counts
  renewedTo?: string; // id of the FD that renewed this one (set when it was renewed)
  useAtEnd?: true; // decided: when this FD ends, the money is used and not renewed
  // Additive (Dec 2026). The account you spend from is still one of your savings; cash is not (it gets no monthly values).
  spend?: "bank" | "cash";
  balances?: BalanceCheck[]; // balances you typed, oldest first
  everyday?: number; // of the account you spend from: what stays in it, everything above sits in its sweep-in FD
  locked?: boolean; // can't be used for years (PPF, NPS); without it, see isLocked (savingsAnalytics)
  updatedAt: number;
};

export type BalanceCheck = { at: number; value: number }; // what it really held at that moment (ms)

export type Snapshot = { id: string; holdingId: string; month: string; value: number; updatedAt: number }; // id = `${holdingId}:${month}`

export type BigExpense = {
  id: string;
  name: string;
  amount: number;
  due: string; // YYYY-MM
  yearly: boolean;
  note?: string;
  paidOn?: string; // YYYY-MM-DD
  kept?: number; // put aside already in `keptMonth`; each salary after it adds its share (savingsMath.keptBy)
  keptMonth?: string; // YYYY-MM
  updatedAt: number;
};

export type Recurring = {
  id: string;
  name: string;
  amount: number; // estimate
  day: number; // 1-31
  kind: "expense" | "saving";
  category?: CategoryId;
  holdingId?: string;
  match?: string; // payee text for the automatic tick; default = name
  startMonth: string; // YYYY-MM
  endMonth?: string; // YYYY-MM inclusive
  updatedAt: number;
};

export type Tick = { id: string; state: "paid" | "unpaid"; skip?: true; updatedAt: number }; // skip: left out this month, nothing was paid; id = `${recurringId}:${month}`

export type SavingsDoc = {
  categories: SavingsCategory[];
  holdings: Holding[];
  snapshots: Snapshot[];
  expenses: BigExpense[];
  recurring: Recurring[];
  ticks: Tick[];
};

// ---------------- Storage ----------------

export const SAVINGS_DOC = "money-savings";
const SETTINGS_KEY = "money-settings";

// Read in when the doc has no entry for them; an entry is stored once one is renamed or reordered.
export const BUILT_IN_CATEGORIES: SavingsCategory[] = [
  { id: "fd", name: "Fixed deposits", color: "#f6c453" },
  { id: "bank", name: "Bank", color: "#7dd3fc" },
  { id: "shares", name: "Shares", color: "#a78bfa" },
  { id: "mutual-funds", name: "Mutual funds", color: "#f472b6" },
  { id: "pf-ppf", name: "PF and PPF", color: "#34d399" },
  { id: "gold", name: "Gold", color: "#fbbf24" },
  { id: "other", name: "Other", color: "#94a3b8" },
].map((c, order) => ({ ...c, order, updatedAt: 0 }));

const emptySavings = (): SavingsDoc => ({ categories: [], holdings: [], snapshots: [], expenses: [], recurring: [], ticks: [] });

// An older copy may lack some lists.
const withLists = (doc: Partial<SavingsDoc>): SavingsDoc => ({ ...emptySavings(), ...doc });

export const mergeSavings = (l: SavingsDoc, s: SavingsDoc, b?: SavingsDoc): SavingsDoc => {
  const [lo, so, bo] = [withLists(l), withLists(s), b && withLists(b)];
  const list = <K extends keyof SavingsDoc>(k: K): SavingsDoc[K] =>
    merge3<SavingsDoc[K][number]>(lo[k], so[k], bo?.[k], (x) => x.id, newer) as SavingsDoc[K];
  return {
    categories: list("categories"),
    holdings: list("holdings"),
    snapshots: list("snapshots"),
    expenses: list("expenses"),
    recurring: list("recurring"),
    ticks: list("ticks"),
  };
};

registerDocs((key) =>
  key === SAVINGS_DOC
    ? {
        read: () => readJson(SAVINGS_DOC, emptySavings),
        write: (doc: SavingsDoc) => writeJson(SAVINGS_DOC, doc),
        merge: mergeSavings,
        empty: emptySavings,
        flushDelay: 3000,
      }
    : undefined
);

// What is stored, with no built-ins added (writes start from this).
const stored = (): SavingsDoc => withLists(readJson(SAVINGS_DOC, emptySavings));

// The doc as pages read it: built-in categories fill in where nothing is stored for them.
export function loadSavings(): SavingsDoc {
  const doc = stored();
  const have = new Set(doc.categories.map((c) => c.id));
  const categories = [...doc.categories, ...BUILT_IN_CATEGORIES.filter((c) => !have.has(c.id))].sort((a, b) => a.order - b.order);
  return { ...doc, categories };
}

// Apply a change to the stored doc, save it and mark it dirty once. A change that alters nothing is skipped.
function update(change: (doc: SavingsDoc) => Partial<SavingsDoc>): void {
  const doc = stored();
  const next = { ...doc, ...change(doc) };
  if (same(next, doc)) return;
  writeJson(SAVINGS_DOC, next);
  markDirty(SAVINGS_DOC);
}

const put = <T extends { id: string }>(list: T[], item: T): T[] => [...list.filter((x) => x.id !== item.id), item];
const without = <T extends { id: string }>(list: T[], id: string): T[] => list.filter((x) => x.id !== id);

type Input<T extends { id: string; updatedAt: number }> = Omit<T, "id" | "updatedAt"> & { id?: string };
const stamp = <T extends { id: string; updatedAt: number }>(input: Input<T>): T => ({ ...input, id: input.id ?? crypto.randomUUID(), updatedAt: Date.now() }) as T;

// ---------------- Writes ----------------

export function saveCategory(input: Input<SavingsCategory>): SavingsCategory {
  const category = stamp<SavingsCategory>(input);
  update((d) => ({ categories: put(d.categories, category) }));
  return category;
}

// A category that still has holdings, or a built-in one, stays (a built-in can be renamed, not removed).
// Returns whether it was removed.
export function removeCategory(id: string): boolean {
  const doc = stored();
  if (BUILT_IN_CATEGORIES.some((c) => c.id === id) || doc.holdings.some((h) => h.categoryId === id)) return false;
  update((d) => ({ categories: without(d.categories, id) }));
  return true;
}

export function saveHolding(input: Input<Holding>): Holding {
  const holding = stamp<Holding>(input);
  update((d) => ({ holdings: put(d.holdings, holding) }));
  return holding;
}

// Keep the history; the holding stops counting after `month`.
export function archiveHolding(id: string, month = currentMonth()): void {
  update((d) => ({ holdings: d.holdings.map((h) => (h.id === id ? { ...h, archivedMonth: month, updatedAt: Date.now() } : h)) }));
}

// Confirm an FD's rate from a renewal date on ("Yes" keeps it, or a typed new rate): adds a confirmed rates entry.
export function confirmFdRate(id: string, date: string, rate: number): void {
  update((d) => ({
    holdings: d.holdings.map((h) => (h.id === id && h.fd ? { ...h, fd: confirmRenewal(h.fd, date, rate), updatedAt: Date.now() } : h)),
  }));
}

// What happens when an FD that is still running ends: it renews by itself, or the money is used.
export function setFdEnding(id: string, what: "renew" | "use"): void {
  update((d) => ({
    holdings: d.holdings.map((h) => {
      if (h.id !== id || !h.fd || h.renewedTo) return h;
      const { useAtEnd: _was, ...rest } = h; // eslint-disable-line @typescript-eslint/no-unused-vars
      return { ...rest, ...(what === "use" && { useAtEnd: true as const }), fd: { ...h.fd, autoRenew: what === "renew" }, updatedAt: Date.now() };
    }),
  }));
}

// Count the holding again from its archived month on.
export function unarchiveHolding(id: string): void {
  update((d) => ({
    holdings: d.holdings.map((h) => {
      if (h.id !== id || !h.archivedMonth) return h;
      const { archivedMonth: _gone, ...rest } = h; // eslint-disable-line @typescript-eslint/no-unused-vars
      return { ...rest, updatedAt: Date.now() };
    }),
  }));
}

// Renew a matured FD (auto-renew off): a new FD with the end value as its deposit, starting at the
// maturity date, with the rate typed (default: the last one) as a confirmed entry. The old one is
// archived as of last month (so the two never count together) and linked with `renewedTo`. The new
// one gets this month's snapshot (its value today) so the month total doesn't dip. Null if it
// hasn't matured, was already renewed or archived, or doesn't exist.
export function renewHolding(id: string, today: string, rate?: number): Holding | null {
  const old = stored().holdings.find((h) => h.id === id);
  const next = old && !old.archivedMonth && renewedFd(old, today, rate);
  if (!old || !next) return null;
  const holding = stamp<Holding>(next);
  const month = today.slice(0, 7);
  const value = Math.round(fdValue(holding.fd!, today) * 100) / 100;
  update((d) => ({
    holdings: put(d.holdings.map((h) => (h.id === id ? { ...h, archivedMonth: shiftMonth(month, -1), renewedTo: holding.id, updatedAt: holding.updatedAt } : h)), holding),
    snapshots: put(d.snapshots, { id: `${holding.id}:${month}`, holdingId: holding.id, month, value, updatedAt: holding.updatedAt }),
  }));
  return holding;
}

// Remove a holding and its snapshots.
export function deleteHolding(id: string): void {
  update((d) => ({ holdings: without(d.holdings, id), snapshots: d.snapshots.filter((s) => s.holdingId !== id) }));
}

// Record what each holding was worth in `month` (holding id -> value).
export function saveSnapshots(month: string, values: Record<string, number>): void {
  const updatedAt = Date.now();
  update((d) => ({
    snapshots: Object.entries(values).reduce(
      (list, [holdingId, value]) => put(list, { id: `${holdingId}:${month}`, holdingId, month, value, updatedAt }),
      d.snapshots
    ),
  }));
}

// Fill or clear many months at once (the past-months grid): a number saves that month's value, null
// removes the month's snapshot so it carries the month before again. One write for the lot.
export function editSnapshots(cells: { holdingId: string; month: string; value: number | null }[]): void {
  const updatedAt = Date.now();
  update((d) => ({
    snapshots: cells.reduce((list, { holdingId, month, value }) => {
      const id = `${holdingId}:${month}`;
      return value === null ? without(list, id) : put(list, { id, holdingId, month, value, updatedAt });
    }, d.snapshots),
  }));
}

export function saveExpense(input: Input<BigExpense>): BigExpense {
  const expense = stamp<BigExpense>(input);
  update((d) => ({ expenses: put(d.expenses, expense) }));
  return expense;
}

// A yearly series shares a root id (the part before ":"); each year's copy is `${root}:${due}`, so
// paying the same item on two devices before a sync makes the same copy and the merge keeps one.
const seriesRoot = (id: string) => id.split(":")[0];

// Mark an expense paid on `today` (YYYY-MM-DD). A yearly one also adds next year's (same name and
// amount, 12 months on). Never adds a spending transaction. False if it is missing or already paid.
export function payExpense(id: string, today: string): boolean {
  const e = stored().expenses.find((x) => x.id === id);
  if (!e || e.paidOn) return false;
  const updatedAt = Date.now();
  const next = nextYearly(e);
  const nextId = `${seriesRoot(e.id)}:${next?.due}`;
  // Skip if another copy already has the id (a device paid it first); if the id is this item's own
  // (its due was moved back 12 months), the follow-on gets a different one.
  const taken = (d: SavingsDoc) => d.expenses.some((x) => x.id === nextId && x.id !== e.id);
  update((d) => ({
    expenses: [...put(d.expenses, { ...e, paidOn: today, updatedAt }), ...(next && !taken(d) ? [{ ...next, kept: 0, keptMonth: today.slice(0, 7), id: nextId === e.id ? `${nextId}b` : nextId, updatedAt }] : [])],
  }));
  return true;
}

// Undo Paid: clears `paidOn`, and removes the follow-on yearly copy if it is still unpaid.
export function unpayExpense(id: string): boolean {
  const e = stored().expenses.find((x) => x.id === id);
  if (!e?.paidOn) return false;
  const { paidOn: _paid, ...open } = e; // eslint-disable-line @typescript-eslint/no-unused-vars
  const nextId = e.yearly ? `${seriesRoot(e.id)}:${shiftMonth(e.due, 12)}` : "";
  update((d) => ({
    expenses: [...d.expenses.filter((x) => x.id !== id && !(x.id === nextId && !x.paidOn)), { ...open, updatedAt: Date.now() }],
  }));
  return true;
}

export const deleteExpense = (id: string): void => update((d) => ({ expenses: without(d.expenses, id) }));

export function saveRecurring(input: Input<Recurring>): Recurring {
  const item = stamp<Recurring>(input);
  update((d) => ({ recurring: put(d.recurring, item) }));
  return item;
}

// Remove a month's tick, so the item goes back to matching payments on its own.
export const clearTick = (recurringId: string, month: string): void =>
  update((d) => ({ ticks: without(d.ticks, `${recurringId}:${month}`) }));

// Remove a recurring item and its ticks.
export const deleteRecurring = (id: string): void =>
  update((d) => ({ recurring: without(d.recurring, id), ticks: d.ticks.filter((t) => !t.id.startsWith(`${id}:`)) }));

export function setTick(recurringId: string, month: string, state: Tick["state"], skip = false): void {
  update((d) => ({ ticks: put(d.ticks, { id: `${recurringId}:${month}`, state, ...(skip && { skip: true as const }), updatedAt: Date.now() }) }));
}

// ---------------- The accounts you spend from ----------------

export const CASH_ID = "cash-in-hand"; // fixed, so two devices make the same one
const MAX_BALANCES = 120;

// Make a holding the bank account you spend from (only one at a time).
export function setSpendAccount(id: string): void {
  const updatedAt = Date.now();
  update((d) => ({
    holdings: d.holdings.map((h) => {
      if (h.id === id) return h.spend === "bank" ? h : { ...h, spend: "bank" as const, updatedAt };
      if (h.spend !== "bank") return h;
      const { spend: _gone, ...rest } = h; // eslint-disable-line @typescript-eslint/no-unused-vars
      return { ...rest, updatedAt };
    }),
  }));
}

// Type what an account holds now; a second one the same day replaces the first. A bank account's is also this month's value in your savings.
export function saveBalance(id: string, value: number, at = Date.now()): void {
  const updatedAt = Date.now();
  const day = new Date(at);
  const month = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}`;
  update((d) => {
    const holdings = id === CASH_ID && !d.holdings.some((h) => h.id === CASH_ID) ? [...d.holdings, { id: CASH_ID, name: "Cash", categoryId: "other", spend: "cash" as const, updatedAt }] : d.holdings;
    const account = holdings.find((h) => h.id === id);
    if (!account) return {};
    return {
      holdings: holdings.map((h) => (h.id === id ? { ...h, balances: [...(h.balances ?? []).filter((b) => new Date(b.at).toDateString() !== day.toDateString()), { at, value }].sort((a, b) => a.at - b.at).slice(-MAX_BALANCES), updatedAt } : h)),
      ...(account.spend !== "cash" && { snapshots: put(d.snapshots, { id: `${id}:${month}`, holdingId: id, month, value, updatedAt }) }),
    };
  });
}

// Take back a balance typed by mistake.
export const removeBalance = (id: string, at: number): void =>
  update((d) => ({ holdings: d.holdings.map((h) => (h.id === id && h.balances?.some((b) => b.at === at) ? { ...h, balances: h.balances.filter((b) => b.at !== at), updatedAt: Date.now() } : h)) }));

// Set what is kept for several big expenses at once (id -> amount), counted from `month`.
export function setKept(amounts: Record<string, number>, month: string): void {
  const updatedAt = Date.now();
  update((d) => ({ expenses: d.expenses.map((e) => (e.id in amounts ? { ...e, kept: amounts[e.id], keptMonth: month, updatedAt } : e)) }));
}

// ---------------- Backup ----------------
// A restored backup is untrusted: every field is checked, records that fail are dropped (the rest
// still come in), and only the known fields are copied, so nothing else from the file is stored.

// Limits live in savingsLimits (shared with the forms: maxLength, amount and term checks) so the app never saves what a restore would reject.
const MAX_LIST = 5000;
const MAX_LONG_LIST = 20000;
const MAX_RATES = 200;
const MAX_TIME = 8.64e15; // the largest value a Date takes

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const ID = /^[A-Za-z0-9_:.-]{1,120}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const isMonth = (v: unknown): v is string => typeof v === "string" && MONTH.test(v);
const isDate = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
// A string (any length) that is kept cut to `max`; use `clip` on the checked value.
const isText = (v: unknown, min = 0): v is string => typeof v === "string" && v.length >= min;
const clip = (v: string, max: number) => v.slice(0, max);
const isNum = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v: unknown, min: number, max: number): v is number => isNum(v, min, max) && Number.isInteger(v);
// An optional field: absent is fine, present must pass.
const opt = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v);
// A timestamp from a file can't be in the future (a far-future one would win every merge): it is clamped to now.
const stampOk = (v: unknown): v is number => isNum(v, 0, MAX_TIME);
const stampOf = (v: number) => Math.min(v, Date.now());

function cleanFd(v: unknown): FdTerms | null {
  if (!isObj(v)) return null;
  const { deposit, start, termMonths, compounding, payout, autoRenew, rates } = v;
  if (!isNum(deposit, 0, MAX_AMOUNT) || !isDate(start) || !opt(termMonths, (t) => isInt(t, 1, MAX_TERM_MONTHS))) return null;
  if (!(["monthly", "quarterly", "half-yearly", "yearly"] as unknown[]).includes(compounding)) return null;
  if (!(["cumulative", "monthly", "quarterly"] as unknown[]).includes(payout)) return null;
  if (typeof autoRenew !== "boolean" || !Array.isArray(rates) || rates.length > MAX_RATES) return null;
  const clean: FdTerms["rates"] = [];
  for (const r of rates) {
    if (!isObj(r) || !isDate(r.from) || !isNum(r.rate, 0, 100) || typeof r.confirmed !== "boolean") return null;
    clean.push({ from: r.from, rate: r.rate, confirmed: r.confirmed });
  }
  return {
    deposit,
    start,
    ...(termMonths !== undefined ? { termMonths: termMonths as number } : {}),
    compounding: compounding as FdTerms["compounding"],
    payout: payout as FdTerms["payout"],
    autoRenew,
    rates: clean,
  };
}

// The part of a backup's savings doc that is safe to merge in, and how many records that is.
export function cleanSavings(raw: unknown): { doc: SavingsDoc; count: number; skipped: number } {
  const doc = emptySavings();
  if (!isObj(raw)) return { doc, count: 0, skipped: 0 };
  const list = (k: keyof SavingsDoc, max: number): unknown[] => (Array.isArray(raw[k]) ? (raw[k] as unknown[]).slice(0, max) : []);
  const seen = new Set<string>();
  const fresh = (id: string, kind: string) => !seen.has(`${kind}:${id}`) && !!seen.add(`${kind}:${id}`);
  const here = stored();

  for (const c of list("categories", MAX_LIST)) {
    if (isObj(c) && isId(c.id) && isText(c.name, 1) && typeof c.color === "string" && /^#[0-9a-fA-F]{6}$/.test(c.color) && isInt(c.order, 0, 100000) && stampOk(c.updatedAt) && fresh(c.id, "c"))
      doc.categories.push({ id: c.id, name: clip(c.name, MAX_NAME), color: c.color, order: c.order, updatedAt: stampOf(c.updatedAt) });
  }

  for (const h of list("holdings", MAX_LIST)) {
    if (!isObj(h) || !isId(h.id) || !isText(h.name, 1) || !isId(h.categoryId) || !stampOk(h.updatedAt)) continue;
    if (!opt(h.bank, isText) || !opt(h.rate, (v) => isNum(v, 0, 100)) || !opt(h.taxFree, (v) => typeof v === "boolean")) continue;
    if (!opt(h.archivedMonth, isMonth) || !opt(h.renewedTo, isId)) continue;
    const balances = Array.isArray(h.balances)
      ? h.balances.slice(-MAX_BALANCES).flatMap((b) => (isObj(b) && stampOk(b.at) && isNum(b.value, 0, MAX_AMOUNT) ? [{ at: stampOf(b.at), value: b.value }] : []))
      : [];
    const fd = h.fd === undefined ? undefined : cleanFd(h.fd);
    if (fd === null || !fresh(h.id, "h")) continue;
    doc.holdings.push({
      id: h.id,
      name: clip(h.name, MAX_NAME),
      categoryId: h.categoryId,
      ...(h.bank !== undefined ? { bank: clip(h.bank as string, MAX_NAME) } : {}),
      ...(h.rate !== undefined ? { rate: h.rate as number } : {}),
      ...(h.taxFree !== undefined ? { taxFree: h.taxFree as boolean } : {}),
      ...(fd ? { fd } : {}),
      ...(h.archivedMonth !== undefined ? { archivedMonth: h.archivedMonth as string } : {}),
      ...(h.renewedTo !== undefined ? { renewedTo: h.renewedTo as string } : {}),
      ...(h.useAtEnd === true ? { useAtEnd: true as const } : {}),
      ...(h.spend === "bank" || h.spend === "cash" ? { spend: h.spend } : {}),
      ...(balances.length ? { balances } : {}),
      ...(isNum(h.everyday, 0, MAX_AMOUNT) ? { everyday: h.everyday } : {}),
      ...(typeof h.locked === "boolean" ? { locked: h.locked } : {}),
      updatedAt: stampOf(h.updatedAt),
    });
  }
  const holdingIds = new Set([...here.holdings, ...doc.holdings].map((h) => h.id));

  for (const s of list("snapshots", MAX_LONG_LIST)) {
    if (isObj(s) && isId(s.holdingId) && isMonth(s.month) && s.id === `${s.holdingId}:${s.month}` && holdingIds.has(s.holdingId) && isNum(s.value, 0, MAX_AMOUNT) && stampOk(s.updatedAt) && fresh(s.id as string, "s"))
      doc.snapshots.push({ id: s.id as string, holdingId: s.holdingId, month: s.month, value: s.value, updatedAt: stampOf(s.updatedAt) });
  }

  for (const e of list("expenses", MAX_LIST)) {
    if (!isObj(e) || !isId(e.id) || !isText(e.name, 1) || !isNum(e.amount, 0, MAX_AMOUNT) || !isMonth(e.due) || typeof e.yearly !== "boolean" || !stampOk(e.updatedAt)) continue;
    if (!opt(e.note, isText) || !opt(e.paidOn, isDate) || !fresh(e.id, "e")) continue;
    doc.expenses.push({
      id: e.id,
      name: clip(e.name, MAX_NAME),
      amount: e.amount,
      due: e.due,
      yearly: e.yearly,
      ...(e.note !== undefined ? { note: clip(e.note as string, MAX_NOTE) } : {}),
      ...(e.paidOn !== undefined ? { paidOn: e.paidOn as string } : {}),
      ...(isNum(e.kept, 0, MAX_AMOUNT) && isMonth(e.keptMonth) ? { kept: e.kept, keptMonth: e.keptMonth } : {}),
      updatedAt: stampOf(e.updatedAt),
    });
  }

  for (const r of list("recurring", MAX_LIST)) {
    if (!isObj(r) || !isId(r.id) || !isText(r.name, 1) || !isNum(r.amount, 0, MAX_AMOUNT) || !isInt(r.day, 1, 31) || !isMonth(r.startMonth) || !stampOk(r.updatedAt)) continue;
    if (r.kind !== "expense" && r.kind !== "saving") continue;
    if (!opt(r.category, (v) => CATEGORIES.some((c) => c.id === v)) || !opt(r.holdingId, isId) || !opt(r.match, isText) || !opt(r.endMonth, isMonth) || !fresh(r.id, "r")) continue;
    doc.recurring.push({
      id: r.id,
      name: clip(r.name, MAX_NAME),
      amount: r.amount,
      day: r.day,
      kind: r.kind,
      ...(r.category !== undefined ? { category: r.category as CategoryId } : {}),
      ...(r.holdingId !== undefined ? { holdingId: r.holdingId as string } : {}),
      ...(r.match !== undefined ? { match: clip(r.match as string, MAX_NAME) } : {}),
      startMonth: r.startMonth,
      ...(r.endMonth !== undefined ? { endMonth: r.endMonth as string } : {}),
      updatedAt: stampOf(r.updatedAt),
    });
  }

  for (const t of list("ticks", MAX_LONG_LIST)) {
    if (isObj(t) && isId(t.id) && t.id.charAt(t.id.length - 8) === ":" && MONTH.test(t.id.slice(-7)) && (t.state === "paid" || t.state === "unpaid") && stampOk(t.updatedAt) && fresh(t.id, "t"))
      doc.ticks.push({ id: t.id, state: t.state, ...(t.skip === true ? { skip: true as const } : {}), updatedAt: stampOf(t.updatedAt) });
  }

  const count = Object.values(doc).reduce((n, l) => n + l.length, 0);
  const offered = (Object.keys(doc) as (keyof SavingsDoc)[]).reduce((n, k) => n + (Array.isArray(raw[k]) ? (raw[k] as unknown[]).length : 0), 0);
  return { doc, count, skipped: offered - count };
}

// What goes in a backup: the stored doc (built-in categories only once changed).
export const savingsBackup = (): SavingsDoc => stored();

// Merge a backup's savings into what is here (the newer edit of a record wins) and never delete.
// Pulls the latest first. Returns how many records came in and how many were skipped.
export async function restoreSavings(raw: unknown): Promise<{ count: number; skipped: number }> {
  if (raw === undefined) return { count: 0, skipped: 0 }; // a version 1 backup: no extra pull
  await syncKeys([SAVINGS_DOC], { force: true });
  const { doc, count, skipped } = cleanSavings(raw);
  if (count) update((d) => mergeSavings(d, doc));
  return { count, skipped };
}

// Empty the savings doc on every device: pull first so the three-way merge carries the delete, then
// push the empty doc (sealed like any money doc). False, deleting nothing, when offline.
export async function deleteAllSavings(): Promise<boolean> {
  if ((await syncKeys([SAVINGS_DOC], { force: true })) === null) return false;
  writeJson(SAVINGS_DOC, emptySavings());
  markDirty(SAVINGS_DOC);
  await flush([SAVINGS_DOC]);
  return true;
}

// ---------------- Settings ----------------
// Two values in money-settings, using the same per-key merge as the limits.

export const DEFAULT_TAX_SLAB = 30;
export const DEFAULT_INFLATION = 5;

export const taxSlab = (): number => valueOf(loadSettings(), "taxSlab") ?? DEFAULT_TAX_SLAB;
export const inflation = (): number => valueOf(loadSettings(), "inflation") ?? DEFAULT_INFLATION;

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));
export const setTaxSlab = (percent: number): void => void setValue("taxSlab", clamp(percent, 30), true);
export const setInflation = (percent: number): void => void setValue("inflation", clamp(percent, 20), true);

// ---------------- Sync ----------------

// Pull and push the savings doc and money-settings (the tax slab, inflation and income live there, so a
// stale copy mustn't be shown or overwritten). With `month`, that month's transactions doc comes in
// the same request (one more doc read; the recurring checklist matches payments against it).
// Resolves to whether anything changed here, or null when offline.
export async function syncSavings(force = false, month?: string): Promise<boolean | null> {
  const changed = await syncKeys([SAVINGS_DOC, SETTINGS_KEY, ...(month ? [monthKey(month)] : [])], { force });
  return changed === null ? null : changed.length > 0;
}

// While a page is open, re-sync when the tab comes back into view, and call `onChange` when
// another device's edits arrive. `extraKeys` (say this month's transactions doc) are watched and
// reported the same way; changing them re-subscribes.
export function useSavingsSync(onChange: () => void, extraKeys: string[] = []): void {
  const extra = extraKeys.join(",");
  useEffect(() => {
    const keys = [SAVINGS_DOC, SETTINGS_KEY, ...(extra ? extra.split(",") : [])];
    const stop = watchKeys(keys);
    const onSync = (e: Event) => {
      if ((e as CustomEvent<{ keys: string[] }>).detail.keys.some((k) => keys.includes(k))) onChange();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      stop();
      window.removeEventListener(SYNC_EVENT, onSync);
    };
    // onChange reloads from localStorage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extra]);
}
