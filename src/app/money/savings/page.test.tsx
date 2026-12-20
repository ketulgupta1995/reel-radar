// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { requests, routeFetch, stubLocation } from "@/test/pages";
import { currentMonth } from "@/lib/money";
import { loadSavings, saveExpense, saveHolding, saveRecurring, saveSnapshots, setTaxSlab, taxSlabSet } from "@/lib/savings";
import { addMonths, shiftMonth } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";
import { ME, importTxns, setValue, type Txn } from "@/lib/money";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings" }));

import SavingsPage from "./page";
import { AreaTip, ChangeTip, short } from "./Analytics";

describe("SavingsPage", () => {
  it("starts empty and leads to the first holding", () => {
    routeFetch();
    stubLocation();
    render(<SavingsPage />);
    expect(screen.getByText("Nothing tracked yet")).toBeTruthy();
    for (const tab of screen.getAllByRole("link", { name: "Savings" })) expect(tab.getAttribute("aria-current")).toBe("page"); // rail and tab bar
    fireEvent.click(screen.getByText("Add your first holding"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "HDFC savings" } });
    fireEvent.click(screen.getByText("Save holding"));
    expect(loadSavings().holdings.map((h) => h.name)).toEqual(["HDFC savings"]);
    expect(screen.getByText("1 holding")).toBeTruthy();
  });

  it("links to this month's update once there are holdings", () => {
    routeFetch();
    stubLocation();
    saveHolding({ name: "A", categoryId: "bank" });
    saveHolding({ name: "B", categoryId: "bank" });
    render(<SavingsPage />);
    expect(screen.getByText("2 holdings")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Update / }).getAttribute("href")).toBe(`/money/savings/update?month=${currentMonth()}`);
    fireEvent.click(screen.getByText("+ Add holding"));
    expect(within(screen.getByRole("dialog")).getByText("Add holding")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close Add holding"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("overview", () => {
    const now = currentMonth();
    const m = (n: number) => shiftMonth(now, -n);
    const mon = (month: string) => new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

    // Totals: 3.00 lakh, 3.30 lakh, 3.20 lakh (a dip), 3.50 lakh.
    function seedMonths() {
      const bank = saveHolding({ name: "HDFC savings", categoryId: "bank" });
      const shares = saveHolding({ name: "Zerodha", categoryId: "shares" });
      const values: [number, number][] = [
        [100000, 200000],
        [110000, 220000],
        [100000, 220000],
        [120000, 230000],
      ];
      values.forEach(([b, s], i) => saveSnapshots(m(3 - i), { [bank.id]: b, [shares.id]: s }));
      return { bank, shares };
    }
    const show = () => {
      routeFetch();
      stubLocation();
      render(<SavingsPage />);
    };

    it("shows the total and the change on last month on the phone card and the laptop tile", () => {
      seedMonths();
      show();
      expect(within(screen.getByTestId("hero")).getByTestId("hero-total").textContent).toBe("₹3,50,000");
      expect(screen.getByTestId("hero-change").textContent).toBe(`▲ ₹30,000 (9.4%) vs ${mon(m(1))}`);
      expect(within(screen.getByTestId("tile-total")).getByText("₹3,50,000")).toBeTruthy();
      expect(screen.getByTestId("tile-total").textContent).toContain("▲ ₹30,000 (9.4%)");
      expect(screen.getByRole("link", { name: /^Update / }).getAttribute("href")).toBe(`/money/savings/update?month=${now}`);
    });

    it("shows a dash on a tile that a later step fills", () => {
      seedMonths();
      show();
      for (const id of ["tile-due", "tile-free", "tile-save", "tile-fd"]) {
        const tile = screen.queryAllByTestId(id);
        expect(tile.length).toBeGreaterThan(0);
        tile.forEach((t) => expect(t.textContent).toContain("—"));
      }
    });

    it("fills the tiles once big expenses, income and an FD exist", () => {
      seedMonths();
      saveExpense({ name: "Trip", amount: 60000, due: shiftMonth(now, 3), yearly: false });
      saveRecurring({ name: "Rent", amount: 25000, day: 1, kind: "expense", startMonth: m(3) });
      setValue("income", 100000);
      saveHolding({
        name: "SBI FD",
        categoryId: "fd",
        fd: { deposit: 321560, start: `${shiftMonth(now, -3)}-14`, termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: true, rates: [{ from: `${shiftMonth(now, -3)}-14`, rate: 7, confirmed: true }] },
      });
      show();
      expect(screen.getByTestId("tile-due").textContent).toContain("₹60,000");
      // 3,50,000 less 60,000 due, less the tax on the FD's interest so far.
      expect(screen.getAllByTestId("tile-free")[0].textContent).toMatch(/₹2,8\d,\d{3}/);
      expect(screen.getByTestId("hero").textContent).toMatch(/after ₹[\d,]+ tax/); // whole rupees
      screen.getAllByTestId("tile-free").forEach((t) => expect(t.textContent).not.toContain("."));
      expect(screen.getByTestId("tiles").textContent).toMatch(/after ₹60,000 due and ₹[\d,.]+ tax/);
      expect(screen.getAllByTestId("tile-save").at(-1)!.textContent).toContain("₹75,000");
      const fd = screen.getAllByTestId("tile-fd");
      fd.forEach((t) => expect(t.textContent).toContain("7.0% → 4.8%"));
      expect(fd[1].textContent).toContain("0.2% below inflation (5%)");
    });

    // Charts render once their box is measured; jsdom has no ResizeObserver, so report a width.
    const measure = (width = 600) =>
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(private cb: (e: { contentRect: { width: number } }[]) => void) {}
          observe() {
            this.cb([{ contentRect: { width } }]);
          }
          disconnect() {}
        }
      );

    it("sums up the range in tiles and draws the stacked total", () => {
      measure();
      seedMonths();
      show();
      expect(screen.getByTestId("kpi-growth").textContent).toBe(`Growth since ${mon(m(3))} ${m(3).slice(0, 4)}+₹50,000▲ 16.7%`);
      expect(screen.getByTestId("kpi-average").textContent).toBe("Average month+₹16,6671 of 3 months fell");
      expect(screen.getByTestId("kpi-return").textContent).toBe("Return after tax—Add a rate to a holding");
      expect(screen.getByTestId("kpi-now").textContent).toBe("Available now₹1,20,00034% of the total, in bank accounts");
      // Four months: nothing to cut, so no range switch.
      expect(screen.queryByRole("group", { name: "Range" })).toBeNull();
      const chart = screen.getByLabelText("Savings over time");
      expect(within(chart).getByRole("img").getAttribute("aria-label")).toBe(`Total savings by category, ${mon(m(3))} ${m(3).slice(0, 4)} to ${mon(now)} ${now.slice(0, 4)}: ₹3,00,000 to ₹3,50,000`);
      expect(within(within(chart).getByRole("list", { name: "Legend" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Shares", "Bank"]);
      expect(chart.querySelectorAll(".recharts-area")).toHaveLength(2);
      const changes = screen.getByLabelText("Change each month");
      expect(changes.textContent).toContain("Average +₹16,667 a month · 1 of 3 fell");
      expect(changes.querySelectorAll(".recharts-bar-rectangle")).toHaveLength(3);
      fireEvent.click(screen.getByRole("button", { name: "Bank" }));
      expect(within(chart).getByRole("heading").textContent).toBe("Total by bank");
      expect(screen.getByRole("button", { name: "Bank" }).getAttribute("aria-pressed")).toBe("true");
    });

    it("splits by bank, ranks what moved, buckets by how quickly it can be used and lists every holding", () => {
      seedMonths();
      show();
      expect(screen.getByTestId("bank-Zerodha").textContent).toBe("Zerodha · 66%₹2,30,000 ▲ ₹10,000");
      expect(screen.getByTestId("bank-HDFC savings").textContent).toBe("HDFC savings · 34%₹1,20,000 ▲ ₹20,000");
      const moved = screen.getByLabelText("What moved");
      expect(moved.textContent).toContain(`What moved in ${mon(now)}`);
      expect(within(moved).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Bank+₹20,000", "Shares+₹10,000"]);
      expect(screen.getByTestId("bucket-now").textContent).toBe("Available now₹1,20,000 34%");
      expect(screen.getByTestId("bucket-days").textContent).toBe("Sell in a few days₹2,30,000 66%");
      expect(screen.getByText(/^None\. Auto-renewing FDs/)).toBeTruthy();
      const rows = within(screen.getByLabelText("Every holding")).getAllByRole("row").slice(1).map((r) => r.querySelector("th")!.textContent);
      expect(rows).toEqual(["Zerodha", "HDFC savings"]);
      const bank = within(screen.getByLabelText("Every holding")).getByRole("link", { name: "HDFC savings" });
      expect(bank.closest("tr")!.textContent).toBe("HDFC savingsHDFC savings₹1,20,00034.3%▲ 20.0%new—");
      expect(within(screen.getByLabelText("Every holding")).getByRole("link", { name: "Month by month →" }).getAttribute("href")).toBe("/money/savings/table");
    });

    it("switches the range once there are more months than it shows", () => {
      measure();
      const h = saveHolding({ name: "HDFC savings", categoryId: "bank", bank: "HDFC" });
      for (let i = 29; i >= 0; i--) saveSnapshots(m(i), { [h.id]: 100000 + (29 - i) * 1000 + (i === 3 ? -5000 : 0) });
      show();
      const range = screen.getByRole("group", { name: "Range" });
      expect(within(range).getAllByRole("button").map((b) => b.textContent)).toEqual(["6M", "1Y", "All"]);
      expect(screen.getByTestId("kpi-growth").textContent).toContain(`Growth since ${mon(m(12))} ${m(12).slice(0, 4)}`);
      expect(screen.getByLabelText("Change each month").querySelectorAll(".recharts-bar-rectangle")).toHaveLength(12);
      fireEvent.click(within(range).getByText("All"));
      expect(screen.getByTestId("kpi-growth").textContent).toContain(`Growth since ${mon(m(29))} ${m(29).slice(0, 4)}+₹29,000`);
      expect(screen.getByTestId("kpi-average").textContent).toContain("1 of 29 months fell");
      fireEvent.click(within(range).getByText("6M"));
      expect(screen.getByTestId("kpi-growth").textContent).toContain(`Growth since ${mon(m(6))}`);
    });

    it("offers 6M and All when there are seven to twelve months", () => {
      const h = saveHolding({ name: "HDFC savings", categoryId: "bank" });
      for (let i = 8; i >= 0; i--) saveSnapshots(m(i), { [h.id]: 1000 * (10 - i) });
      show();
      const range = screen.getByRole("group", { name: "Range" });
      expect(within(range).getAllByRole("button").map((b) => b.textContent)).toEqual(["6M", "All"]);
      expect(within(range).getByText("All").getAttribute("aria-pressed")).toBe("true");
    });

    it("flags deposits above the insurance cover, shows the blended return and FD maturities", () => {
      const sav = saveHolding({ name: "Savings", categoryId: "bank", bank: "SBI", rate: 3 });
      const fd = saveHolding({
        name: "SBI FD",
        categoryId: "fd",
        bank: "SBI",
        fd: { deposit: 300000, start: `${shiftMonth(now, -6)}-10`, termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: `${shiftMonth(now, -6)}-10`, rate: 7, confirmed: true }] },
      });
      saveSnapshots(m(1), { [sav.id]: 400000, [fd.id]: 300000 });
      setTaxSlab(30);
      show();
      expect(screen.getByTestId("bank-SBI").textContent).toContain("₹2,00,000 of deposits here is above the ₹5 L insurance cover");
      // Savings 4 L at 3% and the FD 3 L at 7%, both less 31.2% tax.
      expect(screen.getByTestId("kpi-return").textContent).toMatch(/^Return after tax3\.2%1\.8% below 5% inflation · on 100% with a rate$/);
      const ladder = screen.getByRole("list", { name: "FD maturities by month" });
      const maturing = shiftMonth(now, 6);
      expect(ladder.textContent).toContain(`${mon(maturing)} ${maturing.slice(0, 4)}: ₹3`);
      expect(ladder.textContent).toContain("SBI FD");
    });

    it("draws hover boxes for the stacked chart and the monthly changes", () => {
      const groups = [
        { id: "a", name: "Bank", color: "#338ced", values: [] },
        { id: "b", name: "Shares", color: "#e76624", values: [] },
      ];
      const { container, rerender } = render(<AreaTip active label="2026-11" payload={[{ dataKey: "a", value: 1000 }, { dataKey: "b", value: 0 }]} groups={groups} />);
      expect(container.textContent).toBe("Nov 2026Bank₹1,000Total₹1,000");
      rerender(<AreaTip active={false} groups={groups} />);
      expect(container.textContent).toBe("");
      rerender(<ChangeTip active label="2026-11" payload={[{ value: -2500 }]} />);
      expect(container.textContent).toBe("Nov 2026−₹2,500");
      rerender(<ChangeTip active label="2026-11" payload={[{}]} />);
      expect(container.textContent).toBe("Nov 2026+₹0");
      rerender(<ChangeTip active />);
      expect(container.textContent).toBe("");
      expect([short(15694600), short(1569460), short(156946), short(15694), short(-500)]).toEqual(["₹1.57 Cr", "₹15.7 L", "₹1.57 L", "₹16k", "−₹500"]);
    });

    it("shows the Big expenses card: the next three, FD lines, the total and a link to all", () => {
      seedMonths();
      show();
      expect(within(screen.getByTestId("big-expenses")).getByText(/Nothing big coming up/)).toBeTruthy();
      cleanup();
      saveExpense({ name: "Car insurance", amount: 18500, due: shiftMonth(now, 3), yearly: true });
      saveExpense({ name: "Goa trip", amount: 60000, due: shiftMonth(now, 4), yearly: false });
      saveExpense({ name: "New laptop", amount: 95000, due: shiftMonth(now, 6), yearly: false });
      saveExpense({ name: "Cousin's wedding", amount: 50000, due: shiftMonth(now, 14), yearly: false });
      saveExpense({ name: "Done", amount: 1, due: now, yearly: false, paidOn: getTodayDate() });
      const start = addMonths(getTodayDate(), -6);
      const terms = { deposit: 200000, start, termMonths: 12, compounding: "yearly" as const, payout: "cumulative" as const, rates: [{ from: start, rate: 7, confirmed: true }] };
      saveHolding({ name: "HDFC FD", categoryId: "fd", fd: { ...terms, autoRenew: false } });
      saveHolding({ name: "SBI FD", categoryId: "fd", fd: { ...terms, autoRenew: true } });
      show();
      const card = within(screen.getByTestId("big-expenses"));
      // phone list: three soonest (the 14-month one is left out), then the FD lines
      const phone = card.getByTestId("big-expense-list").textContent!;
      expect(phone).toContain("Car insurance");
      expect(phone).toContain("yearly");
      expect(phone).toContain("New laptop");
      expect(phone).not.toContain("Cousin");
      expect(phone).not.toContain("Done");
      expect(phone).toContain("HDFC FD matures");
      expect(phone).toContain("SBI FD renews");
      // laptop tiles
      expect(card.getByTestId("big-expense-tiles").textContent).toContain("₹95,000");
      // the total counts all four unpaid, including the one beyond 12 months
      expect(screen.getByTestId("big-expenses").textContent).toContain(`Save ₹${Math.round(18500 / 3 + 60000 / 4 + 95000 / 6 + 50000 / 14).toLocaleString("en-IN")} each month`);
      expect(card.getByText("All expenses →").getAttribute("href")).toBe("/money/savings/expenses");
      // the due tile covers the next 12 months only
      expect(screen.getByTestId("tile-due").textContent).toContain("₹1,73,500");
    });

    describe("plan and every month", () => {
      const pay = (payee: string, amount: number, extra: Partial<Txn> = {}) =>
        importTxns([{ id: `gpay:${payee}${amount}`, date: `${now}-02`, amount, payee, category: "other", kind: "spend", personId: ME, source: "gpay", updatedAt: 1, ...extra }]);
      const row = (name: string) => screen.getAllByTestId("recurring-row").find((r) => r.textContent!.startsWith(name))!;
      const text = (id: string) => screen.getByTestId(id).textContent;
      const typeIn = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

      it("adds an expense and an item that goes to savings from the card", () => {
        const { bank } = seedMonths();
        setValue("income", 100000);
        show();
        expect(screen.getByTestId("every-month").textContent).toContain("Rent, EMIs, bills and SIPs");
        fireEvent.click(within(screen.getByTestId("every-month")).getByText("+ Add"));
        typeIn("Name", "Rent");
        typeIn("Estimated amount (₹)", "25,000");
        typeIn("Day of month", "5");
        typeIn("Spending category", "bills");
        typeIn("Payee text to match", "landlord");
        typeIn("Last month (optional)", shiftMonth(now, 6));
        expect(screen.getByTestId("left-over-hint").textContent).toBe("Left over drops to ₹75,000");
        fireEvent.click(screen.getByText("Add"));
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(loadSavings().recurring).toMatchObject([{ name: "Rent", amount: 25000, day: 5, kind: "expense", category: "bills", match: "landlord", startMonth: now, endMonth: shiftMonth(now, 6) }]);

        fireEvent.click(within(screen.getByTestId("every-month")).getByText("+ Add"));
        fireEvent.click(screen.getByText("Goes to savings"));
        typeIn("Name", "Index SIP");
        typeIn("Estimated amount (₹)", "15000");
        typeIn("Goes into", bank.id);
        expect(screen.getByTestId("left-over-hint").textContent).toBe("Left over drops to ₹60,000");
        fireEvent.click(screen.getByText("Add"));
        const sip = loadSavings().recurring.find((r) => r.name === "Index SIP")!;
        expect(sip).toMatchObject({ amount: 15000, day: 1, kind: "saving", holdingId: bank.id });
        expect(sip.category).toBeUndefined();
        expect(sip.match).toBeUndefined();

        const card = screen.getByTestId("every-month");
        expect(card.textContent).toContain("0 of 2 paid");
        expect(card.textContent).toContain("Expenses₹25,000");
        expect(card.textContent).toContain("Goes to savings₹15,000");
        expect(row("Rent").textContent).toContain(`due 5 ${mon(now)}`);
        // the plan follows
        expect(text("plan-can-save")).toBe("₹75,000");
        expect(text("plan-sips")).toBe("₹15,000");
      });

      it("checks the add form's input", () => {
        seedMonths();
        show();
        fireEvent.click(within(screen.getByTestId("every-month")).getByText("+ Add"));
        fireEvent.click(screen.getByText("Add"));
        expect(screen.getByRole("alert").textContent).toBe("Give the item a name.");
        typeIn("Name", "Rent");
        fireEvent.click(screen.getByText("Add"));
        expect(screen.getByRole("alert").textContent).toBe("Enter the estimated amount.");
        typeIn("Estimated amount (₹)", "1000");
        typeIn("Day of month", "32");
        fireEvent.click(screen.getByText("Add"));
        expect(screen.getByRole("alert").textContent).toBe("Pick a day from 1 to 31.");
        typeIn("Day of month", "3");
        typeIn("Last month (optional)", shiftMonth(now, -1));
        fireEvent.click(screen.getByText("Add"));
        expect(screen.getByRole("alert").textContent).toBe("The last month can't be before the first.");
        (screen.getByLabelText("Last month (optional)") as HTMLInputElement).type = "text"; // browsers without a month picker
        typeIn("Last month (optional)", "2026-13");
        fireEvent.click(screen.getByText("Add"));
        expect(screen.getByRole("alert").textContent).toBe("Enter a month like 2027-03.");
        expect(screen.queryByTestId("left-over-hint")).toBeNull(); // no income, so no preview
        expect(loadSavings().recurring).toEqual([]);
        fireEvent.click(screen.getByLabelText("Close Add every-month item"));
        expect(screen.queryByRole("dialog")).toBeNull();
      });

      it("ticks an item itself from an imported payment and shows the real amount", () => {
        seedMonths();
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", match: "landlord", startMonth: m(2) });
        saveRecurring({ name: "Power", amount: 2000, day: 9, kind: "expense", startMonth: m(2) });
        saveRecurring({ name: "Gym", amount: 1000, day: 12, kind: "expense", startMonth: m(2) });
        pay("The Landlord", 2340);
        pay("Power", 5000); // over 1.5x the estimate: not this bill
        pay("Gym", 1000, { source: "paytm" });
        show();
        const rent = row("Rent");
        expect(rent.textContent).toContain("✓ paid · matched from GPay");
        expect(rent.textContent).toContain("₹2,340");
        expect(rent.textContent).toContain("est. ₹2,000");
        expect(within(rent).queryByText("Paid ✓")).toBeNull();
        expect(row("Gym").textContent).toContain("matched from Paytm");
        expect(row("Power").textContent).toContain("due 9");
        expect(within(row("Power")).getByText("Paid ✓")).toBeTruthy();
        expect(text("paid-count")).toBe("2 of 3 paid");
        expect(loadSavings().ticks).toEqual([]); // matching writes nothing
        expect(Object.keys(localStorage).filter((k) => k.startsWith("reel-radar-money-2"))).toHaveLength(1); // no transaction added
      });

      it("ticks by hand, undoes it, and undo on a matched row writes unpaid", () => {
        seedMonths();
        const rent = saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(2) });
        const sip = saveRecurring({ name: "SIP", amount: 1000, day: 7, kind: "saving", startMonth: m(2) });
        pay("Rent", 2000);
        show();
        fireEvent.click(screen.getByLabelText("Mark SIP paid"));
        expect(loadSavings().ticks).toMatchObject([{ id: `${sip.id}:${now}`, state: "paid" }]);
        expect(row("SIP").textContent).toContain("✓ paid");
        expect(text("paid-count")).toBe("2 of 2 paid");
        fireEvent.click(screen.getByLabelText("Undo SIP paid")); // a hand tick: removed, so a later import can still match
        expect(loadSavings().ticks).toEqual([]);
        expect(within(row("SIP")).getByText("Paid ✓")).toBeTruthy();
        expect(text("paid-count")).toBe("1 of 2 paid");

        fireEvent.click(screen.getByLabelText("Undo Rent paid")); // an automatic match
        expect(loadSavings().ticks.find((t) => t.id === `${rent.id}:${now}`)).toMatchObject({ state: "unpaid" });
        expect(within(row("Rent")).getByText("Paid ✓")).toBeTruthy();
        expect(text("paid-count")).toBe("0 of 2 paid");
        expect(loadSavings().recurring).toHaveLength(2);
      });

      it("keeps an item unpaid after Undo when a payment would tick it again", () => {
        seedMonths();
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(1) });
        pay("Rent", 2000);
        show();
        expect(row("Rent").textContent).toContain("matched from GPay");
        fireEvent.click(screen.getByLabelText("Undo Rent paid"));
        expect(row("Rent").textContent).toContain("due 5");
        fireEvent.click(screen.getByLabelText("Mark Rent paid"));
        expect(row("Rent").textContent).toContain("✓ paid");
        fireEvent.click(screen.getByLabelText("Undo Rent paid"));
        expect(row("Rent").textContent).toContain("due 5"); // not "✓ paid" from the match
        expect(loadSavings().ticks).toMatchObject([{ state: "unpaid" }]);
      });

      it("hides an item past its end month and one not started yet", () => {
        seedMonths();
        saveRecurring({ name: "Old EMI", amount: 5000, day: 5, kind: "expense", startMonth: m(5), endMonth: m(1) });
        saveRecurring({ name: "Later", amount: 100, day: 5, kind: "expense", startMonth: shiftMonth(now, 1) });
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(1) });
        setValue("income", 10000);
        show();
        expect(screen.getAllByTestId("recurring-row").map((r) => r.textContent!.slice(0, 4))).toEqual(["Rent"]);
        expect(text("plan-recurring")).toBe("₹2,000");
      });

      it("works out the plan and what has really been saved", () => {
        seedMonths();
        setValue("income", 120000);
        saveRecurring({ name: "Rent", amount: 42500, day: 1, kind: "expense", startMonth: m(1) });
        saveRecurring({ name: "SIP", amount: 15000, day: 3, kind: "saving", startMonth: m(1) });
        saveExpense({ name: "Trip", amount: 60000, due: shiftMonth(now, 4), yearly: false });
        pay("Groceries", 20000);
        show();
        expect(text("plan-income")).toBe("₹1,20,000");
        expect(text("plan-recurring")).toBe("₹42,500");
        expect(text("plan-can-save")).toBe("₹77,500");
        expect(text("plan-sips")).toBe("₹15,000");
        expect(text("plan-big")).toBe("₹15,000");
        expect(text("plan-left")).toBe("₹47,500");
        expect(screen.queryByTestId("plan-short")).toBeNull();
        expect(text("plan-saved")).toBe("₹1,00,000 of ₹77,500"); // 1,20,000 income less 20,000 spent
        expect(screen.getByRole("meter", { name: "Saved so far of can save" })).toBeTruthy();
        expect(screen.getAllByTestId("tile-save").at(-1)!.textContent).toContain("₹77,500");
        expect(screen.getAllByTestId("tile-save").at(-1)!.textContent).toContain("₹47,500 left after SIPs and big expenses");
      });

      it("turns red and says how short it is when the big expenses don't fit", () => {
        seedMonths();
        setValue("income", 50000);
        saveRecurring({ name: "Rent", amount: 42500, day: 1, kind: "expense", startMonth: m(1) });
        saveRecurring({ name: "SIP", amount: 5000, day: 3, kind: "saving", startMonth: m(1) });
        saveExpense({ name: "Trip", amount: 60000, due: shiftMonth(now, 2), yearly: false });
        show();
        expect(text("plan-left")).toBe("−₹27,500");
        expect(screen.getByTestId("plan-left").className).toContain("text-rose-300");
        expect(text("plan-short")).toBe("₹27,500 short each month for your big expenses");
      });

      it("asks for an income when there is none", () => {
        seedMonths();
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(1) });
        show();
        const plan = within(screen.getByTestId("plan"));
        expect(plan.getByText("Add your monthly income").getAttribute("href")).toBe("/money/settings");
        expect(screen.queryByTestId("plan-left")).toBeNull();
        expect(screen.getByTestId("every-month").textContent).toContain("0 of 1 paid");
      });

      it("edits and deletes an item", () => {
        seedMonths();
        setValue("income", 50000);
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(2) });
        saveRecurring({ name: "Wifi", amount: 800, day: 9, kind: "expense", startMonth: m(2) });
        show();
        fireEvent.click(screen.getByLabelText("Edit Rent"));
        typeIn("Estimated amount (₹)", "2,500");
        expect(screen.getByTestId("left-over-hint").textContent).toBe("Left over becomes ₹46,700");
        fireEvent.click(screen.getByText("Save"));
        expect(loadSavings().recurring.find((r) => r.name === "Rent")).toMatchObject({ amount: 2500, startMonth: m(2) });
        expect(row("Rent").textContent).toContain("₹2,500");

        fireEvent.click(screen.getByLabelText("Edit Wifi"));
        fireEvent.click(screen.getByText("Cancel"));
        expect(screen.queryByRole("dialog")).toBeNull();
        fireEvent.click(screen.getByLabelText("Edit Wifi"));
        fireEvent.click(screen.getByText("Delete…"));
        fireEvent.click(screen.getByText("Keep it"));
        expect(loadSavings().recurring).toHaveLength(2);
        fireEvent.click(screen.getByText("Delete…"));
        fireEvent.click(screen.getByText("Delete for good"));
        expect(loadSavings().recurring.map((r) => r.name)).toEqual(["Rent"]);
        expect(screen.queryByLabelText("Edit Wifi")).toBeNull();
      });

      it("shows a payment another device synced, ticks the row, and doesn't push the month doc back", async () => {
        seedMonths();
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(1) });
        const server = { id: "gpay:r1", date: `${now}-03`, amount: 2100, payee: "Rent", category: "other", kind: "spend", personId: ME, source: "gpay", updatedAt: 1 };
        const fetchMock = routeFetch({
          "/api/sync": (_u: URL, init?: RequestInit) =>
            init?.method === "POST" ? { etag: '"p"' } : { docs: { [`money-${now}`]: { etag: '"m"', data: { items: [server] } } } },
        });
        stubLocation();
        render(<SavingsPage />);
        await waitFor(() => expect(row("Rent").textContent).toContain("matched from GPay"));
        expect(row("Rent").textContent).toContain("₹2,100");
        const pushed = requests(fetchMock, "/api/sync").filter((r) => r.init?.method === "POST").map((r) => JSON.parse(r.init!.body as string).key);
        expect(pushed).not.toContain(`money-${now}`);
      });

      it("watches this month's transactions: a synced change and a refocus both refresh the checklist", async () => {
        seedMonths();
        saveRecurring({ name: "Rent", amount: 2000, day: 5, kind: "expense", startMonth: m(1) });
        let doc: unknown = { items: [] };
        const fetchMock = routeFetch({
          "/api/sync": (_u: URL, init?: RequestInit) => (init?.method === "POST" ? { etag: '"p"' } : { docs: { [`money-${now}`]: { etag: `"m${Math.random()}"`, data: doc } } }),
        });
        stubLocation();
        render(<SavingsPage />);
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        expect(row("Rent").textContent).toContain("due 5");
        // another tab's write arrives as a sync event for the month doc
        pay("Rent", 2000);
        act(() => {
          window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: [`money-${now}`] } }));
        });
        expect(row("Rent").textContent).toContain("✓ paid");
        // coming back to the tab re-pulls the month doc along with the savings doc
        doc = { items: [] };
        const before = requests(fetchMock, "/api/sync").length;
        const real = Date.now();
        const spy = vi.spyOn(Date, "now").mockReturnValue(real + 10 * 60 * 1000);
        document.dispatchEvent(new Event("visibilitychange"));
        await waitFor(() => expect(requests(fetchMock, "/api/sync").length).toBeGreaterThan(before));
        spy.mockRestore();
        const get = requests(fetchMock, "/api/sync").filter((r) => r.init?.method !== "POST").at(-1)!;
        expect(get.url.searchParams.get("keys")).toContain(`money-${now}`);
      });

      it("shows saving more than planned in a calm tone, and no meter when there is nothing to save", () => {
        seedMonths();
        setValue("income", 50000);
        saveRecurring({ name: "Rent", amount: 20000, day: 1, kind: "expense", startMonth: m(1) });
        pay("Rent", 5000); // 45,000 saved against 30,000 planned
        show();
        expect(text("plan-saved")).toBe("₹45,000 of ₹30,000");
        expect(screen.getByTestId("plan-saved").className).toContain("text-emerald-300");
        const meter = screen.getByRole("meter", { name: "Saved so far of can save" });
        expect(meter.innerHTML).not.toContain("bg-red-500");
        expect(meter.innerHTML).not.toContain("bg-amber-400");
        cleanup();
        saveRecurring({ name: "Car EMI", amount: 40000, day: 2, kind: "expense", startMonth: m(1) });
        show();
        expect(text("plan-can-save")).toBe("−₹10,000");
        expect(text("plan-saved")).toBe("₹45,000");
        expect(screen.queryByRole("meter", { name: "Saved so far of can save" })).toBeNull();
        expect(screen.getByTestId("plan").textContent).toContain("Nothing to save after your recurring expenses.");
      });

      it("pulls this month's transactions with the savings doc in one request", async () => {
        seedMonths();
        const fetchMock = routeFetch();
        stubLocation();
        render(<SavingsPage />);
        await waitFor(() => expect(fetchMock).toHaveBeenCalled());
        const gets = requests(fetchMock, "/api/sync").filter((r) => r.init?.method !== "POST");
        expect(gets).toHaveLength(1);
        const keys = gets[0].url.searchParams.get("keys")!.split(",").map((k) => k.split(":")[0]);
        expect(keys.sort()).toEqual(["money-savings", "money-settings", `money-${now}`].sort());
      });
    });

    it("asks once to confirm the 30% slab default, after the settings pull", async () => {
      seedMonths();
      show();
      expect(screen.queryByRole("group", { name: "Tax slab" })).toBeNull(); // not before the pull finishes
      const ask = await screen.findByRole("group", { name: "Tax slab" });
      expect(ask.textContent).toContain("30% slab");
      expect(within(ask).getByText("Pick another").getAttribute("href")).toBe("/money/settings");
      fireEvent.click(within(ask).getByText("Yes, 30%"));
      expect(taxSlabSet()).toBe(true);
      expect(screen.queryByRole("group", { name: "Tax slab" })).toBeNull();
    });

    it("uses the slab another device saved and never shows the banner", async () => {
      seedMonths();
      saveHolding({ name: "PPF", categoryId: "bank", rate: 10 });
      routeFetch({
        "/api/sync": (_url: URL, init?: RequestInit) =>
          init?.method === "POST" ? { etag: '"p"' } : { docs: { "money-settings": { etag: '"s"', data: { people: [], rules: [], months: [], values: [{ key: "taxSlab", value: 20, updatedAt: 5 }] } } } },
      });
      stubLocation();
      render(<SavingsPage />);
      await waitFor(() => expect(screen.getByLabelText("After-tax rate vs inflation").textContent).toContain("20% slab"));
      expect(screen.getByLabelText("After-tax rate vs inflation").textContent).toContain("PPF7.92%");
      expect(screen.queryByRole("group", { name: "Tax slab" })).toBeNull();
    });

    it("doesn't ask again once a slab is set", () => {
      seedMonths();
      setTaxSlab(10);
      show();
      expect(screen.queryByRole("group", { name: "Tax slab" })).toBeNull();
    });

    it("shows a renewal check on the overview and drops it after Yes", () => {
      seedMonths();
      const start = addMonths(getTodayDate(), -12);
      saveHolding({ name: "SBI FD", categoryId: "fd", fd: { deposit: 321560, start, termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: true, rates: [{ from: start, rate: 7, confirmed: true }] } });
      show();
      const check = screen.getByRole("group", { name: "SBI FD renewal" });
      expect(check.textContent).toContain("renewed on");
      fireEvent.click(within(check).getByText("Yes"));
      expect(screen.queryByRole("group", { name: "SBI FD renewal" })).toBeNull();
    });

    it("draws the after-tax rates against inflation for every holding with a rate", () => {
      const { bank } = seedMonths();
      saveHolding({ name: "PPF", categoryId: "pf-ppf", taxFree: true, rate: 7.1 });
      saveHolding({ ...bank, rate: 2.7 });
      setTaxSlab(30);
      show();
      const card = screen.getByLabelText("After-tax rate vs inflation");
      expect(within(card).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["PPF7.10% tax-free", "HDFC savings1.86% "]);
      expect(card.textContent).toContain("Inflation 5% · 30% slab + 4% cess");
      expect(within(card).getByRole("link", { name: "PPF" }).getAttribute("href")).toMatch(/^\/money\/savings\/holding\//);
    });

    it("says what to do when no holding has a rate", () => {
      seedMonths();
      show();
      expect(screen.getByLabelText("After-tax rate vs inflation").textContent).toContain("Add a rate to a holding");
    });

    it("opens the add holding sheet from the overview", () => {
      seedMonths();
      show();
      fireEvent.click(screen.getByText("+ Add holding"));
      expect(within(screen.getByRole("dialog")).getByText("Add holding")).toBeTruthy();
    });
  });
});
