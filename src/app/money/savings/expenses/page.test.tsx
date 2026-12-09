// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { routeFetch, stubLocation } from "@/test/pages";
import { currentMonth, setValue } from "@/lib/money";
import { loadSavings, saveExpense, saveHolding, saveSnapshots, setTaxSlab, type FdTerms } from "@/lib/savings";
import { addMonths, shiftMonth } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/expenses" }));

import ExpensesPage from "./page";

const now = currentMonth();
const today = getTodayDate();
const show = () => {
  routeFetch();
  stubLocation();
  render(<ExpensesPage />);
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const fd = (extra: Partial<FdTerms>, start: string): FdTerms => ({
  deposit: 200000,
  start,
  termMonths: 12,
  compounding: "yearly",
  payout: "cumulative",
  autoRenew: false,
  rates: [{ from: start, rate: 7, confirmed: true }],
  ...extra,
});

describe("ExpensesPage", () => {
  it("starts empty with the add form", () => {
    show();
    expect(screen.getByText("No big expenses yet. Add one below.")).toBeTruthy();
    expect(screen.getByTestId("due12").textContent).toBe("₹0");
    expect(screen.queryByTestId("free-line")).toBeNull(); // nothing recorded, so no total
    expect(screen.getByRole("link", { name: "Back to savings" }).getAttribute("href")).toBe("/money/savings");
    expect(screen.queryByText("Past expenses")).toBeNull();
  });

  it("adds an expense with a live per-month hint and saves it", () => {
    show();
    type("Name", "Home repairs");
    type("Amount (₹)", "40,000");
    type("Due month", shiftMonth(now, 9));
    expect(screen.getByTestId("save-hint").textContent).toBe("Save ₹4,444/month for 9 months.");
    fireEvent.click(screen.getByText("Every year"));
    type("Note (optional)", "monsoon");
    fireEvent.click(screen.getByText("Add"));
    expect(loadSavings().expenses).toMatchObject([{ name: "Home repairs", amount: 40000, due: shiftMonth(now, 9), yearly: true, note: "monsoon" }]);
    // the form clears and the list shows it
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("");
    const row = within(screen.getByTestId("expense-list"));
    expect(row.getByText("Home repairs")).toBeTruthy();
    expect(row.getByText("yearly")).toBeTruthy();
    expect(screen.getByTestId("expense-list").textContent).toContain("9 months · ₹4,444/mo");
    expect(screen.getByTestId("save-each").textContent).toBe("₹4,444");
    expect(screen.getByTestId("due12").textContent).toBe("₹40,000");
  });

  it("switches the add form to Every month and adds an item with the left-over preview", () => {
    setValue("income", 100000);
    saveExpense({ name: "Trip", amount: 30000, due: shiftMonth(now, 3), yearly: false });
    const h = saveHolding({ name: "Index fund", categoryId: "mutual-funds" });
    show();
    expect(screen.getByText("Add an expense")).toBeTruthy();
    fireEvent.click(screen.getByText("Every month"));
    expect(screen.queryByText("Add an expense")).toBeNull();
    type("Name", "SIP");
    type("Estimated amount (₹)", "15,000");
    type("Day of month", "10");
    fireEvent.click(screen.getByText("Goes to savings"));
    type("Goes into", h.id);
    expect(screen.getByTestId("left-over-hint").textContent).toBe("Left over drops to ₹75,000"); // 1,00,000 - 10,000 (trip) - 15,000
    fireEvent.click(screen.getByText("Add"));
    expect(loadSavings().recurring).toMatchObject([{ name: "SIP", amount: 15000, day: 10, kind: "saving", holdingId: h.id, startMonth: now }]);
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(""); // the form clears
    expect(loadSavings().expenses).toHaveLength(1); // nothing added to the big expenses
    fireEvent.click(screen.getByText("Big expense"));
    expect(screen.getByText("Add an expense")).toBeTruthy();
  });

  it("validates the form and words a one-month or past due month", () => {
    show();
    fireEvent.click(screen.getByText("Add"));
    expect(screen.getByRole("alert").textContent).toBe("Give the expense a name.");
    type("Name", "Trip");
    fireEvent.click(screen.getByText("Add"));
    expect(screen.getByRole("alert").textContent).toBe("Enter the amount.");
    type("Amount (₹)", "1000");
    type("Due month", "");
    expect(screen.queryByTestId("save-hint")).toBeNull();
    fireEvent.click(screen.getByText("Add"));
    expect(screen.getByRole("alert").textContent).toBe("Pick the due month.");
    type("Due month", shiftMonth(now, 1));
    expect(screen.getByTestId("save-hint").textContent).toBe("Save ₹1,000/month for 1 month.");
    type("Due month", shiftMonth(now, -2));
    expect(screen.getByTestId("save-hint").textContent).toBe("Save ₹1,000/month for 1 month.");
    fireEvent.click(screen.getByText("Add"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTestId("expense-list").textContent).toContain("overdue");
    expect(loadSavings().expenses).toHaveLength(1);
  });

  it("counts every unpaid item in Save each month but only the next 12 months in Due", () => {
    saveExpense({ name: "Car insurance", amount: 18500, due: shiftMonth(now, 3), yearly: true });
    saveExpense({ name: "Cousin's wedding", amount: 50000, due: shiftMonth(now, 14), yearly: false });
    saveExpense({ name: "This month", amount: 1000, due: now, yearly: false });
    show();
    expect(screen.getByTestId("due12").textContent).toBe("₹19,500");
    // 18500/3 + 50000/14 + 1000
    expect(screen.getByTestId("save-each").textContent).toBe("₹10,738");
    const list = screen.getByTestId("expense-list").textContent!;
    expect(list).toContain("3 months · ₹6,167/mo");
    expect(list).toContain("14 months · ₹3,571/mo · beyond 12 months");
    expect(list).toContain("due this month");
    expect(Array.from(screen.getByTestId("expense-list").querySelectorAll("li")).map((li) => li.textContent!.slice(0, 5))).toEqual(["This ", "Car i", "Cousi"]);
  });

  it("shows Free savings as total minus due minus tax, with the sum spelled out", () => {
    setTaxSlab(30);
    const bank = saveHolding({ name: "Bank", categoryId: "bank" });
    saveSnapshots(now, { [bank.id]: 350000 });
    saveExpense({ name: "Trip", amount: 60000, due: shiftMonth(now, 2), yearly: false });
    show();
    expect(screen.getByTestId("free-line").textContent).toBe("Free savings after these: ₹2,90,000₹3,50,000 saved − ₹60,000 due − ₹0 tax on this year's interest");
  });

  it("takes the tax on FD interest off Free savings", () => {
    setTaxSlab(30);
    const start = addMonths(today, -3);
    const sbi = saveHolding({ name: "SBI FD", categoryId: "fd", fd: fd({ autoRenew: true, deposit: 321560, compounding: "quarterly" }, start) });
    saveSnapshots(now, { [sbi.id]: 330000 });
    saveExpense({ name: "Trip", amount: 30000, due: shiftMonth(now, 2), yearly: false });
    show();
    const line = screen.getByTestId("free-line").textContent!;
    expect(line).toMatch(/₹3,30,000 saved − ₹30,000 due − ₹[1-9][\d,]* tax/);
    const free = Number(/after these: ₹([\d,]+)/.exec(line)![1].replace(/,/g, ""));
    expect(free).toBeLessThan(300000);
    expect(free).toBeGreaterThan(290000);
  });

  it("Paid moves an expense to past, and a yearly one comes back 12 months on, with no transaction", () => {
    const due = shiftMonth(now, 2);
    saveExpense({ name: "Car insurance", amount: 18500, due, yearly: true });
    saveExpense({ name: "Goa trip", amount: 60000, due: shiftMonth(now, 4), yearly: false });
    show();
    fireEvent.click(screen.getByLabelText("Mark Car insurance paid"));
    let d = loadSavings();
    expect(d.expenses.find((e) => e.name === "Car insurance" && e.paidOn)!.paidOn).toBe(today);
    const next = d.expenses.find((e) => e.name === "Car insurance" && !e.paidOn)!;
    expect(next).toMatchObject({ amount: 18500, due: shiftMonth(due, 12), yearly: true });
    expect(within(screen.getByTestId("past-expenses")).getByText("Car insurance")).toBeTruthy();
    expect(screen.getByTestId("past-expenses").textContent).toContain("₹18,500");
    expect(screen.getByTestId("expense-list").textContent).toContain("14 months");

    fireEvent.click(screen.getByLabelText("Mark Goa trip paid"));
    d = loadSavings();
    expect(d.expenses).toHaveLength(3); // a one-off doesn't come back
    expect(within(screen.getByTestId("past-expenses")).getByText("Goa trip")).toBeTruthy();
    expect(screen.queryByLabelText("Mark Goa trip paid")).toBeNull();
    // nothing in the spending store
    expect(Object.keys(localStorage).filter((k) => k.startsWith("reel-radar-money-2"))).toEqual([]);
  });

  it("undoes Paid with Not paid (the unpaid yearly follow-on goes) and deletes a past expense after a confirm", () => {
    saveExpense({ name: "Car insurance", amount: 18500, due: shiftMonth(now, 2), yearly: true });
    saveExpense({ name: "Goa trip", amount: 60000, due: shiftMonth(now, 4), yearly: false });
    show();
    fireEvent.click(screen.getByLabelText("Mark Car insurance paid"));
    fireEvent.click(screen.getByLabelText("Mark Goa trip paid"));
    expect(loadSavings().expenses).toHaveLength(3);
    fireEvent.click(screen.getByLabelText("Mark Car insurance not paid"));
    expect(loadSavings().expenses).toHaveLength(2);
    expect(loadSavings().expenses.every((e) => e.name !== "Car insurance" || !e.paidOn)).toBe(true);
    expect(within(screen.getByTestId("expense-list")).getByText("Car insurance")).toBeTruthy();
    expect(within(screen.getByTestId("past-expenses")).queryByText("Car insurance")).toBeNull();

    fireEvent.click(screen.getByLabelText("Delete Goa trip"));
    fireEvent.click(screen.getByText("Keep it"));
    expect(loadSavings().expenses).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("Delete Goa trip"));
    fireEvent.click(screen.getByText("Delete for good"));
    expect(loadSavings().expenses.map((e) => e.name)).toEqual(["Car insurance"]);
    expect(screen.queryByText("Past expenses")).toBeNull();
  });

  it("shows the Free savings line only when the overview tile would (expenses or a confirmed slab)", () => {
    const bank = saveHolding({ name: "Bank", categoryId: "bank" });
    saveSnapshots(now, { [bank.id]: 350000 });
    show();
    expect(screen.queryByTestId("free-line")).toBeNull();
    cleanup();
    setTaxSlab(30);
    show();
    expect(screen.getByTestId("free-line").textContent).toContain("₹3,50,000");
  });

  it("leaves out an FD archived this month", () => {
    const start = addMonths(today, -12);
    const gone = saveHolding({ name: "Gone FD", categoryId: "fd", archivedMonth: now, fd: fd({}, start) });
    saveSnapshots(now, { [gone.id]: 214000 });
    show();
    expect(screen.queryByTestId("fd-events")).toBeNull();
  });

  it("lists FD maturities as incoming and auto-renewals as grey lines, and leaves Free savings alone", () => {
    setTaxSlab(30);
    const hdfcStart = addMonths(today, -6);
    const sbiStart = addMonths(today, -6);
    const hdfc = saveHolding({ name: "HDFC FD", categoryId: "fd", fd: fd({}, hdfcStart) });
    const sbi = saveHolding({ name: "SBI FD", categoryId: "fd", fd: fd({ autoRenew: true, deposit: 100000 }, sbiStart) });
    saveSnapshots(now, { [hdfc.id]: 210000, [sbi.id]: 105000 });
    show();
    const rows = screen.getAllByTestId("fd-event");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("HDFC FD matures");
    expect(rows[0].textContent).toContain("auto-renew off · incoming");
    expect(rows[0].textContent).toMatch(/\+₹2,14,000/);
    expect(rows[1].textContent).toMatch(/SBI FD renews\d+ \w+ \d{4}/);
    expect(screen.getByTestId("due12").textContent).toBe("₹0");
    expect(screen.getByTestId("free-line").textContent).toContain("₹3,15,000 saved − ₹0 due");
  });

  it("edits an expense, cancels an edit and deletes after a confirm", () => {
    saveExpense({ name: "Laptop", amount: 95000, due: shiftMonth(now, 6), yearly: false, note: "work" });
    show();
    fireEvent.click(screen.getByLabelText("Edit Laptop"));
    const form = within(screen.getByRole("region", { name: "Edit Laptop" }));
    fireEvent.click(form.getByText("Cancel"));
    expect(screen.queryByRole("region", { name: "Edit Laptop" })).toBeNull();

    fireEvent.click(screen.getByLabelText("Edit Laptop"));
    const edit = screen.getByRole("region", { name: "Edit Laptop" });
    fireEvent.change(within(edit).getByLabelText("Name"), { target: { value: "Laptop and bag" } });
    fireEvent.change(within(edit).getByLabelText("Amount (₹)"), { target: { value: "1,00,000" } });
    fireEvent.change(within(edit).getByLabelText("Note (optional)"), { target: { value: "" } });
    fireEvent.click(within(edit).getByText("Every year"));
    fireEvent.click(within(edit).getByText("Save"));
    expect(loadSavings().expenses).toMatchObject([{ name: "Laptop and bag", amount: 100000, yearly: true }]);
    expect(loadSavings().expenses[0].note).toBeUndefined();
    expect(screen.queryByRole("region", { name: /^Edit / })).toBeNull();

    fireEvent.click(screen.getByLabelText("Edit Laptop and bag"));
    fireEvent.click(screen.getByText("Delete…"));
    fireEvent.click(screen.getByText("Keep it"));
    expect(loadSavings().expenses).toHaveLength(1);
    fireEvent.click(screen.getByText("Delete…"));
    fireEvent.click(screen.getByText("Delete for good"));
    expect(loadSavings().expenses).toEqual([]);
    expect(screen.getByText("No big expenses yet. Add one below.")).toBeTruthy();
  });
});
