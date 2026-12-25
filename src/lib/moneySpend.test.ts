import { describe, expect, it } from "vitest";
import { bank, big, bill, data, pay, upi, val } from "@/test/money";
import { afford, canSpend, catchUp, dayBars, dayStrip, freshSummary, howSoon, limitLeft, limitSpan, mainSource, monthEnd, pushedOver, repeats, shareOut, spendIn, usualDay, whatChanged } from "./moneySpend";
import { billsToCome, period } from "./moneyNow";
import type { Holding, Snapshot } from "./savings";

const meera = { id: "meera", name: "Meera", aliases: [], updatedAt: 1 };
const paidOn = (day: number, month = "2026-12") => [val("income", 100000), val("salaryDay", day), val(`salary:${month}`, 100000, { at: new Date(`${month}-01T08:00:00`).getTime() })];
// Three ordinary months of 300 a day on food (9,300 in a 31-day month).
const usual = ["2026-09", "2026-10", "2026-11"].flatMap((m) => Array.from({ length: m === "2026-10" ? 31 : 30 }, (_, i) => pay(`${m}-${String(i + 1).padStart(2, "0")}`, "Canteen", 300)));
const T = "2026-12-24";

describe("the limit", () => {
  it("runs from payday to payday, counting bills but not SIPs to come", () => {
    const d = data(T, {
      settings: { people: [meera], values: [...paidOn(10), val("limit:total", 50000)] },
      savings: { recurring: [bill("Power", 2000, 27), bill("Rent", 9000, 5), bill("SIP", 5000, 28, { kind: "saving" })], ticks: [{ id: "rent:2026-12", state: "paid", updatedAt: 1 }] },
      txns: [pay("2026-12-09", "Before payday", 7000), pay("2026-12-10", "Shop", 1000), pay("2026-12-12", "Croma", 18500, { oneOff: true }), pay("2026-12-15", "Bus", 500, { personId: "meera" }), pay("2026-12-16", "Recharge", 300, { category: "bills" })],
    });
    // Rent due on 5 January comes out of this limit, since payday is the 10th.
    expect(limitLeft(d)).toMatchObject({ from: "2026-12-10", until: "2027-01-10", daily: 1500, oneOffs: 18500, bills: 300, toCome: 11000, total: 20300, left: 18700 });
    expect(limitLeft(data(T))).toBeNull();
  });
  it("leaves out a payment you said doesn't count, and counts money nobody can explain", () => {
    const parts = { settings: { values: [...paidOn(1), val("limit:total", 20000)] }, txns: [pay("2026-12-12", "Croma", 18500, { oneOff: true, offLimit: true }), pay("2026-12-13", "Shop", 500)] };
    expect(limitLeft(data(T, parts))).toMatchObject({ total: 500, left: 19500 });
    const gap = { ...parts, savings: { holdings: [bank([["2026-12-01T09:00", 60000], [`${T}T09:00`, 38000]])] } };
    expect(limitLeft(data(T, gap))).toMatchObject({ unknown: 3000, total: 3500, left: 16500 });
  });
  it("counts a bill ticked without a payment on the day it was due", () => {
    const d = data(T, { savings: { recurring: [bill("Rent", 9000, 31)], ticks: [{ id: "rent:2026-11", state: "paid", updatedAt: 1 }] } });
    expect(spendIn(d, "2026-11-30", "2026-12-01")).toMatchObject({ bills: 9000, total: 9000 });
    expect(spendIn(d, "2026-11-01", "2026-11-30").total).toBe(0);
  });
  it("gives an earlier month the stretch that covers most of it", () => {
    const at = (day: number) => data(T, { settings: { values: paidOn(day) } });
    expect(limitSpan(at(1), "2026-11")).toEqual({ from: "2026-11-01", until: "2026-12-01" });
    expect(limitSpan(at(28), "2026-11")).toEqual({ from: "2026-10-28", until: "2026-11-28" });
    expect(limitSpan(data(T), "2026-11")).toEqual({ from: "2026-11-01", until: "2026-12-01" });
  });
  it("keeps counting today while the salary is late", () => {
    const d = data("2027-01-02", { settings: { values: [...paidOn(1), val("limit:total", 5000)] }, txns: [pay("2027-01-02", "Shop", 700)] });
    expect(limitLeft(d)).toMatchObject({ until: "2027-01-01", total: 700, left: 4300 });
    expect(canSpend(d)).toMatchObject({ today: null, end: null });
  });
});

