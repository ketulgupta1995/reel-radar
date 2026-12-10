import { describe, expect, it } from "vitest";
import { BUILT_IN_CATEGORIES, type FdTerms, type Holding, type Snapshot } from "./savings";
import {
  CHART_COLORS,
  DEPOSIT_COVER,
  OTHER_COLOR,
  analyticsSeries,
  bankBreakdown,
  bankOf,
  blendedReturn,
  fdLadder,
  headline,
  holdingRows,
  lastMonths,
  liquidity,
  monthlyChanges,
  movers,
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

describe("analyticsSeries", () => {
  it("groups by category, biggest first, coloured in that order", () => {
    const s = analyticsSeries(holdings, snapshots, cats, today, "category");
    expect(s.months).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(s.groups.map((g) => [g.name, g.color])).toEqual([
      ["Bank", CHART_COLORS[0]],
      ["FD", CHART_COLORS[1]],
      ["Shares", CHART_COLORS[2]],
      ["PF / PPF", CHART_COLORS[3]],
    ]);
    expect(s.groups[0].values).toEqual([380000, 400000, 400000]);
    expect(s.totals).toEqual([990000, 990000, 1000000]);
  });

  it("groups by bank (trimmed, case-insensitive) and by holding", () => {
    const banks = analyticsSeries(holdings, snapshots, cats, today, "bank");
    expect(banks.groups.map((g) => [g.name, g.values.at(-1)])).toEqual([
      ["SBI", 800000],
      ["Zerodha", 200000],
    ]);
    expect(bankOf(h("x", "bank"))).toBe("X");
    const each = analyticsSeries(holdings, snapshots, cats, today, "holding");
    expect(each.groups.map((g) => g.id)).toEqual(["sav", "fd1", "zer", "ppf"]);
  });

  it("folds groups past the colours into Other and leaves out empty ones", () => {
    const many = Array.from({ length: 9 }, (_, i) => h(`h${i}`, "bank"));
    const s = analyticsSeries([...many, h("empty", "bank")], many.map((x, i) => snap(x.id, "2026-12", 1000 * (i + 1))), cats, today, "holding");
    expect(s.groups).toHaveLength(CHART_COLORS.length);
    expect(s.groups.at(-1)).toMatchObject({ name: "Other (3)", color: OTHER_COLOR, values: [1000 + 2000 + 3000] });
    expect(s.groups.some((g) => g.id === "empty")).toBe(false);
    expect(s.totals).toEqual([45000]);
  });

  it("names an unknown category Other, and is empty with no snapshots", () => {
    const s = analyticsSeries([h("x", "gone")], [snap("x", "2026-12", 5)], [], today, "category");
    expect(s.groups.map((g) => g.name)).toEqual(["Other"]);
    expect(analyticsSeries(holdings, [], cats, today, "category")).toEqual({ months: [], totals: [], groups: [] });
  });

  it("cuts a series to its last months", () => {
    const s = analyticsSeries(holdings, snapshots, cats, today, "category");
    const two = lastMonths(s, 2);
    expect(two.months).toEqual(["2026-11", "2026-12"]);
    expect(two.groups[0].values).toEqual([400000, 400000]);
    expect(lastMonths(s, Infinity)).toEqual(s);
  });
});

describe("bankBreakdown", () => {
  it("shares, changes and deposits above the insurance cover", () => {
    const rows = bankBreakdown(holdings, snapshots, cats, today);
    expect(rows.map((r) => [r.name, r.value, Math.round(r.share * 100), r.change])).toEqual([
      ["SBI", 800000, 80, 0],
      ["Zerodha", 200000, 20, 10000],
    ]);
    // PPF isn't a deposit: savings 4 L + FD 3 L = 7 L, 2 L over the 5 L cover.
    expect(rows[0]).toMatchObject({ deposits: 700000, uninsured: 700000 - DEPOSIT_COVER });
    expect(rows[1].uninsured).toBe(0);
    expect(bankBreakdown(holdings, [], cats, today)).toEqual([]);
  });

  it("has no deposits for the Other bucket and no change with one month", () => {
    const many = Array.from({ length: 8 }, (_, i) => h(`h${i}`, "bank", { bank: `Bank ${i}` }));
    const rows = bankBreakdown(many, many.map((x) => snap(x.id, "2026-12", 600000)), cats, today);
    expect(rows.at(-1)).toMatchObject({ name: "Other (2)", deposits: 0, change: 0 });
    expect(rows[0].uninsured).toBe(100000);
  });
});

describe("changes and movers", () => {
  const full = analyticsSeries(holdings, snapshots, cats, today, "category");

  it("lists each month's change, counting the first shown against the month before it", () => {
    expect(monthlyChanges(full, full)).toEqual([
      { month: "2026-11", amount: 0 },
      { month: "2026-12", amount: 10000 },
    ]);
    expect(monthlyChanges(lastMonths(full, 1), full)).toEqual([{ month: "2026-12", amount: 10000 }]);
  });

  it("ranks what moved, leaving out what didn't", () => {
    const next = [...snapshots, snap("sav", "2026-12", 350000)];
    const s = analyticsSeries(holdings, next, cats, today, "category");
    expect(movers(s).map((m) => [m.name, m.amount])).toEqual([
      ["Shares", 10000],
      ["Bank", -50000],
    ]);
    expect(movers(lastMonths(s, 1))).toEqual([]);
  });

  it("sums up the range: growth since the month before it, average and falls", () => {
    const next = [...snapshots, snap("sav", "2026-12", 350000)];
    const s = analyticsSeries(holdings, next, cats, today, "category");
    expect(headline(s, s)).toEqual({ growth: { amount: -40000, pct: -40000 / 990000 * 100, since: "2026-10" }, average: -20000, fell: 1, months: 2 });
    expect(headline(lastMonths(s, 1), s).growth?.since).toBe("2026-11");
    const one = analyticsSeries(holdings, [snap("sav", "2026-12", 5)], cats, today, "category");
    expect(headline(one, one)).toEqual({ growth: null, average: null, fell: 0, months: 0 });
    const fromZero = analyticsSeries([h("a", "bank"), h("b", "bank")], [snap("a", "2026-11", 0), snap("b", "2026-12", 5)], cats, today, "category");
    expect(headline(fromZero, fromZero).growth?.pct).toBeNull();
  });
});

describe("liquidity, ladder, return and rows", () => {
  it("buckets money by how quickly it can be used", () => {
    const b = liquidity([...holdings, h("gold", "gold"), h("mine", "custom")], [...snapshots, snap("gold", "2026-12", 50000), snap("mine", "2026-12", 50000)], cats, "2026-12");
    expect(b.map((x) => [x.id, x.value])).toEqual([
      ["now", 400000],
      ["days", 300000],
      ["locked", 400000],
    ]);
    expect(liquidity([], [], cats, "2026-12").every((x) => x.share === 0)).toBe(true);
  });

  it("puts FD maturities in their month, leaving out auto-renewing ones", () => {
    const list = [...holdings, h("fd2", "fd", { fd: fd("2026-01-10", 24, true) })];
    const ladder = fdLadder(list, "2026-12", today);
    expect(ladder).toHaveLength(12);
    const june = ladder.find((l) => l.month === "2027-06")!;
    expect(june.names).toEqual(["FD1"]);
    expect(june.amount).toBeGreaterThan(100000);
    expect(ladder.filter((l) => l.amount > 0)).toHaveLength(1);
  });

  it("weights the after-tax return by value", () => {
    const r = blendedReturn(holdings, snapshots, today, 0.312)!;
    // Savings 4 L at 3% (2.06% after tax), FD 3 L at 7% (4.82%), PPF 1 L tax-free 7.1%.
    const want = (400000 * 3 * 0.688 + 300000 * 7 * 0.688 + 100000 * 7.1) / 800000;
    expect(r.after).toBeCloseTo(want, 5);
    expect(r.covered).toBeCloseTo(0.8);
    expect(blendedReturn([h("zer", "shares")], snapshots, today, 0.3)).toBeNull();
  });

  it("builds one row per holding with changes, rate and a 12-month trend", () => {
    const rows = holdingRows(holdings, snapshots, cats, today, 0.312);
    expect(rows.map((r) => r.id)).toEqual(["sav", "fd1", "zer", "ppf"]);
    const zer = rows.find((r) => r.id === "zer")!;
    expect(zer).toMatchObject({ bank: "Zerodha", value: 200000, share: 0.2, year: null, rate: null, color: CHART_COLORS[2] });
    expect(zer.month).toBeCloseTo((10000 / 190000) * 100);
    expect(zer.spark).toHaveLength(12);
    expect(zer.spark.slice(-3)).toEqual([210000, 190000, 200000]);
    expect(rows.find((r) => r.id === "ppf")!.rate).toBeCloseTo(7.1);
    expect(holdingRows(holdings, [], cats, today, 0.3)).toEqual([]);
  });

  it("drops archived holdings and finds a year's change", () => {
    const list = [h("a", "bank"), h("old", "bank", { archivedMonth: "2026-06" }), h("x", "gone")];
    const rows = holdingRows(list, [snap("a", "2025-12", 100), snap("a", "2026-12", 150), snap("old", "2026-01", 9), snap("x", "2026-12", 5)], [], today, 0.3);
    expect(rows.map((r) => r.id)).toEqual(["a", "x"]);
    expect(rows[0].year).toBeCloseTo(50);
    expect(rows[1].color).toBe(CHART_COLORS[0]); // no categories: both fall under "other"
    expect(holdingRows([h("z", "bank")], [snap("z", "2026-12", 0)], cats, today, 0.3)).toEqual([]);
  });
});
