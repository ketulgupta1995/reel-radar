import { describe, expect, it } from "vitest";
import { bank, big, data, pay, val } from "@/test/money";
import { accountCards, assumed, everything, heldGroups, lasts, monthsTo, saveFor, targetPlan, yearChange, yearTotals, yourPlan } from "./moneyWealth";
import { isLocked } from "./savingsAnalytics";
import type { Holding, Snapshot } from "./savings";
import { withFdValues } from "./savingsMath";

const T = "2026-12-24";
const ids = ["fd", "bank", "mutual-funds", "pf-ppf", "stocks", "other"];
const categories = ids.map((id, order) => ({ id, name: id, color: "", order, updatedAt: 0 }));
const h = (id: string, categoryId: string, extra: Partial<Holding> = {}): Holding => ({ id, name: id, categoryId, updatedAt: 1, ...extra });
const snaps = (id: string, byMonth: Record<string, number>): Snapshot[] => Object.entries(byMonth).map(([month, value]) => ({ id: `${id}:${month}`, holdingId: id, month, value, updatedAt: 1 }));
const fd = (id: string, start: string, deposit: number, extra: Partial<Holding> = {}, termMonths = 24) => h(id, "fd", { fd: { deposit, start, termMonths, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: start, rate: 8, confirmed: true }] }, ...extra });
const build = (holdings: Holding[], snapshots: Snapshot[], values = [] as ReturnType<typeof val>[], today = T) => data(today, { settings: { values }, savings: { categories, holdings, snapshots: withFdValues(holdings, snapshots, today) } });

describe("the last 12 months", () => {
  it("splits what was added into what you saved and what it earned", () => {
    const d = build(
      [bank([]), h("Fund", "mutual-funds"), h("Shares", "stocks")],
      [...snaps("bank-1", { "2025-12": 100000, "2026-12": 150000 }), ...snaps("Fund", { "2025-12": 50000, "2026-12": 70000 }), ...snaps("Shares", { "2025-12": 30000, "2026-12": 25000 })],
      [val("moved:Fund:2026-05", 12000), val("moved:Fund:2025-05", 99)],
    );
    // The fund rose 20,000: 12,000 put in. Shares fell 5,000.
    expect(yearChange(d)).toEqual({ since: "2025-12", change: 65000, saved: 62000, earned: 3000 });
    expect(everything(d)).toBe(245000);
  });
  it("counts an account opened since as put in, and one sold as not lost", () => {
    const d = build(
      [bank([]), h("New", "mutual-funds"), h("Sold", "mutual-funds", { archivedMonth: "2026-06" })],
      [...snaps("bank-1", { "2025-12": 1000, "2026-12": 1000 }), ...snaps("New", { "2026-03": 5000, "2026-12": 5600 }), ...snaps("Sold", { "2025-12": 8000, "2026-06": 9000 })],
      [val("moved:New:2026-03", 5000)], // said for the same month it was opened: once
    );
    expect(yearChange(d)).toMatchObject({ change: -2400, earned: 1600, saved: -4000 });
  });
  it("counts only an FD's interest, whether opened, renewed or cashed in", () => {
    const before = build([bank([]), fd("Old", "2025-06-10", 100000)], snaps("bank-1", { "2025-12": 1, "2026-12": 1 }));
    expect(yearChange(before)!.saved).toBe(0);
    expect(yearChange(before)!.earned).toBeGreaterThan(7000);
    const opened = build([bank([]), fd("New", "2026-06-10", 100000)], snaps("bank-1", { "2025-12": 1, "2026-12": 1 }));
    expect(yearChange(opened)!.saved).toBe(100000);
    const ended = build([bank([]), fd("Done", "2025-06-10", 100000, { archivedMonth: "2026-06" }, 12)], snaps("bank-1", { "2025-12": 1, "2026-12": 1 }));
    expect(yearChange(ended)!.earned).toBeGreaterThan(3000);
  });
  it("starts at the first month there is, and never more than 12 months back", () => {
    const fund = [h("Fund", "mutual-funds")];
    expect(yearChange(build(fund, snaps("Fund", { "2026-08": 100, "2026-12": 300 })))).toMatchObject({ since: "2026-08", change: 200 });
    expect(yearChange(build(fund, snaps("Fund", { "2025-11": 100, "2026-01": 150, "2027-01": 300 }), [], "2027-01-05"))).toMatchObject({ since: "2026-01", change: 150 });
    expect(yearChange(build(fund, snaps("Fund", { "2026-12": 300 })))).toBeNull();
    expect(yearChange(build(fund, snaps("Fund", { "2025-01": 100, "2025-06": 150, "2026-06": 300 }), [], "2026-06-05"))).toMatchObject({ since: "2025-06", change: 150 });
  });
  it("gives each month's total for the graph, one not typed keeping the month before", () => {
    const fund = [h("Fund", "mutual-funds"), h("Gold", "stocks")];
    expect(yearTotals(build(fund, [...snaps("Fund", { "2026-09": 100, "2026-11": 300 }), ...snaps("Gold", { "2026-10": 50 })]))).toEqual([100, 150, 350, 350]);
    expect(yearTotals(build(fund, snaps("Fund", { "2024-01": 100 })))).toHaveLength(13);
    expect(yearTotals(build(fund, []))).toEqual([]);
  });
});