describe("canSpend", () => {
  const typed = (value: number) => ({ holdings: [bank([[T, value]])] });
  it("takes the lower of the limit and the bank", () => {
    const values = [...paidOn(1), val("limit:total", 30000)];
    const d = data(T, { settings: { values }, savings: typed(50000), txns: [...usual, pay("2026-12-02", "Shop", 21600), pay(T, "Tea", 100, { source: "cash" })] });
    const c = canSpend(d);
    expect(c).toMatchObject({ state: "ok", by: "limit", left: 8300 });
    expect(c.today!.left).toBeCloseTo(8400 / 8 - 100);
    expect(c.today!.after).toBeCloseTo(1050);
    expect(c.end).toBeCloseTo(8300 - (21700 / 24) * 7, 1);
    expect(canSpend(data(T, { settings: { values }, savings: typed(4000) }))).toMatchObject({ state: "ok", by: "bank", left: 4000 });
    expect(canSpend(data(T, { savings: typed(4000) }))).toMatchObject({ state: "ok", by: "bank", limit: null, end: null });
    expect(canSpend(data(T))).toMatchObject({ state: "none" });
  });
  it("says short before over, and over before old", () => {
    const values = [...paidOn(1), val("limit:total", 1000)];
    const txns = [upi("2026-12-10", "Shop", 5000)];
    const recurring = [bill("Rent", 9000, 27)];
    expect(canSpend(data(T, { settings: { values }, savings: { ...typed(2000), recurring }, txns }))).toMatchObject({ state: "short", left: -7000 });
    expect(canSpend(data(T, { settings: { values }, savings: { ...typed(90000), recurring }, txns }))).toMatchObject({ state: "over", by: "limit", left: -13000, usual: 0 });
  });
  it("is a guess once your statement stops three days back", () => {
    const settings = { values: [...paidOn(1), val("limit:total", 30000)] };
    const upTo = (day: number) => data(T, { settings, txns: [...usual, upi(`2026-12-${day}`, "Shop", 10000)] });
    expect(canSpend(upTo(22)).state).toBe("ok");
    const c = canSpend(upTo(18));
    const perDay = (300 * 91) / 3 / (91 / 3);
    expect(usualDay(upTo(18))).toBeCloseTo(perDay);
    expect(c).toMatchObject({ state: "old", known: 20000, usual: 1800, left: 18200, seen: { date: "2026-12-18", days: 6, old: true }, today: null });
  });
  it("trusts a balance typed today for the bank, but not for the limit until there are two", () => {
    const settings = { values: [...paidOn(1), val("limit:total", 90000)] };
    const txns = [upi("2026-12-12", "Shop", 1000)];
    expect(canSpend(data(T, { settings, txns, savings: typed(20000) }))).toMatchObject({ state: "ok", by: "bank", left: 20000 });
    expect(canSpend(data(T, { settings, txns, savings: typed(200000) }))).toMatchObject({ state: "old", by: "limit" });
    expect(canSpend(data(T, { settings, txns, savings: { holdings: [bank([["2026-12-13", 201000], [T, 200000]])] } }))).toMatchObject({ state: "ok", by: "limit", left: 88000 });
  });
  it("without a statement, goes by the balance or the last payment typed", () => {
    expect(canSpend(data(T, { savings: { holdings: [bank([["2026-12-16", 5000]])] } })).state).toBe("old");
    expect(canSpend(data(T, { savings: { holdings: [bank([["2026-12-17", 5000]])] } })).state).toBe("ok");
    expect(canSpend(data(T, { settings: { values: [val("limit:total", 9000)] }, txns: [pay("2026-12-10", "Shop", 100)] }))).toMatchObject({ state: "old", seen: { days: 14 } });
  });
  it("goes by the app you use most, not one you hardly touch", () => {
    const d = data(T, { txns: [upi("2026-12-10", "A", 1), upi("2026-12-11", "B", 1), upi(T, "C", 1, { source: "paytm" })] });
    expect(mainSource(d)).toMatchObject({ app: "gpay", upTo: "2026-12-11" });
    expect(mainSource(data(T))).toBeUndefined();
  });
  it("shares out what is left of today", () => {
    expect(shareOut(700, 7, 0)).toEqual({ left: 100, after: 100 });
    expect(shareOut(600, 7, 800)).toEqual({ left: 0, after: 100 });
    expect(shareOut(50, 1, 20)).toEqual({ left: 50, after: null });
    expect(shareOut(0, 1, 20)).toEqual({ left: 0, after: null });
  });
  it("names what pushed it over", () => {
    const txns = [...usual, pay("2026-12-12", "Croma", 18500, { oneOff: true, category: "shopping" }), pay("2026-12-13", "Canteen", 15000), pay("2026-12-14", "Bus", 90, { category: "transport" })];
    expect(pushedOver(data(T, { settings: { values: [val("limit:total", 20000)] }, txns }))).toMatchObject([{ title: "Croma", sub: "oneOff", amount: 18500 }, { category: "food", sub: "category", amount: 7800 }]);
    expect(pushedOver(data(T))).toEqual([]);
  });
});

