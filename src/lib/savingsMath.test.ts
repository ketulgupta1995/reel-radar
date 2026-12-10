import { describe, expect, it } from "vitest";
import { BUILT_IN_CATEGORIES, type BigExpense, type FdTerms, type Holding, type Recurring, type Snapshot, type Tick } from "@/lib/savings";
import type { Txn } from "@/lib/money";
import {
  addMonths,
  afterTax,
  categoryMix,
  categoryOf,
  categoryTotals,
  change,
  changeByAmount,
  chartMonths,
  growthTable,
  lakh,
  latestChange,
  monthLabel,
  overviewTiles,
  totalSeries,
  trendLabel,
  combinedFdRate,
  dueDay,
  dueIn12,
  fdEvents,
  fdMatured,
  fdRate,
  fdTerms,
  fdValue,
  freeSavings,
  fyInterest,
  fyStart,
  holdingValue,
  interestPerYear,
  monthlyPlan,
  monthTotals,
  monthsShown,
  nextYearly,
  pastExpenses,
  upcomingExpenses,
  paidCount,
  leftOverWith,
  recurringChecklist,
  sourceLabel,
  paidState,
  rateAt,
  shiftMonth,
  realGap,
  realRate,
  recurringActiveIn,
  renewalDue,
  saveEachMonth,
  saveEachMonthTotal,
  taxDue,
  taxRate,
  tdsEstimate,
  termEnd,
  confirmRenewal,
  fdReport,
  holdingHistory,
  rateBars,
  rateHistory,
  renewalPrompts,
  renewedFd,
  tdsNote,
} from "@/lib/savingsMath";

const h = (id: string, extra: Partial<Holding> = {}): Holding => ({ id, name: id, categoryId: "bank", updatedAt: 0, ...extra });
const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 0 });
const fd = (extra: Partial<FdTerms> = {}): FdTerms => ({
  deposit: 321560,
  start: "2026-06-01",
  termMonths: 12,
  compounding: "quarterly",
  payout: "cumulative",
  autoRenew: true,
  rates: [{ from: "2026-06-01", rate: 7, confirmed: true }],
  ...extra,
});
const exp = (id: string, amount: number, due: string, extra: Partial<BigExpense> = {}): BigExpense => ({ id, name: id, amount, due, yearly: false, updatedAt: 0, ...extra });
const rec = (extra: Partial<Recurring> = {}): Recurring => ({ id: "r1", name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: "2026-01", updatedAt: 0, ...extra });
const txn = (extra: Partial<Txn> = {}): Txn => ({
  id: "t1", date: "2026-12-05", amount: 2000, payee: "Rent to Landlord", category: "other", kind: "spend", personId: "me", source: "manual", updatedAt: 0, ...extra,
});
const tick = (id: string, state: Tick["state"]): Tick => ({ id, state, updatedAt: 0 });

