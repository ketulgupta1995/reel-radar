import { describe, expect, it } from "vitest";
import { at, bank, big, bill, data, pay, upi, val } from "@/test/money";
import type { Txn } from "./money";
import {
  FRESH_KEY, partMonth,
  balanceOf, bankMove, billGuess, billIdeas, billsToCome, cashMove, forecast, freeToSpend, joinTyped, keptRows, monthFlow, monthGaps, payeesIn, period, priceChanges, salaryMonth,
  gaps, notRecordedIn, shareKept, sources, statementGaps, sweepOf, typedTwins, unrecorded, usualBy, whyChanged, withBalance,
} from "./moneyNow";

const meera = { id: "meera", name: "Meera", aliases: [], updatedAt: 1 };
const salary = [val("income", 120000), val("salaryDay", 1)];
const came = (month: string, extra = {}) => val(`salary:${month}`, 120000, { at: at(`${month}-01`, "08:00"), ...extra });

describe("period", () => {
  it("runs from payday to payday, and stops at payday until the salary is confirmed", () => {
    const settings = { values: [...salary, came("2026-12")] };
    expect(period(data("2026-12-24", { settings }))).toMatchObject({ start: "2026-12-01", until: "2027-01-01", days: 8, arrived: true });
    expect(period(data("2027-01-02", { settings }))).toMatchObject({ payMonth: "2027-01", start: "2026-12-01", until: "2027-01-01", days: 0, arrived: false });
  });
  it("clamps a payday to the month's length and works across months", () => {
    const settings = { values: [val("income", 1), val("salaryDay", 31), came("2026-02")] };
    expect(period(data("2026-03-05", { settings }))).toMatchObject({ payMonth: "2026-02", start: "2026-02-28", until: "2026-03-31" });
  });
  it("never waits for a salary nobody has set", () => {
    expect(period(data("2026-12-24"))).toMatchObject({ set: false, arrived: true, until: "2027-01-01" });
  });
});

describe("balances", () => {
  it("counts only what happened after a typed balance", () => {
    const d = data("2026-12-24", {
      savings: { holdings: [bank([["2026-12-20", 80000]])] },
      txns: [upi("2026-12-19", "Older, imported later", 500), upi("2026-12-20", "Same day, no time", 70), upi("2026-12-20", "That morning", 60, { time: "08:00" }), upi("2026-12-20", "That evening", 300, { time: "18:00" }), upi("2026-12-22", "Later", 200)],
    });
    expect(balanceOf(d, "bank")).toMatchObject({ value: 79500, typed: 80000, daysOld: 4 });
    expect(balanceOf(d, "cash")).toBeNull();
  });
  it("adds a salary that came and takes off a bill ticked without a payment", () => {
    const d = data("2026-12-24", {
      settings: { values: [...salary, came("2026-12")] },
      savings: { holdings: [bank([["2026-11-30", 10000]])], recurring: [bill("Rent", 22000, 1), bill("Phone", 600, 5), bill("Gym", 900, 6)], ticks: [{ id: "rent:2026-12", state: "paid", updatedAt: at("2026-12-02") }, { id: "phone:2026-12", state: "paid", updatedAt: at("2026-12-05") }, { id: "gym:2026-12", state: "paid", skip: true, updatedAt: at("2026-12-05") }] },
      txns: [upi("2026-12-05", "Phone", 600, { category: "bills" })], // ticked and imported: once
    });
    expect(balanceOf(d, "bank")!.value).toBe(10000 + 120000 - 22000 - 600);
  });
  it("knows which payments touch the bank and which touch cash", () => {
    const t = (extra: Partial<Txn>) => pay("2026-12-01", "x", 100, extra);
    expect([t({}), t({ kind: "refund" }), t({ kind: "income" }), t({ source: "cash" }), t({ personId: "meera" }), t({ kind: "settlement", personId: "meera" }), t({ kind: "transfer" }), t({ kind: "transfer", saved: true }), t({ kind: "transfer", dir: "in" }), t({ kind: "transfer", dir: "out" }), t({ kind: "transfer", cashOut: true })].map(bankMove)).toEqual([-100, 100, 100, 0, 0, -100, 0, -100, 100, -100, -100]);
    expect([t({}), t({ source: "cash" }), t({ source: "cash", kind: "income" }), t({ source: "cash", kind: "settlement" }), t({ kind: "transfer", cashOut: true })].map(cashMove)).toEqual([0, -100, 100, -100, 100]);
  });
  it("says what left the bank without a record, and forgets it once the payment is imported", () => {
    const savings = { holdings: [bank([["2026-12-01", 138200], ["2026-12-15", 100000], ["2026-12-24", 80300]])] };
    const txns = [upi("2026-12-05", "Shop", 50000), upi("2026-12-20", "Shop", 3400)];
    const settings = { values: [...salary, came("2026-12")] };
    expect(unrecorded(data("2026-12-24", { savings, txns, settings }))).toMatchObject({ should: 84800, really: 80300, missing: 4500, from: at("2026-12-01") });
    expect(unrecorded(data("2026-12-24", { savings, settings, txns: [...txns, upi("2026-12-12", "Found", 4500)] }))!.missing).toBe(0);
    expect(unrecorded(data("2026-12-24", { savings: { holdings: [bank([["2026-12-24", 1]])] } }))).toBeNull();
  });
});