describe("the target", () => {
  const d = (values: ReturnType<typeof val>[]) => build([h("Fund", "mutual-funds")], snaps("Fund", { "2026-12": 1000000 }), values);
  const T0 = { save: 10000, raise: 0, buy: 0, buyAt: 12, off: 0 };
  const still = [val("grow", 0), val("inflation", 0)]; // nothing grows and no price rises, so the sums can be done by hand
  it("counts what is saved, bought and spent on the way", () => {
    const flat = d(still);
    expect(monthsTo(flat, 1000000, T0)).toBe(0);
    expect(monthsTo(flat, 1100000, T0)).toBe(10);
    expect(monthsTo(flat, 1100000, { ...T0, save: 0 })).toBeNull();
    expect(monthsTo(flat, 1100000, { ...T0, buy: 50000, buyAt: 6 })).toBe(15);
    expect(monthsTo(flat, 1100000, { ...T0, buy: 50000, buyAt: 11 })).toBe(10); // there before it is bought
    expect(monthsTo(flat, 1100000, { ...T0, off: 2 }, 20000)).toBe(16); // two months cost 40,000 and save nothing
    expect(monthsTo(flat, 1300000, { ...T0, raise: 50 })).toBe(24); // 11 at 10,000, 12 at 15,000, one at 22,500
  });
  it("says what to save to get there in time", () => {
    const flat = d(still);
    expect(saveFor(flat, 1100000, 10, T0)).toBe(10000);
    expect(saveFor(flat, 1100000, 9, T0)).toBe(12000); // 11,112, in whole thousands
    expect(saveFor(flat, 1100000, 10, { ...T0, buy: 50000, buyAt: 6 })).toBe(15000);
    expect(saveFor(flat, 1000000, 5, T0)).toBe(0);
    expect(saveFor(flat, 1100000, 0, T0)).toBeNull();
  });
  it("takes off big expenses when they are due, yearly ones every year, and paid ones never", () => {
    const flat = d(still);
    const due = (...expenses: ReturnType<typeof big>[]) => monthsTo({ ...flat, savings: { ...flat.savings, expenses } }, 1200000, T0);
    expect(due()).toBe(20);
    expect(due(big("Trip", 30000, "2027-03"))).toBe(23);
    expect(due(big("Fees", 20000, "2027-03", { yearly: true }))).toBe(24);
    expect(due(big("Late", 30000, "2026-10"))).toBe(23); // still to pay: it comes out next month
    expect(due(big("Done", 30000, "2027-03", { paidOn: "2026-12-01" }))).toBe(20);
  });
  it("moves the target with prices, and grows money at its own accounts' rates", () => {
    expect(monthsTo(d([val("grow", 0), val("inflation", 6)]), 1100000, T0)!).toBeGreaterThan(10);
    expect(assumed(d([]))).toEqual({ grow: 6, funds: 6, prices: 5, raise: 5 });
    expect(assumed(d([val("grow:funds", 9), val("raise", 0), val("inflation", 4)]))).toEqual({ grow: 9, funds: 9, prices: 4, raise: 0 });
    // 8% before 31.2% tax, 7% tax-free, 3% before tax, and 6% before tax in the sweep-in FD.
    const rate = (x: Holding) => assumed(build([x], snaps(x.id, { "2026-12": 100000 }), [val("taxSlab", 30)])).grow;
    expect([rate(h("a", "bank", { rate: 8 })), rate(h("PPF", "pf-ppf")), rate(h("b", "bank")), rate(bank([], { everyday: 0 }))]).toEqual([5.5, 7, 2.1, 4.1]);
    expect(assumed(build([], [])).grow).toBe(4.1);
  });
  it("gives the date with raises and without", () => {
    const x = d([val("target", 5000000), val("goal", 20000)]);
    const t = targetPlan(x)!;
    expect(t).toMatchObject({ share: 0.2, reached: false, raise: 5 });
    expect(t.month! < t.flat!).toBe(true);
    expect(yourPlan(x)).toEqual({ save: 20000, raise: 5, buy: 0, buyAt: 12, off: 0 });
  });
  it("is null without one, and has no date when it is too far", () => {
    expect(targetPlan(d([]))).toBeNull();
    expect(targetPlan(d([val("target", 900000)]))).toMatchObject({ reached: true, month: "2026-12" });
    expect(targetPlan(d([val("target", 9e11)]))).toMatchObject({ month: null });
  });
});