describe("months, totals and growth", () => {
  const holdings = [h("a"), h("b", { categoryId: "fd" })];
  const snaps = [snap("a", "2026-08", 100), snap("b", "2026-08", 50), snap("a", "2026-10", 130)];

  it("lists every month from the first snapshot to today", () => {
    expect(monthsShown(holdings, snaps, "2026-12-09")).toEqual(["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(monthsShown(holdings, [], "2026-12-09")).toEqual([]);
    expect(monthsShown(holdings, [snap("a", "2027-01", 1)], "2026-12-09")).toEqual([]);
  });

  it("carries a forgotten holding's last value forward (a gap)", () => {
    expect(holdingValue(holdings[1], "2026-09", snaps)).toBe(50);
    expect(holdingValue(holdings[1], "2026-12", snaps)).toBe(50);
    expect(holdingValue(holdings[0], "2026-10", snaps)).toBe(130);
    expect(holdingValue(holdings[0], "2026-07", snaps)).toBe(0); // no earlier snapshot
    expect(monthTotals(holdings, snaps, "2026-11")).toEqual([
      { month: "2026-08", total: 150 },
      { month: "2026-09", total: 150 },
      { month: "2026-10", total: 180 },
      { month: "2026-11", total: 180 },
    ]);
  });

  it("counts an archived holding nothing after its archived month", () => {
    const archived = h("a", { archivedMonth: "2026-09" });
    expect(holdingValue(archived, "2026-09", snaps)).toBe(100);
    expect(holdingValue(archived, "2026-10", snaps)).toBe(0);
  });

  it("totals by category", () => {
    const cats = [{ id: "bank" }, { id: "fd" }, { id: "other" }];
    expect(categoryTotals(holdings, snaps, "2026-10", cats)).toEqual({ bank: 130, fd: 50, other: 0 });
  });

  it("works out the change in rupees and percent", () => {
    expect(change(null, 100)).toBeNull();
    expect(change(undefined, 100)).toBeNull();
    expect(change(200, 250)).toEqual({ amount: 50, pct: 25 });
    expect(change(200, 150)).toEqual({ amount: -50, pct: -25 });
    expect(change(0, 40)).toEqual({ amount: 40, pct: null });
  });

  describe("orphans", () => {
    it("ignores snapshots whose holding is gone", () => {
      const orphan = [snap("gone", "2026-01", 999), ...snaps];
      expect(monthsShown(holdings, orphan, "2026-12-09")[0]).toBe("2026-08");
      expect(monthTotals(holdings, orphan, "2026-08")).toEqual([{ month: "2026-08", total: 150 }]);
      expect(monthsShown(holdings, [snap("gone", "2026-01", 1)], "2026-12-09")).toEqual([]);
    });

    it("treats an unknown category as other", () => {
      const lost = h("lost", { categoryId: "deleted-cat" });
      const cats = [{ id: "bank" }, { id: "other" }];
      expect(categoryOf(lost, cats)).toBe("other");
      expect(categoryOf(h("a"), cats)).toBe("bank");
      const totals = categoryTotals([...holdings, lost], [...snaps, snap("lost", "2026-10", 7)], "2026-10", cats);
      expect(totals.other).toBe(7 + 50); // "fd" isn't in this category list either
      expect(totals.bank).toBe(130);
      // no "other" in the list: the bucket is still there
      expect(categoryTotals([lost], [snap("lost", "2026-10", 7)], "2026-10", [{ id: "bank" }])).toEqual({ bank: 0, other: 7 });
    });
  });
});

describe("dates", () => {
  it("adds months, clamping the day", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2027-12-14", 12)).toBe("2028-12-14");
  });
  it("finds the financial year start", () => {
    expect(fyStart("2027-04-01")).toBe("2027-04-01");
    expect(fyStart("2027-03-31")).toBe("2026-04-01");
    expect(fyStart("2026-12-09")).toBe("2026-04-01");
  });
});

describe("rates and tax", () => {
  it("7% at the 30% slab is 4.82% after tax", () => {
    expect(taxRate(30)).toBeCloseTo(0.312, 10);
    expect(taxRate(0)).toBe(0);
    expect(afterTax(7, taxRate(30))).toBeCloseTo(4.816, 10);
    expect(afterTax(7, taxRate(30)).toFixed(2)).toBe("4.82");
    expect(afterTax(7.1, taxRate(30), true)).toBe(7.1);
  });
  it("compares against inflation", () => {
    expect(realRate(4.816, 5)).toBeCloseTo(-0.184, 10);
    const gap = realGap(100000, 4.816, 5);
    expect(gap.pct).toBeCloseTo(-0.184, 10);
    expect(gap.rupees).toBeCloseTo(-184, 6);
  });
});

describe("FD values", () => {
  it("SBI FD: Rs 3,21,560 at 7% quarterly", () => {
    const f = fd();
    // The spec quotes 23,108 / 7,210 / 344,668 / 337,458. Its own formula gives 23,106.99 / 7,209.38 /
    // 344,666.99 / 337,457.61 (the spec's figures follow from a year's interest of 23,108), so the
    // rounded values below are one rupee under the spec's, except the after-tax 337,458.
    expect(interestPerYear(f, "2026-12-09")).toBeCloseTo(23106.99, 2);
    expect(Math.round(interestPerYear(f, "2026-12-09"))).toBe(23107);
    const end = termEnd(f, "2026-12-09", taxRate(30))!;
    expect(end.date).toBe("2027-06-01");
    expect(Math.round(end.tax)).toBe(7209);
    expect(Math.round(end.before)).toBe(344667);
    expect(Math.round(end.after)).toBe(337458);
    expect(Math.round(end.interest)).toBe(23107);
  });

  it("is worth the deposit at the start, nothing before it", () => {
    expect(fdValue(fd(), "2026-06-01")).toBe(321560);
    expect(fdValue(fd(), "2026-05-31")).toBe(0);
    expect(fdRate(fd(), "2026-05-01")).toBe(7);
  });

  it("compounds on each schedule", () => {
    const year = (compounding: FdTerms["compounding"]) => Math.round(fdValue(fd({ deposit: 100000, compounding }), "2027-06-01"));
    expect(year("yearly")).toBe(107000);
    expect(year("half-yearly")).toBe(107122);
    expect(year("quarterly")).toBe(107186);
    expect(year("monthly")).toBe(107229);
  });

  it("pays interest out of a payout FD, so the value stays flat", () => {
    const f = fd({ deposit: 200000, payout: "monthly" });
    expect(fdValue(f, "2027-01-01")).toBe(200000);
    expect(interestPerYear(f, "2026-12-09")).toBe(14000);
    const end = termEnd(f, "2026-12-09", taxRate(30))!;
    expect(end.before).toBe(200000);
    expect(end.after).toBe(200000);
    expect(end.tax).toBe(0);
  });

  it("auto-renews across two terms with a rate change", () => {
    const f = fd({
      deposit: 100000,
      termMonths: 6,
      compounding: "yearly",
      rates: [
        { from: "2026-06-01", rate: 8, confirmed: true },
        { from: "2026-12-01", rate: 6, confirmed: true },
      ],
    });
    const terms = fdTerms(f, "2027-07-01");
    expect(terms.map((t) => [t.start, t.end, t.rate])).toEqual([
      ["2026-06-01", "2026-12-01", 8],
      ["2026-12-01", "2027-06-01", 6],
      ["2027-06-01", "2027-12-01", 6],
    ]);
    // 183 days at 8% yearly, then that grows at 6%
    const first = 100000 * Math.pow(1.08, 183 / 365);
    expect(terms[1].principal).toBeCloseTo(first, 6);
    expect(terms[2].principal).toBeCloseTo(first * Math.pow(1.06, 182 / 365), 6);
    expect(fdValue(f, "2027-06-01")).toBeCloseTo(terms[2].principal, 6);
    expect(fdRate(f, "2027-01-01")).toBe(6);
    expect(fdMatured(f, "2030-01-01")).toBe(false);
  });

  it("payout FDs renew at the same principal", () => {
    const f = fd({ deposit: 100000, termMonths: 6, payout: "quarterly" });
    expect(fdTerms(f, "2027-07-01").map((t) => t.principal)).toEqual([100000, 100000, 100000]);
  });

  it("with auto-renew off the FD matures and stays flat", () => {
    const f = fd({ autoRenew: false });
    expect(fdMatured(f, "2027-05-31")).toBe(false);
    expect(fdMatured(f, "2027-06-01")).toBe(true);
    expect(fdTerms(f, "2030-01-01")).toHaveLength(1);
    const atEnd = fdValue(f, "2027-06-01");
    expect(Math.round(atEnd)).toBe(344667);
    expect(fdValue(f, "2029-01-01")).toBe(atEnd);
  });

  it("an endless FD keeps compounding", () => {
    const f = fd({ termMonths: undefined, deposit: 100000, compounding: "yearly" });
    expect(termEnd(f, "2026-12-09", 0.3)).toBeNull();
    expect(fdMatured(f, "2099-01-01")).toBe(false);
    expect(fdTerms(f, "2040-01-01")).toHaveLength(1);
    expect(Math.round(fdValue(f, "2027-06-01"))).toBe(107000);
    expect(Math.round(fdValue(f, "2028-06-01"))).toBe(Math.round(100000 * Math.pow(1.07, 2 + 1 / 365)));
    expect(fdMatured(fd({ termMonths: 0, autoRenew: false }), "2099-01-01")).toBe(false);
  });

  it("picks the rate by term start, falling back to the opening one", () => {
    const f = fd({ rates: [{ from: "2026-08-01", rate: 7, confirmed: true }, { from: "2027-01-01", rate: 6, confirmed: false }] });
    expect(rateAt(f, "2026-06-01")).toBe(7);
    expect(rateAt(f, "2027-02-01")).toBe(6);
    expect(rateAt(fd({ rates: [] }), "2026-06-01")).toBe(0);
  });

  it("asks to confirm a renewed term's rate", () => {
    const f = fd({ rates: [{ from: "2026-06-01", rate: 7, confirmed: true }] });
    expect(renewalDue(f, "2026-06")).toBeNull(); // the opening term
    expect(renewalDue(f, "2026-09")).toBeNull(); // nothing started
    expect(renewalDue(f, "2027-06")).toEqual({ date: "2027-06-01", rate: 7 });
    const confirmed = fd({ rates: [...f.rates, { from: "2027-06-01", rate: 6.5, confirmed: true }] });
    expect(renewalDue(confirmed, "2027-06")).toBeNull();
    expect(renewalDue(fd({ autoRenew: false }), "2027-06")).toBeNull();
    // confirmed a few days before the renewal still counts
    const early = fd({ rates: [...f.rates, { from: "2027-05-25", rate: 6.5, confirmed: true }] });
    expect(renewalDue(early, "2027-06")).toBeNull();
    // an unconfirmed entry that sets the rate leaves the question open
    const unconfirmed = fd({ rates: [...f.rates, { from: "2027-06-01", rate: 6.5, confirmed: false }] });
    expect(renewalDue(unconfirmed, "2027-06")).toEqual({ date: "2027-06-01", rate: 6.5 });
    // a confirmed entry for a later term doesn't suppress an earlier term's question
    const laterTerm = fd({ rates: [...f.rates, { from: "2028-06-01", rate: 6, confirmed: true }] });
    expect(renewalDue(laterTerm, "2027-06")).toEqual({ date: "2027-06-01", rate: 7 });
    expect(renewalDue(laterTerm, "2028-06")).toBeNull();
    // confirming term 2 doesn't confirm term 3
    const second = fd({ rates: [...f.rates, { from: "2027-06-01", rate: 6.5, confirmed: true }] });
    expect(renewalDue(second, "2028-06")).toEqual({ date: "2028-06-01", rate: 6.5 });
    expect(rateHistory(second, "2028-06-15").map((r) => r.pending)).toEqual([false, false, true]);
    // array order doesn't matter
    const shuffled = fd({ rates: [{ from: "2027-06-01", rate: 6.5, confirmed: true }, ...f.rates] });
    expect(renewalDue(shuffled, "2027-06")).toBeNull();
  });
});

describe("tax on this year's interest", () => {
  it("starts counting on 1 April (the FY boundary)", () => {
    const f = fd({ start: "2025-01-01", deposit: 100000, compounding: "yearly", termMonths: undefined });
    const holding = [h("f", { fd: f })];
    const day1 = fyInterest(holding, [], "2027-04-01");
    const lastDay = fyInterest(holding, [], "2027-03-31");
    expect(day1.fd).toBe(0);
    // 31 Mar is the last day of the FY that began 1 April 2026: a whole year of interest
    const value = (d: string) => fdValue(f, d);
    expect(lastDay.fd).toBeCloseTo(value("2027-03-31") - value("2026-04-01"), 6);
    expect(lastDay.fd).toBeGreaterThan(7000);
    // on 2 April the new FY has one day
    expect(fyInterest(holding, [], "2027-04-02").fd).toBeCloseTo(value("2027-04-02") - value("2027-04-01"), 6);
  });

  it("counts only from the FD's start inside the year", () => {
    const f = fd({ start: "2026-10-01", deposit: 100000, compounding: "yearly" });
    const r = fyInterest([h("f", { fd: f })], [], "2026-12-09");
    expect(r.fd).toBeCloseTo(100000 * (Math.pow(1.07, 69 / 365) - 1), 6);
    expect(r.byBank[0].projected).toBeGreaterThan(r.byBank[0].toDate);
  });

  it("adds payout interest and renewals across terms", () => {
    const f = fd({ start: "2026-04-01", deposit: 100000, termMonths: 6, payout: "monthly" });
    const r = fyInterest([h("f", { fd: f })], [], "2026-12-01");
    expect(r.fd).toBeCloseTo((100000 * 0.07 * 244) / 365, 6);
    const c = fd({ start: "2026-04-01", deposit: 100000, termMonths: 6, compounding: "yearly" });
    const rc = fyInterest([h("c", { fd: c })], [], "2026-12-01");
    expect(rc.fd).toBeCloseTo(fdValue(c, "2026-12-01") - 100000, 6);
  });

  it("includes savings-account interest from monthly values, but not tax-free or rate-less holdings", () => {
    const bank = h("sav", { rate: 3 });
    const snaps = [snap("sav", "2026-04", 120000), snap("sav", "2026-06", 240000)];
    const r = fyInterest([bank, h("ppf", { rate: 7.1, taxFree: true }), h("plain")], snaps, "2026-07-10");
    // Apr, May at 1,20,000; Jun, Jul at 2,40,000: 3% / 12 each month
    expect(r.other).toBeCloseTo((120000 * 2 + 240000 * 2) * 0.03 / 12, 6);
    expect(r.fd).toBe(0);
    expect(r.total).toBe(r.other);
  });

  it("ignores a tax-free FD and stops an archived FD's interest at its last month", () => {
    const f = fd({ start: "2026-04-01", deposit: 100000, compounding: "yearly", termMonths: undefined });
    expect(fyInterest([h("f", { fd: f, taxFree: true })], [], "2026-12-01").total).toBe(0);
    const arch = fyInterest([h("f", { fd: f, archivedMonth: "2026-06" })], [], "2026-12-01");
    expect(arch.fd).toBeCloseTo(fdValue(f, "2026-06-30") - 100000, 6);
    const later = fyInterest([h("f", { fd: f, archivedMonth: "2027-06" })], [], "2026-12-01");
    expect(later.fd).toBeCloseTo(fdValue(f, "2026-12-01") - 100000, 6);
  });

  describe("TDS and tax due", () => {
    const big = fd({ start: "2026-04-01", deposit: 1000000, termMonths: undefined });
    const small = fd({ start: "2026-04-01", deposit: 300000, termMonths: undefined });

    it("deducts 10% when a bank's projected interest is over Rs 50,000", () => {
      const fy = fyInterest([h("f", { fd: big, bank: "Bank A" })], [], "2026-12-01");
      const tds = tdsEstimate(fy);
      expect(fy.byBank[0].projected).toBeGreaterThan(50000);
      expect(tds.banks[0].tds).toBeCloseTo(fy.fd * 0.1, 6);
      expect(tds.total).toBeCloseTo(fy.fd * 0.1, 6);
      expect(taxDue(fy, 0.312)).toBeCloseTo(fy.total * 0.312 - fy.fd * 0.1, 6);
    });

    it("has no TDS under the line, and sums two FDs at one bank", () => {
      const under = fyInterest([h("f", { fd: small, bank: "Bank B" })], [], "2026-12-01");
      expect(under.byBank[0].projected).toBeLessThan(50000);
      expect(tdsEstimate(under).total).toBe(0);
      expect(taxDue(under, 0.312)).toBeCloseTo(under.total * 0.312, 6);
      const together = fyInterest([h("f1", { fd: small, bank: "Bank B" }), h("f2", { fd: small, bank: " bank b" }), h("f3", { fd: small })], [], "2026-12-01");
      expect(together.byBank).toHaveLength(2); // f3 falls back to its name
      expect(together.byBank[0].projected).toBeGreaterThan(40000);
      expect(together.byBank[0].projected).toBeLessThan(50000);
      const three = fyInterest([h("f1", { fd: small, bank: "B" }), h("f2", { fd: small, bank: "B" }), h("f3", { fd: small, bank: "B" })], [], "2026-12-01");
      expect(tdsEstimate(three).banks[0].tds).toBeGreaterThan(0);
    });

    it("never goes below zero", () => {
      const fy = fyInterest([h("f", { fd: big, bank: "A" })], [], "2026-12-01");
      expect(taxDue(fy, 0)).toBe(0);
    });
  });

  it("averages FD rates by value, before and after tax", () => {
    const a = h("a", { fd: fd({ deposit: 300000, rates: [{ from: "2026-06-01", rate: 7, confirmed: true }] }) });
    const b = h("b", { fd: fd({ deposit: 100000, payout: "monthly", rates: [{ from: "2026-06-01", rate: 8, confirmed: true }] }), taxFree: true });
    const gone = h("c", { fd: fd(), archivedMonth: "2026-01" });
    const matured = h("d", { fd: fd({ autoRenew: false, start: "2025-01-01" }) });
    const r = combinedFdRate([a, b, gone, matured, h("plain")], "2026-12-09", 0.3)!;
    const va = fdValue(a.fd!, "2026-12-09");
    expect(r.before).toBeCloseTo((va * 7 + 100000 * 8) / (va + 100000), 8);
    expect(r.after).toBeCloseTo((va * 4.9 + 100000 * 8) / (va + 100000), 8);
    expect(combinedFdRate([h("plain")], "2026-12-09", 0.3)).toBeNull();
  });
});

describe("big expenses", () => {
  const list = [exp("a", 12000, "2027-02"), exp("b", 30000, "2028-02"), exp("c", 5000, "2026-12"), exp("d", 999, "2026-12", { paidOn: "2026-11-01" })];

  it("works out save-each-month per expense and in total (paid ones left out)", () => {
    expect(saveEachMonth(list[0], "2026-12")).toBe(6000); // 2 months away
    expect(saveEachMonth(list[1], "2026-12")).toBe(30000 / 14);
    expect(saveEachMonth(list[2], "2026-12")).toBe(5000); // due this month: at least 1
    expect(saveEachMonth(exp("x", 100, "2026-01"), "2026-12")).toBe(100); // overdue
    expect(saveEachMonthTotal(list, "2026-12")).toBeCloseTo(6000 + 30000 / 14 + 5000, 8); // includes the far one
  });

  it("sums what is due in the next 12 months, the current month being month 1", () => {
    expect(dueIn12(list, "2026-12")).toBe(17000);
    expect(dueIn12([exp("e", 100, "2027-11"), exp("f", 200, "2027-12")], "2026-12")).toBe(100);
    expect(dueIn12([exp("late", 50, "2026-01")], "2026-12")).toBe(50);
  });

  it("lists unpaid expenses soonest first with months left, per month and a beyond-12 flag", () => {
    const rows = upcomingExpenses([...list, exp("paid", 1, "2026-12", { paidOn: "2026-12-01" }), exp("late", 900, "2026-10")], "2026-12");
    expect(rows.map((r) => r.id)).not.toContain("paid");
    expect(rows.map((r) => r.due)).toEqual([...rows.map((r) => r.due)].sort());
    const late = rows.find((r) => r.id === "late")!;
    expect(late).toMatchObject({ monthsLeft: -2, perMonth: 900, beyond: false });
    const far = rows.find((r) => r.id === list[1].id)!;
    expect(far).toMatchObject({ monthsLeft: 14, beyond: true });
    expect(rows.find((r) => r.id === list[0].id)).toMatchObject({ monthsLeft: 2, perMonth: 6000, beyond: false });
    // same due month: by name
    expect(upcomingExpenses([exp("b", 1, "2027-01"), { ...exp("a", 1, "2027-01"), name: "a" }], "2026-12").map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("lists paid expenses newest first", () => {
    const paid = [exp("x", 1, "2026-01", { paidOn: "2026-02-01" }), exp("y", 1, "2026-01", { paidOn: "2026-03-01" }), exp("z", 1, "2026-01", { paidOn: "2026-03-01" }), exp("open", 1, "2026-05")];
    expect(pastExpenses(paid).map((e) => e.id)).toEqual(["y", "z", "x"]);
  });

  it("subtracts due and tax from the total", () => {
    expect(freeSavings(1569460, 300000, 7210)).toBe(1262250);
  });

  it("rolls a yearly expense on 12 months", () => {
    expect(nextYearly(exp("ins", 8000, "2026-12", { yearly: true, note: "car" }))).toEqual({ name: "ins", amount: 8000, due: "2027-12", yearly: true, note: "car" });
    expect(nextYearly(exp("ins", 8000, "2026-12", { yearly: true }))).toEqual({ name: "ins", amount: 8000, due: "2027-12", yearly: true });
    expect(nextYearly(exp("trip", 1, "2026-12"))).toBeNull();
  });

  describe("FD events", () => {
    const off = h("off", { fd: fd({ autoRenew: false, deposit: 200000, compounding: "yearly" }) });
    const on = h("on", { fd: fd({ deposit: 100000 }) });

    it("lists maturities and next renewals within 12 months, by date", () => {
      const ev = fdEvents([on, off], "2026-12");
      expect(ev.map((e) => [e.kind, e.holdingId, e.date])).toEqual([
        ["matures", "off", "2027-06-01"],
        ["renews", "on", "2027-06-01"],
      ]);
      expect(ev[0].amount).toBeCloseTo(214000, 6);
      expect(ev[1].amount).toBeCloseTo(fdValue(on.fd!, "2027-06-01"), 6);
    });

    it("leaves out an FD archived this month, and events already past when today is given", () => {
      expect(fdEvents([{ ...off, archivedMonth: "2027-06" }], "2027-06")).toEqual([]);
      expect(fdEvents([off], "2027-06", "2027-06-02")).toEqual([]); // matured on the 1st
      expect(fdEvents([off], "2027-06", "2027-06-01").map((e) => e.kind)).toEqual(["matures"]);
      expect(fdEvents([off, on], "2027-06", "2027-06-09")).toEqual([]);
    });

    it("finds the next renewal when a short-term FD renewed earlier this month", () => {
      const short = h("s", { fd: fd({ start: "2026-09-02", termMonths: 3, deposit: 100000 }) });
      const ev = fdEvents([short], "2026-12", "2026-12-09");
      expect(ev.map((e) => [e.kind, e.date])).toEqual([["renews", "2027-03-02"]]);
      expect(fdEvents([short], "2026-12").map((e) => e.date)).toEqual(["2026-12-02"]) // one renewal per FD: the first in the window;
    });

    it("leaves out far, archived, endless and already-matured ones", () => {
      expect(fdEvents([off], "2025-01")).toEqual([]);
      expect(fdEvents([off], "2028-01")).toEqual([]);
      expect(fdEvents([{ ...off, archivedMonth: "2026-10" }], "2026-12")).toEqual([]);
      expect(fdEvents([h("e", { fd: fd({ termMonths: undefined }) }), h("plain")], "2026-12")).toEqual([]);
      // a renewal after the window
      expect(fdEvents([h("l", { fd: fd({ start: "2026-06-01", termMonths: 24 }) })], "2026-12")).toEqual([]);
    });
  });
});

describe("recurring items", () => {
  it("is active from its start month to its end month", () => {
    const r = rec({ startMonth: "2026-03", endMonth: "2026-08" });
    expect(recurringActiveIn(r, "2026-02")).toBe(false);
    expect(recurringActiveIn(r, "2026-03")).toBe(true);
    expect(recurringActiveIn(r, "2026-08")).toBe(true);
    expect(recurringActiveIn(r, "2026-09")).toBe(false);
    expect(recurringActiveIn(rec(), "2099-01")).toBe(true);
  });

  it("clamps the due day to the month", () => {
    expect(dueDay(rec({ day: 31 }), "2027-02")).toBe(28);
    expect(dueDay(rec({ day: 31 }), "2028-02")).toBe(29);
    expect(dueDay(rec({ day: 5 }), "2027-02")).toBe(5);
  });

  describe("paid state", () => {
    it("matches a payment of 0.5x to 1.5x the estimate by payee text", () => {
      const s = paidState(rec(), "2026-12", [], [txn({ amount: 2340 })]);
      expect(s).toMatchObject({ paid: true, by: "match", actual: 2340 });
      expect(s.txn?.id).toBe("t1");
      expect(paidState(rec(), "2026-12", [], [txn({ amount: 1000 })]).paid).toBe(true);
      expect(paidState(rec(), "2026-12", [], [txn({ amount: 3000 })]).paid).toBe(true);
      expect(paidState(rec(), "2026-12", [], [txn({ amount: 999 })])).toEqual({ paid: false, by: null });
      expect(paidState(rec(), "2026-12", [], [txn({ amount: 3001 })]).paid).toBe(false);
    });

    it("needs the month, a spend / settlement / transfer kind and the text", () => {
      expect(paidState(rec(), "2026-12", [], [txn({ date: "2026-11-30" })]).paid).toBe(false);
      expect(paidState(rec(), "2026-12", [], [txn({ kind: "income" })]).paid).toBe(false);
      expect(paidState(rec(), "2026-12", [], [txn({ kind: "refund" })]).paid).toBe(false);
      expect(paidState(rec(), "2026-12", [], [txn({ kind: "settlement" })]).paid).toBe(true);
      expect(paidState(rec(), "2026-12", [], [txn({ kind: "transfer" })]).paid).toBe(true);
      expect(paidState(rec(), "2026-12", [], [txn({ payee: "Grocer" })]).paid).toBe(false);
      expect(paidState(rec({ match: "landlord" }), "2026-12", [], [txn({ payee: "THE LANDLORD!" })]).paid).toBe(true);
      expect(paidState(rec(), "2026-12", [], [txn({ payee: "Parent Store" })]).paid).toBe(false); // whole words only
      expect(paidState(rec(), "2026-12", [], [txn({ payee: "UPI-Rent-Jan" })]).paid).toBe(true);
      expect(paidState(rec({ name: "!!!" }), "2026-12", [], [txn()])).toEqual({ paid: false, by: null });
    });

    it("takes the payment closest to the estimate", () => {
      const s = paidState(rec(), "2026-12", [], [txn({ id: "far", amount: 2900 }), txn({ id: "near", amount: 2100 }), txn({ id: "far2", amount: 2800 })]);
      expect(s.txn?.id).toBe("near");
    });

    it("lets a tick override a match, either way", () => {
      const matching = [txn()];
      expect(paidState(rec(), "2026-12", [tick("r1:2026-12", "unpaid")], matching)).toEqual({ paid: false, by: "tick" });
      expect(paidState(rec(), "2026-12", [tick("r1:2026-12", "paid")], [])).toEqual({ paid: true, by: "tick" });
      expect(paidState(rec(), "2026-12", [tick("r1:2026-11", "paid")], [])).toEqual({ paid: false, by: null });
    });

    it("counts N of M for active items and ignores ticks whose item is gone", () => {
      const items = [rec(), rec({ id: "r2", name: "Gym", startMonth: "2027-01" }), rec({ id: "r3", name: "Net" })];
      const ticks = [tick("r3:2026-12", "paid"), tick("gone:2026-12", "paid"), tick("gone2:2026-12", "paid")];
      expect(paidCount(items, "2026-12", ticks, [txn()])).toEqual({ paid: 2, total: 2 });
      expect(paidCount([], "2026-12", ticks, [])).toEqual({ paid: 0, total: 0 });
    });
  });
});

describe("monthly plan", () => {
  const month = "2026-12";
  const recurring = [
    rec({ amount: 20000 }),
    rec({ id: "r2", name: "Power", amount: 3000 }),
    rec({ id: "sip", name: "SIP", kind: "saving", amount: 10000 }),
    rec({ id: "old", name: "Old EMI", amount: 5000, endMonth: "2026-11" }),
  ];
  const expenses = [exp("a", 12000, "2027-02")];

  it("splits income into expenses, SIPs, big-expense saving and what is left", () => {
    expect(monthlyPlan({ income: 50000, recurring, expenses, month })).toEqual({
      hasIncome: true, income: 50000, recurringExpenses: 23000, canSave: 27000, sips: 10000, forBigExpenses: 6000, leftOver: 11000, shortBy: 0,
    });
  });

  it("goes negative when it is short", () => {
    const p = monthlyPlan({ income: 30000, recurring, expenses, month });
    expect(p.leftOver).toBe(-9000);
    expect(p.shortBy).toBe(9000);
  });

  it("flags a missing income", () => {
    const p = monthlyPlan({ recurring: [], expenses: [], month });
    expect(p).toMatchObject({ hasIncome: false, income: 0, canSave: 0, leftOver: 0, shortBy: 0 });
  });
});

describe("recurring checklist and plan preview", () => {
  const items = [
    rec({ id: "b", name: "Power", amount: 3000, day: 20 }),
    rec({ id: "a", name: "Rent", amount: 20000, day: 5 }),
    rec({ id: "s", name: "SIP", kind: "saving", amount: 10000, day: 31 }),
    rec({ id: "o", name: "Old EMI", amount: 5000, endMonth: "2026-11" }),
  ];

  it("groups the active items by kind, ordered by due day, with totals and paid count", () => {
    const t = [txn({ amount: 2340, payee: "Power" })];
    const c = recurringChecklist(items, "2026-02", [{ id: "s:2026-02", state: "paid", updatedAt: 1 }], t.map((x) => ({ ...x, date: "2026-02-10" })));
    expect(c.expense.rows.map((r) => [r.item.name, r.day, r.state.paid])).toEqual([["Old EMI", 5, false], ["Rent", 5, false], ["Power", 20, true]]);
    expect(c.expense.total).toBe(28000); // Old EMI (to Nov) started in Jan, so it is still active in Feb
    expect(c.saving.rows.map((r) => [r.item.name, r.day])).toEqual([["SIP", 28]]); // 31 clamps to Feb's length
    expect(c).toMatchObject({ paid: 2, total: 4 });
  });

  it("drops an item past its end month", () => {
    const c = recurringChecklist(items, "2026-12", [], []);
    expect(c.expense.rows.map((r) => r.item.name)).toEqual(["Rent", "Power"]);
    expect(c).toMatchObject({ paid: 0, total: 3 });
  });

  it("counts a payment once: one payment ticks one of two identical items, two payments tick both", () => {
    const sips = [rec({ id: "s1", name: "Groww SIP", match: "groww", amount: 5000, kind: "saving" }), rec({ id: "s2", name: "Groww SIP", match: "groww", amount: 5000, kind: "saving" })];
    const pay = (id: string, amount: number) => txn({ id, payee: "Groww", amount, date: "2026-12-03" });
    expect(recurringChecklist(sips, "2026-12", [], [pay("t1", 5000)]).paid).toBe(1);
    expect(paidCount(sips, "2026-12", [], [pay("t1", 5000)])).toEqual({ paid: 1, total: 2 });
    expect(recurringChecklist(sips, "2026-12", [], [pay("t1", 5000), pay("t2", 5000)]).paid).toBe(2);
    // the closest amount goes to the closest item, whatever the order
    const mixed = [rec({ id: "a", name: "Groww", amount: 2000 }), rec({ id: "b", name: "Groww", amount: 5000 })];
    const c = recurringChecklist(mixed, "2026-12", [], [pay("t1", 4900)]);
    expect(c.expense.rows.map((r) => [r.item.id, r.state.paid, r.state.actual])).toEqual([["a", false, undefined], ["b", true, 4900]]);
  });

  it("pays as many items as it can before it looks at closeness", () => {
    const items = [rec({ id: "a", name: "Groww", amount: 1000 }), rec({ id: "b", name: "Groww", amount: 2000 })];
    const t = [txn({ id: "t1", payee: "Groww", amount: 1100, date: "2026-12-03" }), txn({ id: "t2", payee: "Groww", amount: 600, date: "2026-12-04" })];
    const c = recurringChecklist(items, "2026-12", [], t);
    expect(c.expense.rows.map((r) => [r.item.id, r.state.actual])).toEqual([["a", 600], ["b", 1100]]);
    expect(c.paid).toBe(2);
    // with room to spare, the closest pairing wins
    const c2 = recurringChecklist(items, "2026-12", [], [...t, txn({ id: "t3", payee: "Groww", amount: 2000, date: "2026-12-05" })]);
    expect(c2.expense.rows.map((r) => [r.item.id, r.state.actual])).toEqual([["a", 1100], ["b", 2000]]);
  });

  it("stays quick with many in-band payments for one item, and picks the closest", () => {
    const item = [rec({ id: "a", name: "Swiggy", amount: 500 })];
    const t = Array.from({ length: 40 }, (_, k) => txn({ id: `t${String(k).padStart(2, "0")}`, payee: "Swiggy", amount: 300 + k * 10, date: "2026-12-03" }));
    const start = Date.now();
    const c = recurringChecklist(item, "2026-12", [], t);
    expect(Date.now() - start).toBeLessThan(500);
    expect(c.expense.rows[0].state.actual).toBe(500);
    // two items over the same crowd fall back to closest-first too
    const two = [...item, rec({ id: "b", name: "Swiggy", amount: 300 })];
    expect(recurringChecklist(two, "2026-12", [], t).expense.rows.map((r) => r.state.actual)).toEqual([500, 300]);
  });

  it("lets a hand-ticked item claim its payment first, and ignores an unpaid tick's", () => {
    const sips = [rec({ id: "s1", name: "Groww", amount: 5000 }), rec({ id: "s2", name: "Groww", amount: 5000 })];
    const one = [txn({ id: "t1", payee: "Groww", amount: 5000, date: "2026-12-03" })];
    const ticked = [{ id: "s1:2026-12", state: "paid" as const, updatedAt: 1 }];
    const c = recurringChecklist(sips, "2026-12", ticked, one);
    expect(c.expense.rows.map((r) => [r.item.id, r.state.by])).toEqual([["s1", "tick"], ["s2", null]]);
    const unpaid = [{ id: "s1:2026-12", state: "unpaid" as const, updatedAt: 1 }];
    expect(recurringChecklist(sips, "2026-12", unpaid, one).expense.rows.map((r) => [r.item.id, r.state.by])).toEqual([["s1", "tick"], ["s2", "match"]]);
    // an item missing from `all` still gets its own state
    expect(paidState(rec({ id: "x", name: "Groww", amount: 5000 }), "2026-12", [], one, []).paid).toBe(true);
  });

  it("labels where a match came from", () => {
    expect([sourceLabel("gpay"), sourceLabel("paytm"), sourceLabel("manual"), sourceLabel("cash")]).toEqual(["GPay", "Paytm", "your entries", "your entries"]);
  });

  it("previews left over with a new item, or with an edited one replacing its old self", () => {
    const input = { income: 50000, recurring: items, expenses: [exp("a", 12000, "2027-02")], month: "2026-12" };
    expect(monthlyPlan(input).leftOver).toBe(50000 - 23000 - 10000 - 6000);
    expect(leftOverWith(input, rec({ id: "draft", amount: 4000 }))).toBe(11000 - 4000);
    expect(leftOverWith(input, rec({ id: "a", amount: 15000 }))).toBe(11000 + 5000);
  });
});

describe("overview and growth", () => {
  const h = (id: string, categoryId: string, extra: Partial<Holding> = {}): Holding => ({ id, name: id.toUpperCase(), categoryId, updatedAt: 1, ...extra });
  const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
  const holdings = [h("a", "bank"), h("b", "shares"), h("old", "other", { archivedMonth: "2026-11" })];
  const snapshots = [
    snap("a", "2026-09", 100000),
    snap("b", "2026-09", 200000),
    snap("old", "2026-09", 50000),
    snap("a", "2026-10", 110000),
    snap("b", "2026-10", 190000),
    snap("a", "2026-11", 120000),
    snap("b", "2026-11", 210000),
    snap("a", "2026-12", 130000),
    snap("b", "2026-12", 200000),
  ];
  const today = "2026-12-09";

  it("formats lakh and month labels", () => {
    expect(lakh(1569460)).toBe("15.69 L");
    expect(monthLabel("2026-07")).toBe("Jul");
    expect(monthLabel("2026-07", true)).toBe("Jul 2026");
  });

  it("charts the last 6 months, or 12 once there are 12", () => {
    expect(chartMonths(5)).toBe(6);
    expect(chartMonths(11)).toBe(6);
    expect(chartMonths(12)).toBe(12);
    const totals = Array.from({ length: 14 }, (_, i) => ({ month: shiftMonth("2025-11", i), total: i }));
    expect(totalSeries(totals)).toHaveLength(12);
    expect(totalSeries(totals.slice(0, 3))).toHaveLength(3);
    expect(totalSeries([])).toEqual([]);
    expect(totalSeries(totals, Infinity)).toHaveLength(totals.length);
    expect(totalSeries(totals, 3).map((p) => p.month)).toEqual(totals.slice(-3).map((t) => t.month));
  });

  it("marks a month that went down and reads the trend out", () => {
    const totals = monthTotals(holdings, snapshots, today);
    expect(totals.map((t) => t.total)).toEqual([350000, 350000, 380000, 330000]);
    const series = totalSeries(totals);
    expect(series.map((p) => p.down)).toEqual([false, false, false, true]);
    expect(trendLabel(series)).toBe("Total savings from Sep to Dec 2026: 3.50 lakh falling to 3.30 lakh, with a dip in Dec");
    expect(latestChange(totals)?.amount).toBe(-50000);
    expect(latestChange(totals.slice(0, 1))).toBeNull();
  });

  it("reads out short, rising, flat, multi-dip and multi-year series", () => {
    const p = (month: string, total: number, down = false) => ({ month, total, down });
    expect(trendLabel([])).toBe("No savings recorded");
    expect(trendLabel([p("2026-12", 1569460)])).toBe("Total savings in Dec 2026: 15.69 lakh");
    expect(trendLabel([p("2026-11", 100000), p("2026-12", 200000)])).toBe("Total savings from Nov to Dec 2026: 1.00 lakh rising to 2.00 lakh");
    expect(trendLabel([p("2026-11", 100000), p("2026-12", 100000)])).toContain("back at");
    expect(trendLabel([p("2026-10", 5), p("2026-11", 4, true), p("2026-12", 3, true)])).toContain("with dips in Nov and Dec");
    expect(trendLabel([p("2026-11", 5, true), p("2026-12", 9)])).toContain("with a dip in Nov");
    expect(trendLabel([p("2026-12", 100000), p("2027-01", 200000)])).toContain("from Dec 2026 to Jan 2027");
  });

  it("builds the growth table with changes, leaving out categories that are empty", () => {
    const t = growthTable(holdings, snapshots, BUILT_IN_CATEGORIES, today, 3);
    expect(t.months).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(t.groups.map((g) => g.name)).toEqual(["Bank", "Shares", "Other"]);
    const bank = t.groups[0];
    expect(bank.cells.map((c) => c.value)).toEqual([110000, 120000, 130000]);
    expect(bank.cells[1].change?.pct).toBeCloseTo(9.09, 1);
    expect(bank.holdings.map((x) => x.name)).toEqual(["A"]);
    // Archived after November: counts in November, 0 in December (a fall of 100%).
    const other = t.groups[2];
    expect(other.cells.map((c) => c.value)).toEqual([50000, 50000, 0]);
    expect(other.cells[2].change).toEqual({ amount: -50000, pct: -100 });
    expect(t.total.cells.map((c) => c.value)).toEqual([350000, 380000, 330000]);
    // The earliest month with data has nothing to compare with.
    const all = growthTable(holdings, snapshots, BUILT_IN_CATEGORIES, today);
    expect(all.months).toHaveLength(4);
    expect(all.total.cells[0].change).toBeNull();
    expect(all.total.cells[1].change?.amount).toBe(0);
    expect(all.total.cells[3].change?.amount).toBe(-50000);
  });

  it("falls back to an Other row for a holding whose category is gone, and to nothing with no snapshots", () => {
    const lost = [h("x", "deleted")];
    const t = growthTable(lost, [snap("x", "2026-12", 5000)], [], today);
    expect(t.groups.map((g) => g.name)).toEqual(["Other"]);
    expect(t.groups[0].holdings.map((x) => x.name)).toEqual(["X"]);
    expect(growthTable([], [], BUILT_IN_CATEGORIES, today).months).toEqual([]);
  });

  it("works out the mix and the change by rupees", () => {
    const t = growthTable(holdings, snapshots, BUILT_IN_CATEGORIES, today, 2);
    const mix = categoryMix(t, 1);
    expect(mix.map((s) => [s.name, Math.round(s.pct)])).toEqual([
      ["Bank", 39],
      ["Shares", 61],
    ]);
    expect(categoryMix(growthTable([], [], BUILT_IN_CATEGORIES, today), 0)).toEqual([]);
    const by = changeByAmount(t)!;
    expect(by.rows.map((r) => [r.name, r.amount])).toEqual([
      ["Bank", 10000],
      ["Shares", -10000],
      ["Other", -50000],
    ]);
    expect(by.total).toBe(by.rows.reduce((n, r) => n + r.amount, 0));
    expect(changeByAmount(growthTable(holdings, snapshots, BUILT_IN_CATEGORIES, today, 1))).toBeNull();
  });

  const base = { holdings: [], snapshots: [], expenses: [], recurring: [], today, total: 1000000, slab: 30, slabSet: false, inflation: 5 };

  it("leaves a tile empty until the data it needs exists", () => {
    expect(overviewTiles(base)).toEqual({ due: null, free: null, canSave: null, fd: null });
    expect(overviewTiles({ ...base, income: 100000 }).canSave).toBeNull();
  });

  it("fills the tiles from big expenses, tax, income and FDs", () => {
    const expenses: BigExpense[] = [{ id: "e", name: "Trip", amount: 60000, due: "2027-04", yearly: false, updatedAt: 1 }];
    const t = overviewTiles({ ...base, expenses, income: 100000, recurring: [{ id: "r", name: "Rent", amount: 25000, day: 1, kind: "expense", startMonth: "2026-01", updatedAt: 1 }] });
    expect(t.due).toBe(60000);
    expect(t.free).toEqual({ value: 940000, due: 60000, tax: 0 });
    expect(t.canSave?.value).toBe(75000);
    expect(t.canSave?.leftOver).toBeCloseTo(75000 - 60000 / 4, 5);
    const fd: FdTerms = { deposit: 321560, start: "2026-01-14", compounding: "quarterly", payout: "cumulative", autoRenew: true, termMonths: 12, rates: [{ from: "2026-01-14", rate: 7, confirmed: true }] };
    const withFd = overviewTiles({ ...base, slabSet: true, holdings: [h("fd", "fd", { fd })] });
    expect(withFd.fd?.before).toBeCloseTo(7, 5);
    expect(withFd.fd?.after).toBeCloseTo(4.82, 2);
    expect(withFd.fd?.gap).toBeCloseTo(-0.18, 2);
    expect(withFd.free).not.toBeNull();
  });
});

describe("FD page numbers, renewals and the rates card", () => {
  const sbi = h("sbi", { name: "SBI FD", categoryId: "fd", bank: "SBI", fd: fd() });

  it("works the spec fixture: Rs 3,21,560 at 7% quarterly, 30% slab", () => {
    const r = fdReport(sbi, "2026-06-01", taxRate(30), 5)!;
    expect(Math.round(r.value)).toBe(321560);
    expect(r.rate).toBe(7);
    expect(r.afterRate).toBeCloseTo(4.816, 3);
    expect(r.gap.pct).toBeCloseTo(-0.184, 3);
    expect(r.gap.rupees).toBeCloseTo(-591.7, 0);
    expect(Math.round(r.interestYear)).toBe(23107);
    expect(Math.round(r.tax)).toBe(7209);
    expect(Math.round(r.keep)).toBe(15898);
    expect(Math.round(r.end!.before)).toBe(344667);
    expect(Math.round(r.endAfter!)).toBe(337458);
    expect(r.termNo).toBe(1);
    expect(r.matured).toBeNull();
  });

  it("leaves a tax-free FD alone and has no term end when endless", () => {
    const r = fdReport(h("p", { taxFree: true, fd: fd({ termMonths: undefined }) }), "2026-06-01", taxRate(30), 5)!;
    expect(r.afterRate).toBe(7);
    expect(r.tax).toBe(0);
    expect(r.end).toBeNull();
    expect(r.endAfter).toBeNull();
    expect(fdReport(h("x"), "2026-06-01", 0.3, 5)).toBeNull();
  });

  it("changes with the slab", () => {
    expect(fdReport(sbi, "2026-06-01", taxRate(0), 5)!.afterRate).toBe(7);
    expect(fdReport(sbi, "2026-06-01", taxRate(10), 5)!.afterRate).toBeCloseTo(7 * (1 - 0.104), 6);
  });

  it("flags a matured FD with its maturity date, and counts terms", () => {
    const matured = h("m", { fd: fd({ autoRenew: false }) });
    expect(fdReport(matured, "2027-08-01", 0.312, 5)!.matured).toBe("2027-06-01");
    expect(fdReport(sbi, "2027-08-01", 0.312, 5)!.termNo).toBe(2);
    expect(fdReport(sbi, "2027-08-01", 0.312, 5)!.matured).toBeNull();
  });

  it("says whether TDS is likely from what a bank's FDs earn in a year", () => {
    const small = tdsNote([sbi], sbi, "2026-06-01");
    expect(small.bank).toBe("SBI");
    expect(Math.round(small.annual)).toBe(23107);
    expect(small.likely).toBe(false);
    const big = h("big", { bank: "sbi", fd: fd({ deposit: 1000000 }) });
    const note = tdsNote([sbi, big, h("tf", { bank: "SBI", taxFree: true, fd: fd({ deposit: 9e7 }) }), h("old", { bank: "SBI", archivedMonth: "2026-01", fd: fd({ deposit: 9e7 }) })], sbi, "2026-06-01");
    expect(note.likely).toBe(true);
    expect(note.annual).toBeGreaterThan(50000);
    expect(tdsNote([h("Plain", { fd: fd() })], h("Plain", { fd: fd() }), "2026-06-01").bank).toBe("Plain");
    // A matured FD at the bank earns nothing more.
    expect(tdsNote([h("m", { bank: "SBI", fd: fd({ autoRenew: false, deposit: 9e7 }) })], sbi, "2028-01-01").annual).toBe(0);
  });

  it("confirms a renewal with the same or a new rate, and the prompt goes away", () => {
    const renewing = fd({ rates: [{ from: "2026-06-01", rate: 7, confirmed: true }] });
    const hold = h("sbi", { fd: renewing });
    expect(renewalPrompts([hold], "2027-06")).toEqual([{ holdingId: "sbi", name: "sbi", date: "2027-06-01", rate: 7 }]);
    const yes = confirmRenewal(renewing, "2027-06-01", 7);
    expect(yes.rates.at(-1)).toEqual({ from: "2027-06-01", rate: 7, confirmed: true });
    expect(renewalPrompts([h("sbi", { fd: yes })], "2027-06")).toEqual([]);
    const lower = confirmRenewal(renewing, "2027-06-01", 6.5);
    expect(rateAt(lower, "2027-06-01")).toBe(6.5);
    expect(renewalPrompts([h("sbi", { fd: lower })], "2027-06")).toEqual([]);
    expect(confirmRenewal(lower, "2027-06-01", 6).rates).toHaveLength(2); // same day: replaced
    // Archived, non-FD and other months give nothing.
    expect(renewalPrompts([h("sbi", { fd: renewing, archivedMonth: "2027-01" }), h("x")], "2027-06")).toEqual([]);
    expect(renewalPrompts([hold], "2027-05")).toEqual([]);
  });

  it("lists the rate history with a ? on an unconfirmed renewal", () => {
    const rows = rateHistory(fd(), "2027-06-15");
    expect(rows.map((r) => [r.date, r.label, Math.round(r.principal), r.rate, r.pending])).toEqual([
      ["2026-06-01", "opened", 321560, 7, false],
      ["2027-06-01", "renewed", 344667, 7, true],
    ]);
    expect(rateHistory(confirmRenewal(fd(), "2027-06-01", 6.5), "2027-06-15")[1]).toMatchObject({ rate: 6.5, pending: false });
  });

  it("builds the renewed FD from a matured one's end value", () => {
    const old = h("m", { name: "SBI FD", categoryId: "fd", bank: "SBI", taxFree: true, fd: fd({ autoRenew: false, rates: [{ from: "2026-06-01", rate: 7, confirmed: false }] }) });
    const next = renewedFd(old, "2027-07-01")!;
    expect(next).toMatchObject({ name: "SBI FD", categoryId: "fd", bank: "SBI", taxFree: true });
    expect(next.fd).toMatchObject({ deposit: 344666.99, start: "2027-06-01", termMonths: 12, autoRenew: false, compounding: "quarterly" });
    expect(next.fd!.rates).toEqual([{ from: "2027-06-01", rate: 7, confirmed: true }]);
    expect(renewedFd(old, "2027-05-01")).toBeNull(); // not matured yet
    expect(renewedFd(h("x"), "2027-07-01")).toBeNull();
    expect(renewedFd(h("p", { fd: fd() }), "2027-07-01")).toBeNull(); // auto-renews
    expect(renewedFd(h("n", { fd: fd({ autoRenew: false }) }), "2027-07-01")).not.toHaveProperty("bank");
  });

  it("bars every active holding with a rate by after-tax rate, tax-free labelled", () => {
    const bars = rateBars(
      [sbi, h("ppf", { rate: 7.1, taxFree: true }), h("sav", { rate: 2.7 }), h("none"), h("gone", { rate: 9, archivedMonth: "2026-01" }), h("mat", { fd: fd({ autoRenew: false }) })],
      "2028-01-01",
      taxRate(30),
    );
    expect(bars.map((b) => [b.id, b.after.toFixed(2), b.taxFree])).toEqual([
      ["ppf", "7.10", true],
      ["sbi", "4.82", false],
      ["sav", "1.86", false],
    ]);
    expect(rateBars([h("b", { rate: 3 }), h("a", { rate: 3 })], "2026-06-01", 0).map((b) => b.id)).toEqual(["a", "b"]);
  });

  it("lists a holding's months newest first with the change on the month before", () => {
    const a = h("a");
    const snaps = [snap("a", "2026-08", 100), snap("a", "2026-10", 130), snap("b", "2026-01", 5)];
    const rows = holdingHistory(a, snaps, "2026-11-10");
    expect(rows.map((r) => [r.month, r.value, r.change?.amount ?? null])).toEqual([
      ["2026-11", 130, 0],
      ["2026-10", 130, 30],
      ["2026-09", 100, 0],
      ["2026-08", 100, null],
    ]);
    expect(holdingHistory(h("a", { archivedMonth: "2026-09" }), snaps, "2026-11-10").map((r) => r.month)).toEqual(["2026-09", "2026-08"]);
    expect(holdingHistory(h("z"), snaps, "2026-11-10")).toEqual([]);
  });
});
