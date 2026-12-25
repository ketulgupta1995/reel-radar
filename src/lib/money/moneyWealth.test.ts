import { describe, expect, it } from "vitest";
import { bank, data, val } from "@/test/money";
import { everything, heldGroups, isLocked, monthsTo, targetPlan, yearChange } from "./moneyWealth";
import type { Holding, Snapshot } from "./savings";
import { withFdValues } from "./savingsMath";

const T = "2026-12-24";
const ids = ["fd", "bank", "mutual-funds", "pf-ppf", "stocks", "other"];
const categories = ids.map((id, order) => ({ id, name: id, color: "", order, updatedAt: 0 }));
const h = (id: string, categoryId: string, extra: Partial<Holding> = {}): Holding => ({ id, name: id, categoryId, updatedAt: 1, ...extra });
const snaps = (id: string, byMonth: Record<string, number>): Snapshot[] => Object.entries(byMonth).map(([month, value]) => ({ id: `${id}:${month}`, holdingId: id, month, value, updatedAt: 1 }));
const fd = (id: string, start: string, deposit: number, extra: Partial<Holding> = {}, termMonths = 24) => h(id, "fd", { fd: { deposit, start, termMonths, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: start, rate: 8, confirmed: true }] }, ...extra });
const build = (holdings: Holding[], snapshots: Snapshot[], values = [] as ReturnType<typeof val>[], today = T) => data(today, { settings: { values }, savings: { categories, holdings, snapshots: withFdValues(holdings, snapshots, today) } });

describe("this year", () => {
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
  it("counts an account opened this year as put in, and one sold as not lost", () => {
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
  it("starts at the first month there is, and in January looks back 12 months", () => {
    const fund = [h("Fund", "mutual-funds")];
    expect(yearChange(build(fund, snaps("Fund", { "2026-08": 100, "2026-12": 300 })))).toMatchObject({ since: "2026-08", change: 200 });
    expect(yearChange(build(fund, snaps("Fund", { "2025-11": 100, "2026-01": 150, "2027-01": 300 }), [], "2027-01-05"))).toMatchObject({ since: "2026-01", change: 150 });
    expect(yearChange(build(fund, snaps("Fund", { "2026-12": 300 })))).toBeNull();
  });
});

describe("the target", () => {
  const d = (values: ReturnType<typeof val>[]) => build([h("Fund", "mutual-funds")], snaps("Fund", { "2026-12": 1000000 }), values);
  it("says when you'll be there, and how much sooner with more each month", () => {
    expect(monthsTo(100, 200, 0)).toBe(0);
    expect(monthsTo(1010000, 1000000, 5000)).toBe(1); // 5,000 grown and 5,000 added
    expect(monthsTo(100, 0, 0)).toBeNull();
    const t = targetPlan(d([val("target", 2000000), val("goal", 20000)]))!;
    expect(t).toMatchObject({ share: 0.5, reached: false, extra: 10000 });
    expect(t.sooner! < t.month!).toBe(true);
  });
  it("is null without one, and has no date when it is too far", () => {
    expect(targetPlan(d([]))).toBeNull();
    expect(targetPlan(d([val("target", 900000)]))).toMatchObject({ reached: true, month: "2026-12" });
    expect(targetPlan(d([val("target", 9e11)]))).toMatchObject({ month: null });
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