describe("with no pay", () => {
  it("says how long the bank and FDs last, then shares, never PF", () => {
    const x = build([h("Savings", "bank"), h("Fund", "mutual-funds"), h("PPF", "pf-ppf")], [...snaps("Savings", { "2026-12": 95000 }), ...snaps("Fund", { "2026-12": 30000 }), ...snaps("PPF", { "2026-12": 900000 })]);
    expect(lasts(x)).toBeNull();
    expect(lasts({ ...x, txns: [pay("2026-11-05", "Shop", 10000)] })).toEqual({ usual: 10000, ready: 95000, months: 9, market: 30000, more: 3 });
  });
});

describe("what can be used", () => {
  it("groups accounts, with the sweep-in FD apart from everyday money", () => {
    const holdings = [bank([], { everyday: 20000 }), h("Shares", "stocks"), h("NPS Tier 1", "other"), h("PPF", "pf-ppf"), fd("City FD", "2026-01-10", 40000), fd("Ended FD", "2024-01-10", 1000, {}, 12), h("Empty", "bank")];
    const d = build(holdings, [...snaps("bank-1", { "2026-12": 90000 }), ...snaps("Shares", { "2026-11": 60000, "2026-12": 50000 }), ...snaps("NPS Tier 1", { "2026-12": 7000 }), ...snaps("PPF", { "2026-12": 8000 })]);
    const [ready, safe, locked] = heldGroups(d);
    expect(ready.rows.map((r) => [r.holding.name, r.part])).toEqual([["Salary bank", "everyday"], ["Shares", undefined], ["Ended FD", undefined]]);
    expect(ready.rows[1]).toMatchObject({ value: 50000, was: 60000 });
    expect(safe.rows.map((r) => r.id)).toEqual(["bank-1:sweep", "City FD"]);
    expect(safe.rows[0].value).toBe(70000);
    expect(locked).toMatchObject({ value: 15000 });
    expect(heldGroups(data(T))).toEqual([]);
  });
  it("leaves the split out when the balance is all everyday money or all in the FD", () => {
    const at = (everyday: number) => heldGroups(build([bank([], { everyday })], snaps("bank-1", { "2026-12": 9000 }))).map((g) => [g.id, g.value]);
    expect(at(10000)).toEqual([["ready", 9000]]);
    expect(at(0)).toEqual([["safe", 9000]]);
  });
  it("knows locked accounts by kind and name, unless you said otherwise", () => {
    expect(isLocked(h("My pension", "other"), categories)).toBe(true);
    expect(isLocked(h("EPF", "other", { locked: false }), categories)).toBe(false);
    expect(isLocked(h("Fund", "mutual-funds", { locked: true }), categories)).toBe(true);
    expect(isLocked(h("Fund", "mutual-funds"), categories)).toBe(false);
  });
});

it("has each account once, the main bank first and locked ones last", () => {
  const d = build(
    [h("NPS", "other"), h("Fund", "mutual-funds"), h("Small", "bank"), bank([], { everyday: 25000 })],
    [...snaps("NPS", { "2026-12": 900000 }), ...snaps("Fund", { "2026-11": 400000, "2026-12": 500000 }), ...snaps("Small", { "2026-12": 10 }), ...snaps("bank-1", { "2026-12": 100000 })],
  );
  expect(accountCards(d).map((c) => [c.holding.id, c.value, c.was, c.locked, c.toSpend])).toEqual([["bank-1", 100000, 0, false, 25000], ["Fund", 500000, 400000, false, null], ["Small", 10, 0, false, null], ["NPS", 900000, 0, true, null]]);
});
