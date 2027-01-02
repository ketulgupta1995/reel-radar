import { describe, expect, it } from "vitest";
import { BUILT_IN_CATEGORIES, type FdTerms, type Holding, type Snapshot } from "./savings";
import {
  blendedReturn,
  liquidity,
} from "./savingsAnalytics";

const h = (id: string, categoryId: string, extra: Partial<Holding> = {}): Holding => ({ id, name: id.toUpperCase(), categoryId, updatedAt: 0, ...extra });
const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 0 });
const cats = BUILT_IN_CATEGORIES;
const today = "2026-12-09";
const fd = (start: string, termMonths?: number, autoRenew = false): FdTerms => ({
  deposit: 100000,
  start,
  termMonths,
  compounding: "quarterly",
  payout: "cumulative",
  autoRenew,
  rates: [{ from: start, rate: 7, confirmed: true }],
});

// Bank 1: savings 4 L + FD 3 L at "SBI"; shares 2 L at "Zerodha"; PPF at SBI 1 L.
const holdings = [
  h("sav", "bank", { bank: "SBI", rate: 3 }),
  h("fd1", "fd", { bank: "SBI", fd: fd("2026-06-15", 12) }),
  h("zer", "shares", { bank: "Zerodha" }),
  h("ppf", "pf-ppf", { bank: " SBI ", rate: 7.1, taxFree: true }),
];
const snapshots = [
  snap("sav", "2026-10", 380000),
  snap("fd1", "2026-10", 300000),
  snap("zer", "2026-10", 210000),
  snap("ppf", "2026-10", 100000),
  snap("sav", "2026-11", 400000),
  snap("zer", "2026-11", 190000),
  snap("zer", "2026-12", 200000),
];

describe("liquidity and return", () => {
  it("buckets money by how quickly it can be used", () => {
    const b = liquidity([...holdings, h("gold", "gold"), h("mine", "custom")], [...snapshots, snap("gold", "2026-12", 50000), snap("mine", "2026-12", 50000)], cats, "2026-12");
    expect(b.map((x) => [x.id, x.value])).toEqual([
      ["now", 400000],
      ["days", 600000],
      ["locked", 100000],
    ]);
    expect(liquidity([], [], cats, "2026-12").every((x) => x.share === 0)).toBe(true);
    // An NPS account is locked by its name, whatever its kind, and your own word wins.
    const nps = { ...h("x", "custom"), name: "NPS" };
    const at = (extra: Partial<Holding>) => liquidity([{ ...nps, ...extra }], [snap("x", "2026-12", 5)], cats, "2026-12").find((b) => b.value)!.id;
    expect([at({}), at({ locked: false })]).toEqual(["locked", "days"]);
  });

  it("weights the after-tax return by value", () => {
    const r = blendedReturn(holdings, snapshots, today, 0.312)!;
    // Savings 4 L at 3% (2.06% after tax), FD 3 L at 7% (4.82%), PPF 1 L tax-free 7.1%.
    const want = (400000 * 3 * 0.688 + 300000 * 7 * 0.688 + 100000 * 7.1) / 800000;
    expect(r.after).toBeCloseTo(want, 5);
    expect(r.covered).toBeCloseTo(0.8);
    expect(blendedReturn([h("zer", "shares")], snapshots, today, 0.3)).toBeNull();
  });
});