it("lays out the days to payday with their bills", () => {
  const recurring = [bill("Power", 1800, 27), bill("Late one", 400, 20), bill("SIP", 5000, 31, { kind: "saving" })];
  const strip = (today: string, day = 1) => {
    const d = data(today, { settings: { values: paidOn(day) }, savings: { recurring } });
    const p = period(d);
    return dayStrip(d, billsToCome(d, p.start, p.until));
  };
  const near = strip("2026-12-25");
  expect(near).toHaveLength(8);
  expect(near[0]).toMatchObject({ today: true, amount: 400 });
  expect(near[2]).toMatchObject({ date: "2026-12-27", amount: 1800 });
  expect(near.at(-1)).toMatchObject({ date: "2027-01-01", pay: true });
  expect(strip("2026-12-12", 10).map((c) => c.date).slice(-2)).toEqual(["2026-12-18", "2027-01-10"]);
  expect(strip("2027-01-01")).toEqual([]);
});

it("offers payments you make again and again", () => {
  const txns = [pay("2026-12-20", "Chai Point", 60), pay("2026-12-18", "Chai Point", 60), pay("2026-12-01", "Metro", 251), pay("2026-11-20", "Metro", 251), pay("2026-12-15", "Metro", 251), pay("2026-12-02", "Cash", 100), pay("2026-12-03", "Cash", 100), pay("2026-12-04", "Once", 5), pay("2026-10-01", "Old", 9), pay("2026-10-02", "Old", 9)];
  expect(repeats(data(T, { txns }))).toEqual([{ payee: "Metro", amount: 251, category: "food", source: "manual" }, { payee: "Chai Point", amount: 60, category: "food", source: "manual" }]);
});

describe("can I afford it", () => {
  const settings = { values: [...paidOn(1), val("limit:total", 20000)] };
  const at = (balance: number) => data(T, { settings, savings: { holdings: [bank([[T, balance]])] }, txns: [...usual, pay("2026-12-02", "Shop", 12000)] });
  it("checks the limit and the bank", () => {
    expect(afford(at(30000), 5000)).toMatchObject({ fits: true, limit: { limit: 20000, after: 3000 }, bank: { after: 25000 }, later: null, save: null });
    expect(afford(data(T), 10)).toMatchObject({ fits: false, limit: null, bank: null, later: null, save: null });
  });
  it("says when it could fit, and how to save for it", () => {
    // January: 20,000 − 31 × 300 = 10,700 to spare.
    expect(afford(at(30000), 9000)).toMatchObject({ fits: false, later: { date: "2027-01-01", left: 1700 }, save: { each: 4500, months: 2, due: "2027-02" } });
    expect(afford(at(30000), 32000)).toMatchObject({ later: null, save: { months: 3, each: 10667 } });
    expect(afford(at(30000), 900000)).toMatchObject({ later: null, save: null });
  });
});

