import { describe, expect, it } from "vitest";
import { bank, big, bill, data, pay, upi, val } from "@/test/money";
import { FAMILY } from "./moneyPlan";
import { afford, averageMonth, baseOf, catchUp, categoriesFor, compared, dayBars, entriesFor, monthBars, monthEnd, payeesFor, repeats, usualDay, usualMonth, whatChanged } from "./moneySpend";
import type { Holding } from "./savings";

const meera = { id: "meera", name: "Meera", aliases: [], updatedAt: 1 };
const paidOn = (day: number, month = "2026-12") => [val("income", 100000), val("salaryDay", day), val(`salary:${month}`, 100000, { at: new Date(`${month}-01T08:00:00`).getTime() })];
// Three ordinary months of 300 a day on food (9,300 in a 31-day month).
const usual = ["2026-09", "2026-10", "2026-11"].flatMap((m) => Array.from({ length: m === "2026-10" ? 31 : 30 }, (_, i) => pay(`${m}-${String(i + 1).padStart(2, "0")}`, "Canteen", 300)));
const T = "2026-12-24";

it("knows what an ordinary day costs", () => {
  expect(usualDay(data(T, { txns: usual }))).toBeCloseTo(300);
  expect(usualDay(data(T, { txns: [pay("2026-12-02", "Shop", 2400)] }))).toBe(100); // no usual yet: this month's pace
  expect(usualDay(data("2026-12-02", { txns: [pay("2026-12-02", "Shop", 2400)] }))).toBeNull();
});

it("offers payments you make again and again", () => {
  const txns = [pay("2026-12-20", "Chai Point", 60), pay("2026-12-18", "Chai Point", 60), pay("2026-12-01", "Metro", 251), pay("2026-11-20", "Metro", 251), pay("2026-12-15", "Metro", 251), pay("2026-12-02", "Cash", 100), pay("2026-12-03", "Cash", 100), pay("2026-12-04", "Once", 5), pay("2026-10-01", "Old", 9), pay("2026-10-02", "Old", 9)];
  expect(repeats(data(T, { txns }))).toEqual([{ payee: "Metro", amount: 251, category: "food", source: "manual" }, { payee: "Chai Point", amount: 60, category: "food", source: "manual" }]);
});

describe("can I afford it", () => {
  const settings = { values: [...paidOn(1), val("limit:total", 20000)] };
  const at = (balance: number) => data(T, { settings, savings: { holdings: [bank([[T, balance]])] }, txns: [...usual, pay("2026-12-02", "Shop", 12000)] });
  it("checks the plan and the bank", () => {
    expect(afford(at(30000), 5000)).toMatchObject({ fits: true, plan: { after: 3000, saves: undefined }, bank: { after: 25000 }, later: null, save: null });
    expect(afford(data(T), 10)).toMatchObject({ fits: false, plan: null, bank: null, later: null, save: null });
  });
  it("says when it could fit, and how to save for it", () => {
    // January: 20,000 − 31 × 300 = 10,700 to spare.
    expect(afford(at(30000), 9000)).toMatchObject({ fits: false, later: { date: "2027-01-01", left: 1700 }, save: { each: 4500, months: 2, due: "2027-02" } });
    expect(afford(at(30000), 32000)).toMatchObject({ later: null, save: { months: 3, each: 10667 } });
    expect(afford(at(30000), 900000)).toMatchObject({ later: null, save: null });
  });
});

it("lists what keeps the numbers right", () => {
  expect(catchUp(data(T)).map((c) => c.id)).toEqual(["payday"]);
  const d = data(T, {
    settings: { people: [meera], values: paidOn(1) },
    savings: { holdings: [bank([["2026-12-01T09:00", 60000], [T, 50000]])] },
    txns: [upi("2026-12-10", "Zed", 1000, { category: "other" }), upi("2026-12-11", "Bus", 950, { personId: "meera" })],
  });
  expect(catchUp(d)).toMatchObject([{ id: "gap", gap: { missing: 9000 } }, { id: "sort", payees: 1, total: 1000 }]);
});

