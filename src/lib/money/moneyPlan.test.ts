import { describe, expect, it } from "vitest";
import { bank, bill, data, pay, upi, val } from "@/test/money";
import { FAMILY, checkIn, heldBefore, homeOf, monthPlan, stillFree, typedAccounts, whoOf } from "./moneyPlan";
import type { Holding, Snapshot } from "./savings";

const T = "2026-12-24"; // a Thursday
const plan = [val("income", 100000), val("goal", 40000), val("budget:home", 35000)];
const h = (id: string, categoryId: string, extra: Partial<Holding> = {}): Holding => ({ id, name: id, categoryId, updatedAt: 1, ...extra });
const snap = (id: string, month: string, value: number): Snapshot => ({ id: `${id}:${month}`, holdingId: id, month, value, updatedAt: 1 });

it("tells the family home's spending from yours", () => {
  const d = data(T, { settings: { values: [val("home:corner cafe", 1), val("home:power board", 0)] } });
  const home = (extra: Parameters<typeof pay>[3], payee = "Shop") => homeOf(d, pay(T, payee, 1, extra));
  expect(home({ category: "groceries" })).toBe(true);
  expect(home({ category: "food" })).toBe(false);
  expect(home({ category: "food", personId: "meera" })).toBe(true); // someone else in the family paid
  expect(home({ category: "food" }, "Corner Cafe")).toBe(true); // what you said about the payee
  expect(home({ category: "bills" }, "Power Board")).toBe(false);
  expect(home({ category: "groceries", home: false }, "Corner Cafe")).toBe(false); // what you said about this one
});

it("knows whom a payment was for", () => {
  const meera = { id: "meera", name: "Meera", aliases: [], updatedAt: 1 };
  const d = data(T, { settings: { people: [meera] } });
  const who = (extra: Parameters<typeof pay>[3]) => whoOf(d, pay(T, "Shop", 1, extra));
  expect(who({ home: true })).toBe(FAMILY);
  expect(who({ home: true, member: "meera" })).toBe("meera");
  expect(who({ home: false })).toBe("me");
  expect(who({ kind: "settlement", personId: "meera", category: "family" })).toBe("meera");
  expect(who({ personId: "meera" })).toBe("meera"); // typed as hers in an older version
  expect(who({ home: true, member: "gone" })).toBe(FAMILY); // someone removed since
  expect(who({ category: "groceries" })).toBe(FAMILY); // nobody said: the category decides
});

describe("a month's plan", () => {
  it("takes what you save off first, then splits the rest", () => {
    const d = data(T, {
      settings: { values: plan },
      savings: { recurring: [bill("Power", 2000, 27), bill("SIP", 5000, 28, { kind: "saving" })], holdings: [bank([["2026-12-06", 50000], ["2026-12-20", 40000]])] },
      txns: [pay("2026-12-02", "Big Basket", 6000, { category: "groceries" }), pay("2026-12-10", "Cafe", 1000), upi("2026-12-11", "Not recorded", 700, { unknown: true, category: "other" }), upi("2026-12-12", "Not recorded", 300, { unknown: true, home: true, category: "other" })],
    });
    const p = monthPlan(d, "2026-12");
    // 10,000 left the bank between the balances, 2,000 of it recorded.
    expect(p).toMatchObject({ budget: 60000, notRecorded: 8700, home: { spent: 6300, budget: 35000 }, me: { spent: 1000, budget: 25000 }, spent: 16000, toCome: 2000, left: 42000, saved: 84000 });
    expect(monthPlan(d, "2026-11")).toMatchObject({ spent: 0, toCome: 0, left: 60000 });
  });
  it("goes by the spending limit when there is no goal, or one the salary can't make", () => {
    expect(monthPlan(data(T, { settings: { values: [val("income", 5), val("goal", 40000), val("limit:total", 20000), val("salary:2026-12", 7)] } }), "2026-12")).toMatchObject({ salary: 7, budget: 20000, me: { budget: undefined } });
    expect(monthPlan(data(T), "2026-12")).toMatchObject({ salary: 0, budget: null, left: null });
    expect(monthPlan(data(T, { settings: { values: [val("income", 50000), val("goal", 40000), val("budget:home", 35000)] } }), "2026-12").me.budget).toBeUndefined(); // the home's alone is more than there is
  });
});

describe("what is still free", () => {
  const held = (value: number, extra: Partial<Holding> = {}) => ({ holdings: [bank([[T, value]], extra)] });
  it("is the lower of the plan and the bank's everyday part", () => {
    expect(stillFree(data(T, { settings: { values: plan }, savings: held(900000) }))).toMatchObject({ by: "plan", amount: 60000, days: 8, perDay: 7500, state: "good" });
    expect(stillFree(data(T, { settings: { values: plan }, savings: held(900000, { everyday: 20000 }) }))).toMatchObject({ by: "bank", amount: 20000 });
    expect(stillFree(data(T, { savings: held(4000) }))).toMatchObject({ by: "bank", amount: 4000 });
    expect(stillFree(data(T, { settings: { values: plan } }))).toMatchObject({ by: "plan", amount: 60000 });
    expect(stillFree(data(T))).toMatchObject({ amount: null, perDay: 0, state: "good" });
  });
  it("says when it goes too fast, or is over", () => {
    const spent = (amount: number, today = "2026-12-10") => stillFree(data(today, { settings: { values: plan }, txns: [pay("2026-12-02", "Shop", amount)] })).state;
    expect([spent(20000), spent(30000), spent(61000)]).toEqual(["good", "fast", "over"]);
  });
});

describe("check-ins", () => {
  const savings = (last: string, month = "2026-12") => ({ holdings: [bank([[last, 100]]), h("Fund", "mutual-funds"), h("Old", "gold", { archivedMonth: "2026-10" }), h("FD", "fd", { fd: { deposit: 1, start: "2026-01-01", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: true, rates: [] } })], snapshots: [snap("Fund", month, 500)] });
  it("are on Sundays, and wait until one is done", () => {
    expect(checkIn(data(T, { savings: savings("2026-12-20") }))).toEqual({ kind: "week", due: false, next: "2026-12-27", numbers: 1 });
    expect(checkIn(data(T, { savings: savings("2026-12-19") }))).toEqual({ kind: "week", due: true, next: "2026-12-20", numbers: 1 });
    expect(checkIn(data("2026-12-27", { savings: savings("2026-12-20") }))).toMatchObject({ due: true, next: "2026-12-27" });
    expect(checkIn(data(T))).toBeNull();
    expect(checkIn(data(T, { savings: { holdings: [bank([])] } }))).toMatchObject({ kind: "week", due: true });
  });
  it("ask for every account the first time in a month, but not FDs or closed ones", () => {
    const d = data("2027-01-03", { savings: savings("2026-12-27") });
    expect(checkIn(d)).toEqual({ kind: "month", due: true, next: "2027-01-03", numbers: 2 });
    expect(typedAccounts(d).map((x) => x.id)).toEqual(["Fund"]);
    expect(heldBefore(d, "Fund")).toBe(500);
  });
});