describe("freeToSpend", () => {
  const parts = {
    settings: { people: [meera], values: [...salary, came("2026-12"), val("limit:total", 5000)] },
    savings: {
      holdings: [bank([["2026-12-24", 80300]]), { ...bank([["2026-12-20", 2000]]), id: "cash-in-hand", spend: "cash" as const }],
      recurring: [bill("Electricity", 2100, 27), bill("Index fund", 10000, 28, { kind: "saving" }), bill("January only", 700, 3, { startMonth: "2027-01" })],
      expenses: [big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" }), big("Phone", 36000, "2027-08", { kept: 24000, keptMonth: "2026-12" })],
    },
    txns: [pay("2026-12-22", "Tea", 150, { source: "cash" }), upi("2026-12-10", "Basket", 4650, { personId: "meera", category: "groceries" })],
  };
  it("is what you have, minus bills, family and everything kept", () => {
    const f = freeToSpend(data("2026-12-24", parts));
    expect(f).toMatchObject({ known: true, have: 82150, billsTotal: 12100, owedTotal: 4650, kept: 44000, free: 21400, sweep: 0 });
    expect(f.bills.map((b) => b.item.name)).toEqual(["Electricity", "Index fund"]);
  });
  it("never counts the sweep-in FD, which holds what is kept for big expenses first", () => {
    const d = data("2026-12-24", { ...parts, savings: { ...parts.savings, holdings: [bank([["2026-12-24", 80300]], { everyday: 30300 })] } });
    // 50,000 is in the FD and holds all 44,000 kept.
    expect(freeToSpend(d)).toMatchObject({ have: 30300, sweep: 50000, kept: 0, free: 30300 - 12100 - 4650 });
    const small = data("2026-12-24", { ...parts, savings: { ...parts.savings, holdings: [bank([["2026-12-24", 80300]], { everyday: 60300 })] } });
    expect(freeToSpend(small)).toMatchObject({ sweep: 20000, kept: 24000 });
    expect(sweepOf(bank([], { everyday: 500 }), 300)).toBe(0);
  });
  it("runs to the end of the month, and still counts last month's unpaid bills", () => {
    const f = freeToSpend(data("2027-01-01", parts));
    expect(f.bills.every((b) => b.date < "2027-02-01")).toBe(true);
    expect(f.bills.map((b) => b.item.name)).toContain("January only");
    expect(freeToSpend(data("2026-12-24")).known).toBe(false);
  });
});

describe("between two typed balances", () => {
  const settings = { values: [...salary, came("2026-12")] };
  const held = (balances: [string, number][], extra = {}) => ({ holdings: [bank(balances)], ...extra });
  it("says what is recorded and what is not, for each stretch", () => {
    const d = data("2026-12-24", { settings, savings: held([["2026-12-06", 100000], ["2026-12-13", 92000], ["2026-12-20", 91000]]), txns: [upi("2026-12-08", "Shop", 5000), upi("2026-12-15", "Shop", 1500), upi("2026-12-16", "Refund", 200, { kind: "refund" })] });
    expect(gaps(d)).toMatchObject([{ left: 5000, came: 0, missing: 3000 }, { left: 1500, came: 200, missing: -300 }]);
    expect(notRecordedIn(d, "2026-12")).toBe(2700);
    expect(notRecordedIn(d, "2026-11")).toBe(0);
    expect(gaps(data("2026-12-24"))).toEqual([]);
  });
  it("shares a stretch over a month's end by its days", () => {
    const d = data("2026-12-24", { settings, savings: held([["2026-11-26", 50000], ["2026-12-06", 160000]]) }); // 10 days, the salary came
    const [nov, dec] = [notRecordedIn(d, "2026-11"), notRecordedIn(d, "2026-12")];
    expect(nov + dec).toBeCloseTo(10000);
    expect(nov / 10000).toBeCloseTo((5 - 9 / 24) / 10, 2);
  });
  it("takes a jump of half a salary nobody mentioned as the salary", () => {
    const d = data("2026-12-24", { settings: { values: salary }, savings: held([["2026-11-26", 50000], ["2026-12-06", 160000]]) });
    expect(gaps(d)[0]).toMatchObject({ came: 120000, missing: 10000 });
  });
  it("counts what you said you moved, less a SIP already recorded, and FDs opened or cashed in", () => {
    const moved = (value: number) => ({ values: [...settings.values, val("moved:fund:2026-12", value, { at: at("2026-12-13", "08:59") })] });
    const two: [string, number][] = [["2026-12-06", 100000], ["2026-12-13", 80000]];
    const sip = upi("2026-12-10", "Fund House", 5000, { kind: "transfer", saved: true });
    expect(gaps(data("2026-12-24", { settings: moved(20000), savings: held(two) }))[0]).toMatchObject({ left: 20000, missing: 0 });
    expect(gaps(data("2026-12-24", { settings: moved(20000), savings: held(two), txns: [sip] }))[0]).toMatchObject({ left: 20000, missing: 0 });
    expect(gaps(data("2026-12-24", { settings: moved(-3000), savings: held(two) }))[0]).toMatchObject({ came: 3000, missing: 23000 });
    const fd = (start: string, extra = {}) => ({ id: "fd", name: "FD", categoryId: "fd", updatedAt: 1, fd: { deposit: 20000, start, termMonths: 12, compounding: "quarterly" as const, payout: "cumulative" as const, autoRenew: false, rates: [{ from: start, rate: 0, confirmed: true }] }, ...extra });
    const withFd = (h: ReturnType<typeof fd>, txns: Txn[] = []) => gaps(data("2026-12-24", { settings, txns, savings: { holdings: [bank(two), h] } }))[0];
    expect(withFd(fd("2026-12-08"))).toMatchObject({ left: 20000, missing: 0 });
    expect(withFd(fd("2026-12-08"), [upi("2026-12-08", "FD booked", 20000, { kind: "transfer", saved: true })])).toMatchObject({ left: 20000, missing: 0 });
    expect(withFd(fd("2025-12-08", { archivedMonth: "2026-12" }))).toMatchObject({ came: 20000, missing: 40000 });
  });
  it("shows what typing a balance now would say", () => {
    const d = data("2027-01-03", { settings, savings: held([["2026-12-27", 40000], ["2027-01-03", 1]]) });
    const next = withBalance(d, 150000); // the one typed this morning is replaced
    expect(next.salary).toMatchObject({ key: "salary:2027-01", value: 120000 });
    expect(next.data.savings.holdings[0].balances).toHaveLength(2);
    expect(gaps(next.data)).toHaveLength(1);
    expect(withBalance(d, 30000).salary).toBeNull();
    const none = data("2026-12-24");
    expect(withBalance(none, 5)).toEqual({ data: none, salary: null });
  });
});

describe("big-expense money", () => {
  const trip = big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" });
  it("grows by an equal share with each salary that comes, and is whole by the due month", () => {
    const rows = (today: string, months: string[]) => keptRows(data(today, { settings: { values: [...salary, ...months.map((m) => came(m))] }, savings: { expenses: [trip] } }))[0];
    expect(rows("2026-12-24", ["2026-12"])).toMatchObject({ keptNow: 20000, each: 8000 });
    expect(rows("2027-01-05", ["2027-01"])).toMatchObject({ keptNow: 28000, each: 8000 });
    expect(rows("2027-01-05", [])).toMatchObject({ keptNow: 20000 }); // January's salary isn't here yet
    expect(rows("2027-05-05", ["2027-05"])).toMatchObject({ keptNow: 60000, each: 0 });
  });
  it("keeps nothing for an expense nobody has said it about", () => {
    expect(keptRows(data("2026-12-24", { savings: { expenses: [big("Sofa", 24000, "2027-04")] } }))[0]).toMatchObject({ keptNow: 0, each: 6000 });
  });
  it("shares an amount out, never more than an expense costs", () => {
    const list = [big("Near", 10000, "2027-01"), big("Far", 50000, "2027-11"), big("Done", 5000, "2026-10", { paidOn: "2026-10-02" })];
    const out = shareKept(list, 20000, "2026-12");
    expect(out.near + out.far).toBe(20000);
    expect(out.near).toBeGreaterThan(out.far / 5);
    expect(shareKept(list, 999999, "2026-12")).toEqual({ near: 10000, far: 50000 });
    expect(shareKept([], 500, "2026-12")).toEqual({});
  });
});

describe("bills", () => {
  const power = bill("Electricity", 2000, 27);
  const months = (amounts: number[]) => amounts.map((a, i) => upi(`2026-${String(11 - i).padStart(2, "0")}-27`, "Electricity", a, { category: "bills" }));
  it("guesses a varying bill from its last three payments", () => {
    const d = (amounts: number[]) => data("2026-12-24", { savings: { recurring: [power] }, txns: months(amounts) });
    expect(billGuess(d([2200, 2000, 2100]), power, "2026-12")).toEqual({ amount: 2100, guess: true });
    expect(billGuess(d([2000, 2000, 2000]), power, "2026-12")).toEqual({ amount: 2000, guess: false });
    expect(billGuess(d([2500, 2500, 2000]), power, "2026-12")).toEqual({ amount: 2500, guess: false }); // it went up and stayed
    expect(billGuess(d([]), power, "2026-12").guess).toBe(false);
  });
  it("notes a steady price that changed", () => {
    const tv = bill("Streaming", 500, 8);
    const d = data("2026-12-24", { savings: { recurring: [tv, power] }, txns: [upi("2026-12-08", "Streaming", 650), upi("2026-11-08", "Streaming", 500), upi("2026-10-08", "Streaming", 500)] });
    expect(priceChanges(d, "2026-12")).toEqual([{ item: tv, was: 500, now: 650 }]);
  });
  it("lists what is still to come, leaving out paid ones and overdue months before this stretch", () => {
    const d = data("2026-12-10", { savings: { recurring: [power, bill("Rent", 22000, 1), bill("Card", 100, 5)] }, txns: [upi("2026-12-01", "Rent", 22000)] });
    expect(billsToCome(d, "2026-12-01", "2027-01-01").map((b) => [b.item.name, b.date])).toEqual([["Card", "2026-12-05"], ["Electricity", "2026-12-27"]]);
    expect(billsToCome(d, "2026-11-25", "2026-12-25").map((b) => b.date)).toEqual(["2026-11-27", "2026-12-05"]);
  });
  it("offers a payee paid the same every month as a bill, once", () => {
    const water = ["2026-12-06", "2026-11-07", "2026-10-05"].map((d) => upi(d, "Clear Water", 300));
    const twice = ["2026-12-06", "2026-12-16", "2026-11-07", "2026-10-05"].map((d) => upi(d, "Cafe", 300));
    const varied = [["2026-12-06", 300], ["2026-11-07", 900], ["2026-10-05", 100]].map(([d, a]) => upi(d as string, "Shop", a as number));
    const d = data("2026-12-24", { txns: [...water, ...twice, ...varied] });
    expect(billIdeas(d)).toEqual([{ payee: "Clear Water", key: "clear water", amount: 300, day: 6, since: "2026-10" }]);
    expect(billIdeas({ ...d, settings: { ...d.settings, values: [val("notbill:clear water", 1)] } })).toEqual([]);
    expect(billIdeas({ ...d, savings: { ...d.savings, recurring: [bill("Clear Water", 300, 6)] } })).toEqual([]);
    expect(billIdeas({ ...d, savings: { ...d.savings, recurring: [bill("Water", 300, 6, { startMonth: "2027-01" })] } })).toEqual([]); // added, not started
  });
});

describe("monthFlow", () => {
  it("splits a month into bills, daily, one-offs and savings", () => {
    const d = data("2026-12-24", {
      settings: { values: salary },
      savings: { recurring: [bill("Rent", 22000, 1), bill("Fund", 5000, 5, { kind: "saving" }), bill("Help", 3000, 2, { category: "other" }), bill("PPF", 1000, 2, { kind: "saving" })], ticks: ["help", "ppf"].map((id) => ({ id: `${id}:2026-12`, state: "paid" as const, updatedAt: 1 })) },
      txns: [
        upi("2026-12-01", "Rent", 22000, { category: "other" }), upi("2026-12-05", "Fund", 5000), upi("2026-12-06", "Cafe", 400), upi("2026-12-07", "Cafe", 100, { kind: "refund" }), upi("2026-12-08", "Repair", 8500, { oneOff: true, category: "other" }),
        upi("2026-12-09", "Recharge", 200, { category: "bills" }), upi("2026-12-09", "Broker", 1000, { kind: "transfer", saved: true }), upi("2026-12-10", "Bonus", 500, { kind: "income" }), upi("2026-12-10", "Meera", 900, { kind: "settlement", personId: "meera" }), upi("2026-11-10", "Cafe", 1),
      ],
    });
    const f = monthFlow(d, "2026-12");
    expect(f).toMatchObject({ income: 120500, bills: 25200, daily: 300, oneOffs: 8500, saved: 7000, spent: 34000, byCategory: { food: 300 } });
    expect(f.all).toEqual({ other: 33500, food: 300, bills: 200 });
  });
});

describe("statements and usual", () => {
  const month = (m: string, extra: Partial<Txn> = {}) => [upi(`${m}-03`, "Cafe", 100, extra), upi(`${m}-28`, "Cafe", 50, extra)];
  it("knows how far each app was imported, from the statements or the last payment", () => {
    const d = data("2026-12-24", { settings: { people: [meera], values: [val("cover:paytm:me:2026-12", 5), val("cover:gpay:gone:2026-12", 5)] }, txns: [upi("2026-12-22", "Cafe", 1), upi("2026-12-10", "Shop", 1, { personId: "meera" })] });
    expect(sources(d).map((s) => [s.key, s.upTo])).toEqual([["gpay:me", "2026-12-22"], ["paytm:me", "2026-12-05"], ["gpay:meera", "2026-12-10"]]);
    expect(statementGaps(d).map((s) => [s.key, s.days])).toEqual([["paytm:me", 19], ["gpay:meera", 14]]);
  });
  it("calls a month incomplete when a statement stopped early", () => {
    const d = data("2026-12-24", { settings: { values: [val("cover:paytm:me:2026-10", 31), val("cover:paytm:me:2026-11", 5)] }, txns: [...month("2026-10"), ...month("2026-11"), ...month("2026-12")] });
    expect(monthGaps(d, "2026-11").map((s) => s.key)).toEqual(["paytm:me"]);
    expect(monthGaps(d, "2026-10")).toEqual([]);
    expect(monthGaps(d, "2026-12")).toEqual([]);
    expect(monthGaps(d, "2026-09")).toEqual([]);
    const stopped = data("2026-12-24", { txns: [...month("2026-09"), upi("2026-10-05", "Cafe", 1)] });
    expect(monthGaps(stopped, "2026-10")).toHaveLength(1);
    expect(monthGaps(stopped, "2026-11")).toHaveLength(1);
  });
  it("takes usual from the last three complete months, up to this day", () => {
    const d = data("2026-12-24", { settings: { values: [val("cover:paytm:me:2026-11", 5)] }, txns: ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].flatMap((m) => month(m)) });
    const u = usualBy(d, "2026-12", 24)!;
    expect(u).toMatchObject({ months: ["2026-10", "2026-09", "2026-08"], left: ["2026-11"], full: 150 });
    expect(u.byCategory.food).toBeCloseTo(100);
    expect(usualBy(data("2026-12-24"), "2026-12", 24)).toBeNull();
  });
  it("says who made a category change", () => {
    const past = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [upi(`${m}-03`, "Swiggy", 500), upi(`${m}-28`, "Cafe", 10)]);
    const now = [1, 2, 3].map((n) => upi(`2026-12-0${n}`, "Swiggy", 500));
    const d = data("2026-12-29", { txns: [...past, ...now, upi("2026-12-05", "Bus", 40, { category: "transport" }), upi("2026-12-06", "Doctor", 900, { category: "health" })] });
    const [flow, u] = [monthFlow(d, "2026-12"), usualBy(d, "2026-12", 29)];
    expect(whyChanged(flow, "food", u)).toBe("Swiggy: 3 payments, usually 1");
    expect(whyChanged(flow, "health", u)).toBe("Doctor: 1 payment, new");
    expect(whyChanged(flow, "transport", u)).toBe("About the same");
    expect(whyChanged(flow, "food", null)).toBe("");
    expect(payeesIn(flow, "food", u)).toEqual([{ payee: "Swiggy", key: "swiggy", count: 3, amount: 1500, usual: 500, usualCount: 1 }]);
    const less = data("2026-12-29", { txns: past });
    expect(whyChanged(monthFlow(less, "2026-12"), "food", usualBy(less, "2026-12", 29))).toBe("Fewer payments");
  });
  it("forecasts at the pace so far, and in the first week from a usual month", () => {
    const savings = { recurring: [bill("Rent", 1000, 28)] };
    expect(forecast(data("2026-12-10", { savings, txns: [upi("2026-12-02", "Cafe", 1000)] }))).toMatchObject({ bills: 1000, daily: 3100, total: 4100 });
    const early = data("2026-12-04", { txns: [...month("2026-11"), upi("2026-12-02", "Cafe", 500)] });
    expect(forecast(early).daily).toBe(550);
  });
});