it("lists what keeps the numbers right", () => {
  expect(catchUp(data(T)).map((c) => c.id)).toEqual(["balance", "payday"]);
  const d = data(T, {
    settings: { people: [meera], values: paidOn(1) },
    savings: { holdings: [bank([["2026-12-01T09:00", 60000], [T, 50000]])] },
    txns: [upi("2026-12-10", "Zed", 1000, { category: "other" }), upi("2026-12-11", "Bus", 950, { personId: "meera" })],
  });
  expect(catchUp(d)).toMatchObject([{ id: "gap", gap: { missing: 9000 } }, { id: "statement:gpay:me" }, { id: "statement:gpay:meera", source: { days: 13 } }, { id: "sort", payees: 1, total: 1000 }, { id: "owed:meera", amount: 950 }]);
});

describe("a month", () => {
  const txns = [...usual, pay("2026-12-03", "Cafe", 9000), pay("2026-12-03", "Canteen", 300), pay("2026-12-04", "Croma", 9999, { oneOff: true })];
  it("goes day by day, everyday spending only", () => {
    const bars = dayBars(data(T, { txns }), "2026-12");
    expect(bars).toHaveLength(31);
    expect(bars[2]).toEqual({ date: "2026-12-03", amount: 9300, payees: ["Cafe", "Canteen"] });
    expect(bars[3].amount).toBe(0);
  });
  it("lists only what differs from usual", () => {
    expect(whatChanged(data(T, { txns }), "2026-12")).toMatchObject([{ id: "food", amount: 9300, usual: 7200, diff: 2100 }]);
    expect(whatChanged(data(T), "2026-12")).toEqual([]);
  });
  it("ends in a summary with what to watch", () => {
    const gym = (m: string, n: number) => pay(`${m}-05`, "Gym", n, { category: "bills" });
    const fd: Holding = { id: "fd", name: "City FD", categoryId: "fd", updatedAt: 1, fd: { deposit: 1000, start: "2026-02-10", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }] } };
    const d = data("2027-01-02", { settings: { values: [...paidOn(1), val("goal", 30000)] }, savings: { holdings: [fd], recurring: [bill("Gym", 500, 5)], expenses: [big("Trip", 6000, "2027-02")] }, txns: [...txns, gym("2026-10", 500), gym("2026-11", 500), gym("2026-12", 700)] });
    const end = monthEnd(d, "2026-12");
    expect(end).toMatchObject({ month: "2026-12", saved: 100000 - 9300 - 9999 - 700, goal: 30000 });
    expect(end.watch.map((w) => w.kind)).toEqual(["price", "expense", "fd"]);
    expect(monthEnd(data(T, { txns: [...txns, pay("2026-11-20", "Feast", 9000)] }), "2026-11")).toMatchObject({ saved: null, watch: [{ kind: "category", category: "food" }] });
    expect(freshSummary(d)).toBe("2026-12");
    expect(freshSummary({ ...d, today: "2027-01-08" })).toBeNull();
    expect(freshSummary(data("2027-01-02"))).toBeNull();
  });
});

it("says how soon savings can be used", () => {
  const h = (id: string, categoryId: string): Holding => ({ id, name: id, categoryId, updatedAt: 1 });
  const snap = (id: string, value: number): Snapshot => ({ id: `${id}:2026-12`, holdingId: id, month: "2026-12", value, updatedAt: 1 });
  const categories = ["fd", "bank", "mutual-funds", "pf-ppf", "other"].map((id, order) => ({ id, name: id, color: "", order, updatedAt: 0 }));
  const holdings = [bank([]), h("Fund", "mutual-funds"), h("City FD", "fd"), h("PPF", "pf-ppf"), h("Empty", "bank")];
  const s = howSoon(data(T, { txns: usual, savings: { categories, holdings, snapshots: [snap("bank-1", 99999), snap("Fund", 91000), snap("City FD", 5000), snap("PPF", 7000)] } }));
  expect(s.groups).toEqual([{ id: "days", value: 91000, names: ["Fund"] }, { id: "early", value: 5000, names: ["City FD"] }, { id: "locked", value: 7000, names: ["PPF"] }]);
  expect(s.months).toBeCloseTo(10);
  expect(howSoon(data(T))).toEqual({ groups: [], months: null });
});
