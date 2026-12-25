// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { TODAY, endPage, savedSavings, seedMoney } from "@/test/moneyPage";
import { at, bank, big, bill, upi } from "@/test/money";
import { BUILT_IN_CATEGORIES, CASH_ID, cleanSavings, payExpense, removeBalance, saveBalance, setFdEnding, setKept, setSpendAccount, type Holding, type Snapshot } from "./savings";
import { keptBy, paymentsFor, saveEachMonth, shareTotal, tickedWithoutPayment, withFdValues } from "./savingsMath";
import { placesOf } from "./savingsAnalytics";
import { accountChoices } from "@/lib/todos/moneyGoals";

// The parts of Savings the December 2026 redesign added: the account you spend from, money kept for big expenses, FD
// values worked out for every month, and where the money is.

afterEach(endPage);
const fd = (extra: Partial<Holding> = {}, terms: Partial<Holding["fd"]> = {}): Holding => ({ id: "fd", name: "City FD", categoryId: "fd", updatedAt: 1, ...extra, fd: { deposit: 100000, start: "2026-09-10", termMonths: 12, compounding: "yearly", payout: "monthly", autoRenew: false, rates: [{ from: "2026-09-10", rate: 7, confirmed: true }], ...terms } });
const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });

describe("the account you spend from", () => {
  it("is only one at a time", () => {
    seedMoney({ savings: { holdings: [bank([]), { id: "two", name: "Two", categoryId: "bank", updatedAt: 1 }] } });
    setSpendAccount("two");
    expect(savedSavings().holdings.map((h) => h.spend)).toEqual([undefined, "bank"]);
    setSpendAccount("two");
    expect(savedSavings().holdings[1].spend).toBe("bank");
  });
  it("keeps one balance a day, which is also the month's value in savings", () => {
    seedMoney({ savings: { holdings: [bank([])] } });
    saveBalance("bank-1", 100, at(TODAY, "08:00"));
    saveBalance("bank-1", 200, at(TODAY, "10:00"));
    saveBalance("bank-1", 50, at("2026-11-02"));
    expect(savedSavings().holdings[0].balances!.map((b) => b.value)).toEqual([50, 200]);
    expect(savedSavings().snapshots.map((s) => [s.id, s.value])).toEqual([["bank-1:2026-12", 200], ["bank-1:2026-11", 50]]);
    removeBalance("bank-1", at(TODAY, "10:00"));
    removeBalance("bank-1", 5);
    expect(savedSavings().holdings[0].balances).toHaveLength(1);
    saveBalance("nobody", 5);
    saveBalance(CASH_ID, 70);
    expect(savedSavings().holdings.map((h) => h.id)).toEqual(["bank-1", CASH_ID]);
    expect(savedSavings().snapshots.some((s) => s.holdingId === CASH_ID)).toBe(false);
  });
  it("leaves cash out of the accounts a goal can count, and works an FD out", () => {
    seedMoney({ savings: { holdings: [fd(), { id: CASH_ID, name: "Cash", categoryId: "other", spend: "cash", updatedAt: 1 }] } });
    expect(accountChoices(TODAY)).toEqual([{ id: "fd", name: "City FD", value: 100000 }]);
  });
});

describe("an FD's ending", () => {
  it("is changed only while it runs", () => {
    seedMoney({ savings: { holdings: [fd(), fd({ id: "old", renewedTo: "fd" })] } });
    setFdEnding("fd", "use");
    setFdEnding("old", "use");
    expect(savedSavings().holdings.map((h) => h.useAtEnd)).toEqual([true, undefined]);
    setFdEnding("fd", "renew");
    expect(savedSavings().holdings[0]).toMatchObject({ fd: { autoRenew: true } });
    expect(savedSavings().holdings[0].useAtEnd).toBeUndefined();
  });
  it("is worked out for each month nobody typed, from the first month anything was recorded", () => {
    const list = [fd(), fd({ id: "gone", archivedMonth: "2026-10" }), bank([])];
    const out = withFdValues(list, [snap("bank-1", "2026-10", 5), snap("fd", "2026-11", 99)], "2026-12-24").map((s) => [s.id, s.value]);
    expect(out).toEqual([["bank-1:2026-10", 5], ["fd:2026-11", 99], ["fd:2026-10", 100000], ["fd:2026-12", 100000], ["gone:2026-10", 100000]]);
    const none = [snap("bank-1", "2026-12", 5)];
    expect(withFdValues([bank([])], none, "2026-12-24")).toBe(none);
  });
});