describe("typed and imported", () => {
  it("pairs a typed payment with the imported one, each once", () => {
    const typed = pay("2026-12-18", "Lunch", 450, { note: "with R", category: "personal" });
    const a = upi("2026-12-18", "Green Leaf", 450);
    const b = upi("2026-12-19", "Other Leaf", 450);
    const twins = typedTwins([b, a, upi("2026-12-18", "x", 451), upi("2026-12-18", "y", 450, { personId: "meera" })], [typed, pay("2026-12-18", "Cash", 450, { source: "cash" })]);
    expect([...twins]).toEqual([[a.id, typed]]);
    expect(joinTyped(a, typed)).toMatchObject({ id: a.id, payee: "Green Leaf", note: "with R", category: "personal", typed: { id: typed.id, payee: "Lunch" } });
    expect(joinTyped(a, pay("2026-12-18", "Lunch", 450)).note).toBe("Lunch");
  });
});

describe("a salary seen on a statement", () => {
  const set = [val("income", 100000), val("salaryDay", 30)];
  const pays = (date: string, amount = 100000, extra = {}) => upi(date, "Demo Works", amount, { kind: "income", ...extra });
  it("belongs to the payday it is near, when it is about as much", () => {
    const month = (t: ReturnType<typeof upi>, values = set) => salaryMonth(data("2026-12-24", { settings: { values } }).settings, t);
    expect(month(pays("2026-11-30"))).toBe("2026-11");
    expect(month(pays("2026-12-04"))).toBe("2026-11"); // four days late
    expect(month(pays("2026-12-25"))).toBe("2026-12"); // five days early
    expect(month(pays("2026-12-15"))).toBeUndefined();
    expect(month(pays("2026-11-30", 80000))).toBeUndefined();
    expect(month(pays("2026-11-30", 80000), [...set, val("salary:2026-11", 80000)])).toBe("2026-11");
    expect(month(pays("2026-11-30", 100000, { source: "cash" }))).toBeUndefined();
    expect(month(pays("2026-11-30", 100000, { personId: "meera" }))).toBeUndefined();
    expect(month(pays("2026-12-15"), [val("income", 100000)])).toBe("2026-12"); // no payday set: any day
  });
  it("isn't counted twice, in the month or in the balance", () => {
    const d = data("2026-12-24", { settings: { values: [...set, val("salary:2026-11", 100000, { at: at("2026-11-30") })] }, savings: { holdings: [bank([["2026-11-29", 5000]])] }, txns: [pays("2026-11-30"), pays("2026-11-20", 700)] });
    expect(monthFlow(d, "2026-11").income).toBe(100700);
    expect(balanceOf(d, "bank")!.value).toBe(105000);
  });
});

