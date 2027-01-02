import type { Holding, SavingsCategory, Snapshot } from "@/lib/money/savings";
import { categoryOf, holdingValue, rateBars } from "@/lib/money/savingsMath";

// Where the savings are and how soon they can be used, as pure functions: by bank or kind with
// the insurance cover, by how quickly the money is free, and the average return after tax.
// `today` is passed in; nothing here reads the browser.

/** Chart colours in a fixed order (checked for colour-blind separation on the dark panel). */
export const CHART_COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef"];
/** Deposit insurance cover per bank (DICGC): savings accounts and FDs above this at one bank aren't insured. */
export const DEPOSIT_COVER = 500000;
const DEPOSIT_CATEGORIES = ["bank", "fd"];

/** Where a holding is kept: its bank, else its own name. */
export const bankOf = (h: Holding) => h.bank?.trim() || h.name;

export type Place = { name: string; value: number; share: number; cover: "covered" | "over" | "government" | "none"; spare: number };

/** Where the latest month's money is, biggest first: deposits by bank with how they stand against the insurance cover (`spare` is the room left, or how much is over it), the rest by kind. */
export function placesOf(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], month: string): Place[] {
  const rows = new Map<string, { name: string; value: number; cat: string }>();
  for (const h of holdings) {
    const value = holdingValue(h, month, snapshots);
    if (value <= 0) continue;
    const cat = categoryOf(h, categories);
    const deposit = DEPOSIT_CATEGORIES.includes(cat);
    const name = deposit ? bankOf(h) : (categories.find((c) => c.id === cat)?.name ?? "Other");
    const key = deposit ? `bank:${name.toLowerCase()}` : cat;
    rows.set(key, { name, cat: deposit ? "deposit" : cat, value: (rows.get(key)?.value ?? 0) + value });
  }
  const total = [...rows.values()].reduce((n, r) => n + r.value, 0);
  return [...rows.values()]
    .map(({ name, value, cat }): Place => ({ name, value, share: value / total, cover: cat === "deposit" ? (value > DEPOSIT_COVER ? "over" : "covered") : cat === "pf-ppf" ? "government" : "none", spare: Math.abs(DEPOSIT_COVER - value) }))
    .sort((a, b) => b.value - a.value);
}

export type Bucket = { id: "now" | "days" | "locked"; name: string; color: string; value: number; share: number };

// PF, PPF and NPS are locked until you're older, unless you said otherwise about the account.
const LOCKED_NAME = /\b(nps|ppf|epf|vpf|pf|pension)\b/i;
export const isLocked = (h: Holding, categories: { id: string }[]) => h.locked ?? (categoryOf(h, categories) === "pf-ppf" || LOCKED_NAME.test(h.name));

/** How quickly the latest month's money can be used: bank accounts now, PF, PPF and NPS locked, everything else in a few days (shares and funds can be sold, an FD broken early). */
export function liquidity(holdings: Holding[], snapshots: Snapshot[], categories: SavingsCategory[], month: string): Bucket[] {
  const sum = (id: Bucket["id"]) => holdings.filter((h) => (isLocked(h, categories) ? "locked" : categoryOf(h, categories) === "bank" ? "now" : "days") === id).reduce((n, h) => n + holdingValue(h, month, snapshots), 0);
  const [now, days, locked] = [sum("now"), sum("days"), sum("locked")];
  const total = now + days + locked;
  const share = (v: number) => (total ? v / total : 0);
  return [
    { id: "now", name: "Available now", color: CHART_COLORS[0], value: now, share: share(now) },
    { id: "days", name: "Sell in a few days", color: CHART_COLORS[2], value: days, share: share(days) },
    { id: "locked", name: "Locked (PF, PPF, NPS)", color: CHART_COLORS[6], value: locked, share: share(locked) },
  ];
}

/** Value-weighted after-tax rate of the holdings that have a rate, and the share of the total they cover; null with none. */
export function blendedReturn(holdings: Holding[], snapshots: Snapshot[], today: string, rateOfTax: number): { after: number; covered: number } | null {
  const month = today.slice(0, 7);
  const bars = rateBars(holdings, today, rateOfTax);
  const valueOf = (id: string) => holdingValue(holdings.find((h) => h.id === id)!, month, snapshots);
  const weight = bars.reduce((n, b) => n + valueOf(b.id), 0);
  if (weight <= 0) return null;
  const total = holdings.reduce((n, h) => n + holdingValue(h, month, snapshots), 0);
  return { after: bars.reduce((n, b) => n + b.after * valueOf(b.id), 0) / weight, covered: total ? weight / total : 0 };
}