describe("a month", () => {
  const txns = [...usual, pay("2026-12-03", "Cafe", 9000), pay("2026-12-03", "Canteen", 300), pay("2026-12-04", "Croma", 9999, { oneOff: true })];
  it("goes day by day, everyday spending only", () => {
    const bars = dayBars(data(T, { txns }), "2026-12");
    expect(bars).toHaveLength(31);
    expect(bars[2]).toEqual({ date: "2026-12-03", amount: 9300, categories: ["food"] });
    expect(bars[3].amount).toBe(0);
  });
  it("lists only what differs from usual", () => {
    expect(whatChanged(data(T, { txns }), "2026-12")).toMatchObject([{ id: "food", amount: 9300, usual: 7200, diff: 2100 }]);
    expect(compared(data(T, { txns }), "2026-12")!.all.map((c) => c.id)).toEqual(["food"]);
    expect(whatChanged(data(T), "2026-12")).toEqual([]);
  });
  it("is held against the same days of last month, then against the usual month", () => {
    const last = [pay("2026-11-05", "Shop", 1000, { category: "groceries" }), pay("2026-11-28", "Shop", 700, { category: "groceries" })];
    const d = data(T, { txns: [...last, pay("2026-12-05", "Shop", 900, { category: "groceries" }), pay("2026-12-06", "Shop", 800, { category: "groceries" })] });
    expect(baseOf(d, "2026-12")).toEqual({ kind: "last", months: ["2026-11"], day: 24 });
    expect(compared(d, "2026-12")).toMatchObject({ diff: 700, changed: [{ id: "groceries", amount: 1700, usual: 1000, more: 1, who: null }] });
    expect(baseOf(data(T, { txns: usual }), "2026-12")).toMatchObject({ kind: "usual", months: ["2026-11", "2026-10", "2026-09"] });
    expect(baseOf(d, "2026-11")).toBeNull();
    // A statement that stops before the day leaves last month too short to compare with.
    const short = data("2026-12-24", { settings: { values: [val("cover:gpay:me:2026-11", 10), val("cover:gpay:me:2026-12", 24)] }, txns: [upi("2026-11-05", "Shop", 1000), upi("2026-12-05", "Shop", 1000)] });
    expect(baseOf(short, "2026-12")).toBeNull();
  });
  it("can be for one person, and says whose change it was", () => {
    const d = data(T, {
      settings: { people: [meera] },
      txns: [
        pay("2026-11-05", "Shoes", 1000, { category: "shopping", home: true, member: "meera" }), pay("2026-11-06", "Shirt", 500, { category: "shopping", home: false }),
        pay("2026-12-05", "Shoes", 1100, { category: "shopping", home: true, member: "meera" }), pay("2026-12-06", "Shirt", 2500, { category: "shopping", home: false }),
        pay("2026-12-07", "Milk", 60, { category: "groceries", home: true }), pay("2026-12-08", "Meera", 400, { kind: "settlement", personId: "meera", category: "family" }), pay("2026-12-09", "Not recorded", 77, { unknown: true, oneOff: true }),
      ],
    });
    const total = (who: string) => entriesFor(d, "2026-12", who).reduce((n, e) => n + e.amount, 0);
    expect([total("all"), total(FAMILY), total("meera"), total("me")]).toEqual([4137, 1560, 1500, 2500]);
    expect(compared(d, "2026-12")!.changed[0]).toMatchObject({ id: "shopping", diff: 2100, more: 0, who: "me" });
    expect(compared(d, "2026-12", "meera")!.changed).toMatchObject([{ id: "family", diff: 400, who: null }]);
    expect(categoriesFor(entriesFor(d, "2026-12", "meera"))).toEqual([{ id: "shopping", amount: 1100, count: 1 }, { id: "family", amount: 400, count: 1 }]);
  });
  it("costs the average of the whole months before, or what is planned", () => {
    expect(usualMonth(data(T, { txns: usual }))).toBeCloseTo((9000 + 9300 + 9000) / 3);
    expect(usualMonth(data(T, { settings: { values: [val("income", 100000), val("goal", 40000)] } }))).toBe(60000);
    expect(usualMonth(data(T))).toBeNull();
  });
  it("ends in a summary with what to watch", () => {
    const gym = (m: string, n: number) => pay(`${m}-05`, "Gym", n, { category: "bills" });
    const fd: Holding = { id: "fd", name: "City FD", categoryId: "fd", updatedAt: 1, fd: { deposit: 1000, start: "2026-02-10", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }] } };
    const d = data("2027-01-02", { settings: { values: [...paidOn(1), val("goal", 30000)] }, savings: { holdings: [fd], recurring: [bill("Gym", 500, 5)], expenses: [big("Trip", 6000, "2027-02")] }, txns: [...txns, gym("2026-10", 500), gym("2026-11", 500), gym("2026-12", 700)] });
    const end = monthEnd(d, "2026-12");
    expect(end).toMatchObject({ month: "2026-12", saved: 100000 - 9300 - 9999 - 700, goal: 30000 });
    expect(end.watch.map((w) => w.kind)).toEqual(["price", "expense", "fd"]);
    // What left the bank without a record wasn't saved either.
    const gone = { ...d, savings: { ...d.savings, holdings: [fd, bank([["2026-12-10", 50000], ["2026-12-20", 49000]])] } };
    expect(monthEnd(gone, "2026-12")).toMatchObject({ saved: end.saved! - 1000, spent: end.spent + 1000 });
    expect(monthEnd(data(T, { txns: [...txns, pay("2026-11-20", "Feast", 9000)] }), "2026-11")).toMatchObject({ saved: null, watch: [{ kind: "category", category: "food" }] });
    // Nor is what a half imported month left.
    const half = { ...d, txns: [...d.txns, upi("2026-12-09", "Cafe", 10)], settings: { ...d.settings, values: [...d.settings.values, val("cover:gpay:me:2026-12", 15)] } };
    expect(monthEnd(half, "2026-12").saved).toBeNull();
  });
});