describe("months imported before statement dates were kept", () => {
  const until = (m: string, day: number) => upi(`${m}-${String(day).padStart(2, "0")}`, "Cafe", 10);
  const gaps = (nov: number, others = [29, 28]) => monthGaps(data("2027-01-20", { txns: [until("2026-09", others[0]), until("2026-10", others[1]), until("2026-11", nov), until("2026-12", 30)] }), "2026-11").length;
  it("are short only when they stop weeks early and the others don't", () => {
    expect(gaps(12)).toBe(1);
    expect(gaps(20)).toBe(0);
    expect(gaps(12, [10, 28])).toBe(0); // you often stop early
  });
});

describe("counting spending from a day", () => {
  const from = val(FRESH_KEY, 1, { at: at("2026-12-20", "00:00") });
  const typed: [string, number][] = [["2026-12-06", 100000], ["2026-12-13", 60000], ["2026-12-20", 50000], ["2026-12-27", 45000]];
  const d = (upTo: number, values = [from]) => data("2026-12-28", { settings: { values }, savings: { holdings: [bank(typed.slice(0, upTo))], recurring: [bill("Rent", 20000, 5), bill("Internet", 1000, 29)] } });

  it("says nothing about what left the bank before it, and leaves the balances alone", () => {
    expect(notRecordedIn(d(4, []), "2026-12")).toBe(55000);
    expect(gaps(d(3))).toEqual([]);
    expect(unrecorded(d(3))).toBeNull();
    expect(gaps(d(4))).toMatchObject([{ missing: 5000 }]);
    expect(unrecorded(d(4))).toMatchObject({ missing: 5000 });
    expect(notRecordedIn(d(4), "2026-12")).toBe(5000);
    expect(balanceOf(d(4), "bank")).toMatchObject({ value: 45000 });
    expect(d(4).savings.holdings[0].balances).toHaveLength(4);
  });
  it("doesn't ask for bills due before it", () => {
    const names = (values: typeof d extends (n: number, v?: infer V) => unknown ? V : never) => billsToCome(d(4, values), "2026-12-01", "2027-01-01").map((b) => b.item.name);
    expect(names([])).toEqual(["Rent", "Internet"]);
    expect(names([from])).toEqual(["Internet"]);
  });
  it("never takes a month before it as usual, but the month itself is whole", () => {
    expect(["2026-11", "2026-12", "2027-01"].map((m) => partMonth(d(4), m))).toEqual([true, false, false]);
    expect(partMonth(d(4, []), "2026-11")).toBe(false);
    const jan = (values = [from]) => data("2027-01-20", { settings: { values }, txns: [pay("2026-11-22", "Cafe", 500)] });
    expect(usualBy(jan([]), "2027-01", 31)).not.toBeNull();
    expect(usualBy(jan(), "2027-01", 31)).toBeNull();
  });
});