describe("a typed total", () => {
  it("is shared as each stood and always adds up", () => {
    expect(shareTotal(60000, [30000, 10000])).toEqual([45000, 15000]);
    expect(shareTotal(100, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(shareTotal(90, [0, 0])).toEqual([45, 45]);
    expect(shareTotal(10.5, [1, 0])).toEqual([10.5, 0]);
  });
});

describe("money kept for a big expense", () => {
  it("grows month by month, and starts at nothing for next year's", () => {
    const e = big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12" });
    expect(keptBy(e, "2027-02")).toBe(30000);
    expect(keptBy(e, "2028-02")).toBe(60000);
    expect(keptBy({ ...e, paidOn: "2026-12-01" }, "2027-02")).toBe(0);
    expect(saveEachMonth(e, "2027-02")).toBe(10000);
    seedMoney({ savings: { expenses: [{ ...e, yearly: true }, big("Sofa", 5, "2027-01")] } });
    setKept({ trip: 7 }, "2026-12");
    expect(savedSavings().expenses.map((x) => x.kept)).toEqual([7, undefined]);
    payExpense("trip", TODAY);
    expect(savedSavings().expenses.at(-1)).toMatchObject({ due: "2028-05", kept: 0, keptMonth: "2026-12" });
  });
});

describe("ticked bills", () => {
  const rent = bill("Rent", 100, 1);
  const net = bill("Net", 50, 2);
  const tick = (id: string, extra = {}) => ({ id: `${id}:2026-12`, state: "paid" as const, updatedAt: 9, ...extra });
  it("are known apart from ones a payment shows, and from skipped ones", () => {
    const paid = upi("2026-12-01", "Rent", 100);
    const at12 = (ticks: ReturnType<typeof tick>[]) => tickedWithoutPayment([rent, net], "2026-12", ticks, [paid]).map((x) => x.item.id);
    expect(at12([tick("rent"), tick("net")])).toEqual(["net"]);
    expect(at12([tick("net", { skip: true })])).toEqual([]);
    expect([...paymentsFor([rent, net], "2026-12", [tick("rent")], [paid])].map(([id, t]) => [id, t.id])).toEqual([["rent", paid.id]]);
  });
});

it("says where the money is, and how each bank stands against the cover", () => {
  const list: Holding[] = [bank([]), fd({ bank: "Salary bank" }), { id: "ppf", name: "PPF", categoryId: "pf-ppf", updatedAt: 1 }, { id: "x", name: "Odd", categoryId: "nope", updatedAt: 1 }, { id: "empty", name: "Empty", categoryId: "gold", updatedAt: 1 }];
  const at12 = [snap("bank-1", "2026-12", 300000), snap("fd", "2026-12", 300000), snap("ppf", "2026-12", 300000), snap("x", "2026-12", 100000)];
  expect(placesOf(list, at12, BUILT_IN_CATEGORIES, "2026-12").map((p) => [p.name, p.value, p.share, p.cover, p.spare])).toEqual([
    ["Salary bank", 600000, 0.6, "over", 100000],
    ["PF and PPF", 300000, 0.3, "government", 200000],
    ["Other", 100000, 0.1, "none", 400000],
  ]);
});

it("takes only sound new fields from a backup", () => {
  const { doc } = cleanSavings({
    holdings: [{ ...bank([["2026-12-01", 5]]), useAtEnd: "yes", everyday: -5, locked: "no", balances: [{ at: at("2026-12-01"), value: 5 }, { at: "x", value: 5 }, { at: 1, value: -1 }, null] }, { id: "b", name: "B", categoryId: "fd", spend: "credit", useAtEnd: true, everyday: 25000, locked: false, updatedAt: 1 }],
    expenses: [big("A", 5, "2027-01", { kept: 3, keptMonth: "2026-12" }), big("B", 5, "2027-01", { kept: 3, keptMonth: "soon" })],
    recurring: [bill("Rent", 100, 1)],
    ticks: [{ id: "rent:2026-12", state: "paid", skip: true, updatedAt: 1 }],
  });
  expect(doc.holdings[0]).toMatchObject({ spend: "bank", balances: [{ at: at("2026-12-01"), value: 5 }] });
  expect(doc.holdings[0].useAtEnd).toBeUndefined();
  expect(doc.holdings[0]).not.toHaveProperty("everyday");
  expect(doc.holdings[0]).not.toHaveProperty("locked");
  expect(doc.holdings[1]).toMatchObject({ useAtEnd: true, everyday: 25000, locked: false });
  expect(doc.holdings[1].spend).toBeUndefined();
  expect(doc.expenses.map((e) => e.kept)).toEqual([3, undefined]);
  expect(doc.ticks[0].skip).toBe(true);
});