describe("month by month", () => {
  const money = (date: string, amount: number, payee = "Interest") => pay(date, payee, amount, { kind: "income", category: "other" });
  const settings = { values: [val("income", 100000), val("salaryDay", 1), val("salary:2026-11", 110000), val("salary:2026-12", 105000)] };
  const txns = [pay("2026-10-05", "Shop", 20000), pay("2026-10-06", "Laptop", 90000, { oneOff: true }), money("2026-10-30", 110000, "Employer"), money("2026-11-10", 500), pay("2026-11-12", "Shop", 30000), pay("2026-12-02", "Shop", 4000)];
  const d = data(T, { settings, txns });

  it("sets what came in beside what was spent, one-offs apart", () => {
    expect(monthBars(d, "2026-12", 6)).toEqual([
      { month: "2026-10", salary: 100000, guessed: true, other: 0, income: 100000, regular: 20000, oneOff: 90000, spent: 110000, left: -10000, part: false },
      { month: "2026-11", salary: 110000, guessed: false, other: 500, income: 110500, regular: 30000, oneOff: 0, spent: 30000, left: 80500, part: false },
      { month: "2026-12", salary: 105000, guessed: false, other: 0, income: 105000, regular: 4000, oneOff: 0, spent: 4000, left: 101000, part: false },
    ]);
  });
  it("starts at the first month with anything in it, and reaches back to an older one", () => {
    expect(monthBars(data(T), "2026-12", 6)).toEqual([]);
    expect(monthBars(d, "2026-11", 2).map((b) => b.month)).toEqual(["2026-11", "2026-12"]);
    expect(monthBars(d, "2026-10", 2).map((b) => b.month)).toEqual(["2026-10"]);
  });
  it("averages finished months with everything in them", () => {
    const bars = monthBars(d, "2026-12", 6);
    expect(averageMonth(bars, "2026-12")).toEqual({ months: ["2026-10", "2026-11"], income: 105250, spent: 70000, left: 35250, guessed: ["2026-10"] });
    expect(averageMonth(bars.map((b) => ({ ...b, part: b.month === "2026-10" })), "2026-12")).toBeNull();
    const fresh = data(T, { settings: { values: [...settings.values, val("spend:from", 1, { at: new Date("2026-12-10T09:00:00").getTime() })] }, txns });
    expect(monthBars(fresh, "2026-12", 6).map((b) => b.part)).toEqual([true, true, false]);
  });
});

describe("who got a category", () => {
  it("adds up each name against the month's usual, bills in and one-offs out", () => {
    const before = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [pay(`${m}-03`, "Swiggy", 500), pay(`${m}-28`, "Cafe", 10)]);
    const now = [pay("2026-12-01", "Swiggy", 500), pay("2026-12-02", "Swiggy", 700), pay("2026-12-05", "Bus", 40, { category: "transport" }), pay("2026-12-06", "Party", 9000, { oneOff: true })];
    const d = data("2026-12-24", { txns: [...before, ...now] });
    expect(payeesFor(d, "2026-12", "food")).toMatchObject([{ payee: "Swiggy", key: "swiggy", count: 2, amount: 1200 }]);
    expect(payeesFor(d, "2026-12", "food")[0].usual).toBeCloseTo(500);
    expect(payeesFor(d, "2026-12", "food")[0].usualCount).toBeCloseTo(1);
    expect(payeesFor(data("2026-12-24", { txns: now }), "2026-12", "transport")).toMatchObject([{ payee: "Bus", amount: 40, usual: 0 }]);
  });
});
