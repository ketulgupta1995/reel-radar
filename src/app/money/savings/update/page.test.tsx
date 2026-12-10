// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { routeFetch, stubLocation } from "@/test/pages";
import { currentMonth } from "@/lib/money";
import { loadSavings, saveHolding, saveSnapshots } from "@/lib/savings";
import { addMonths, shiftMonth } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/update" }));

import UpdatePage from "./page";

const now = currentMonth();
const shortMonth = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-US", { month: "short" });
const prev = shiftMonth(now, -1);
const input = (name: string) => screen.getByLabelText(`${name} value`) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const text = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

function seed() {
  const bank = saveHolding({ name: "HDFC savings", categoryId: "bank" });
  const shares = saveHolding({ name: "Zerodha", categoryId: "shares" });
  saveSnapshots(prev, { [bank.id]: 178700, [shares.id]: 212500 });
  return { bank, shares };
}

describe("SavingsUpdatePage", () => {
  it("fills this month from last month and saves every row once", () => {
    routeFetch();
    stubLocation();
    const { bank, shares } = seed();
    render(<UpdatePage />);
    expect(input("HDFC savings").value).toBe("1,78,700");
    expect(screen.getByTestId(`change-${bank.id}`).textContent).toBe("no change");
    expect(screen.getByTestId("month-total").textContent).toBe("₹3,91,200");

    fireEvent.change(input("HDFC savings"), { target: { value: "1,84,200" } });
    expect(screen.getByTestId(`change-${bank.id}`).textContent).toBe("▲ ₹5,500");
    fireEvent.change(input("Zerodha"), { target: { value: "2,00,000" } });
    expect(screen.getByTestId(`change-${shares.id}`).textContent).toBe("▼ ₹12,500");
    expect(screen.getByTestId("month-total").textContent).toBe("₹3,84,200");

    const writes = vi.spyOn(Storage.prototype, "setItem");
    fireEvent.click(screen.getByText(/^Save /));
    expect(writes.mock.calls.filter(([k]) => k === "reel-radar-money-savings")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Saved");
    const month = loadSavings().snapshots.filter((s) => s.month === now);
    expect(month.map((s) => s.value).sort()).toEqual([184200, 200000]);
  });

  it("refuses text that isn't an amount", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<UpdatePage />);
    fireEvent.change(input("Zerodha"), { target: { value: "lots" } });
    fireEvent.click(screen.getByText(/^Save /));
    expect(screen.getByRole("alert").textContent).toContain("Zerodha");
    expect(loadSavings().snapshots.some((s) => s.month === now)).toBe(false);
  });

  it("starts an FD at its calculated value, tagged", () => {
    routeFetch();
    stubLocation();
    saveHolding({
      name: "SBI FD",
      categoryId: "fd",
      fd: { deposit: 100000, start: `${shiftMonth(now, -12)}-01`, compounding: "quarterly", payout: "cumulative", autoRenew: true, rates: [{ from: `${shiftMonth(now, -12)}-01`, rate: 7, confirmed: true }] },
    });
    render(<UpdatePage />);
    expect(screen.getByText("calculated")).toBeTruthy();
    expect(Number(input("SBI FD").value.replace(/,/g, ""))).toBeGreaterThan(100000);
    fireEvent.change(input("SBI FD"), { target: { value: "1,07,000" } });
    expect(screen.queryByText("calculated")).toBeNull();
  });

  it("moves to earlier months but not past this one", () => {
    routeFetch();
    stubLocation(`?month=${prev}`);
    const { bank } = seed();
    render(<UpdatePage />);
    expect(input("HDFC savings").value).toBe("1,78,700");
    expect((screen.getByLabelText("Next month") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByLabelText("Next month"));
    expect((screen.getByLabelText("Next month") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Previous month"));
    fireEvent.click(screen.getByLabelText("Previous month"));
    expect(input("HDFC savings").value).toBe("0");
  });

  it("ignores a month that isn't one, and keeps the month in the address when stepping", () => {
    routeFetch();
    stubLocation("?month=2025-13");
    const replace = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    seed();
    render(<UpdatePage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).not.toContain("Invalid");
    expect(input("HDFC savings").value).toBe("1,78,700");
    fireEvent.click(screen.getByLabelText("Previous month"));
    expect(replace).toHaveBeenCalledWith(null, "", `?month=${prev}`);
  });

  it("keeps the inputs consecutive in tab order and offers another way to edit", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<UpdatePage />);
    const tabbable = Array.from(document.querySelectorAll("input, button:not([tabindex='-1']), select, a"));
    expect(tabbable.indexOf(input("Zerodha")) - tabbable.indexOf(input("HDFC savings"))).toBe(1);
    expect(screen.getByLabelText("Edit HDFC savings").getAttribute("tabindex")).toBe("-1");
    const between = screen.getByLabelText("Edit a holding");
    const editButton = screen.getByText("Edit") as HTMLButtonElement;
    expect(editButton.disabled).toBe(true);
    // Choosing only selects (arrow keys on a closed select fire change); the button opens the sheet.
    fireEvent.change(between, { target: { value: loadSavings().holdings[0].id } });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(editButton);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("clears the chosen holding when the sheet closes", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<UpdatePage />);
    const select = screen.getByLabelText("Edit a holding") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: loadSavings().holdings[0].id } });
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.click(screen.getByLabelText("Close Edit holding"));
    expect(select.value).toBe("");
    expect((screen.getByText("Edit") as HTMLButtonElement).disabled).toBe(true);
  });

  it("lists the holdings to edit by category, archived ones last", () => {
    routeFetch();
    stubLocation();
    seed();
    saveHolding({ name: "Old TD", categoryId: "other", archivedMonth: prev });
    saveHolding({ name: "Another bank", categoryId: "bank" });
    render(<UpdatePage />);
    const select = screen.getByLabelText("Edit a holding");
    expect(Array.from(select.querySelectorAll("optgroup")).map((g) => [g.label, Array.from(g.querySelectorAll("option")).map((o) => o.textContent)])).toEqual([
      ["Bank", ["HDFC savings", "Another bank"]],
      ["Shares", ["Zerodha"]],
      ["Archived", ["Old TD"]],
    ]);
  });

  it("shows an invalid field and leaves the total blank until it is fixed", () => {
    routeFetch();
    stubLocation();
    const { bank } = seed();
    render(<UpdatePage />);
    fireEvent.change(input("HDFC savings"), { target: { value: "" } });
    expect(screen.getByTestId(`change-${bank.id}`).textContent).toBe("enter an amount");
    expect(screen.getByTestId("month-total").textContent).toBe("—");
    fireEvent.change(input("HDFC savings"), { target: { value: "1,78,700" } });
    expect(screen.getByTestId("month-total").textContent).toBe("₹3,91,200");
  });

  it("blanks only the invalid field's category and the total", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<UpdatePage />);
    fireEvent.change(input("HDFC savings"), { target: { value: "" } });
    const bankHeading = within(screen.getByLabelText("Bank")).getByRole("heading");
    const sharesHeading = within(screen.getByLabelText("Shares")).getByRole("heading");
    expect(bankHeading.textContent).toContain("—");
    expect(sharesHeading.textContent).toContain("₹2,12,500");
    const side = within(screen.getByLabelText("Month total"));
    expect(side.getByText("Bank").nextSibling?.textContent).toBe("—");
    expect(side.getByText("Shares").nextSibling?.textContent).toBe("no change");
  });

  it("makes the category changes add up to the total change, archived holdings included", () => {
    routeFetch();
    stubLocation();
    seed();
    const old = saveHolding({ name: "Old TD", categoryId: "other", archivedMonth: prev });
    saveSnapshots(prev, { [old.id]: 10000 });
    render(<UpdatePage />);
    fireEvent.change(input("HDFC savings"), { target: { value: "1,88,700" } });
    const side = within(screen.getByLabelText("Month total"));
    expect(side.getByText("Bank").nextSibling?.textContent).toBe("▲ ₹10,000");
    expect(side.getByText("Other").nextSibling?.textContent).toBe("▼ ₹10,000");
    expect(screen.getByLabelText("Month total").textContent).toContain("no change");
  });

  it("compares with last month over holdings archived since", () => {
    routeFetch();
    stubLocation();
    seed();
    const old = saveHolding({ name: "Old TD", categoryId: "other", archivedMonth: prev });
    saveSnapshots(prev, { [old.id]: 10000 });
    render(<UpdatePage />);
    expect(screen.getByLabelText("Month total").textContent).toContain(`${shortMonth(prev)} ₹4,01,200`);
  });

  it("ignores a future month in the address", () => {
    routeFetch();
    stubLocation(`?month=${shiftMonth(now, 2)}`);
    render(<UpdatePage />);
    expect((screen.getByLabelText("Next month") as HTMLButtonElement).disabled).toBe(true);
  });

  it("adds a plain holding and an FD", () => {
    routeFetch();
    stubLocation();
    render(<UpdatePage />);
    expect(screen.getByText(/No holdings in/)).toBeTruthy();
    fireEvent.click(screen.getByText("+ Add holding"));
    fireEvent.click(screen.getByText("Save holding"));
    expect(screen.getByRole("alert").textContent).toContain("name");
    type("Name", "PPF");
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "pf-ppf" } });
    type("Rate (% a year, optional)", "abc");
    fireEvent.click(screen.getByText("Save holding"));
    expect(screen.getByRole("alert").textContent).toContain("rate");
    type("Rate (% a year, optional)", "7.1");
    fireEvent.click(screen.getByRole("switch", { name: /Tax-free/ }));
    fireEvent.click(screen.getByText("Save holding"));
    expect(loadSavings().holdings[0]).toMatchObject({ name: "PPF", categoryId: "pf-ppf", rate: 7.1, taxFree: true });
    expect(input("PPF")).toBeTruthy();

    fireEvent.click(screen.getByText("+ Add holding"));
    type("Name", "SBI FD");
    type("Bank or app (optional)", "SBI");
    fireEvent.click(screen.getByRole("switch", { name: "This is an FD" }));
    fireEvent.click(screen.getByText("Save holding"));
    expect(screen.getByRole("alert").textContent).toContain("deposit");
    type("Deposit (₹)", "3,00,000");
    type("Opening rate (% a year)", "x");
    fireEvent.click(screen.getByText("Save holding"));
    expect(screen.getByRole("alert").textContent).toContain("interest rate");
    type("Opening rate (% a year)", "7.1");
    type("Start date", "");
    fireEvent.click(screen.getByText("Save holding"));
    expect(screen.getByRole("alert").textContent).toContain("start date");
    type("Start date", "2026-01-15");
    type("Term in months (optional)", "1.5");
    fireEvent.click(screen.getByText("Save holding"));
    expect(screen.getByRole("alert").textContent).toContain("term");
    type("Term in months (optional)", "12");
    fireEvent.click(screen.getByText("Save holding"));
    const fd = loadSavings().holdings.find((h) => h.name === "SBI FD")!;
    expect(fd).toMatchObject({ bank: "SBI", categoryId: "fd" });
    expect(fd.fd).toEqual({
      deposit: 300000,
      start: "2026-01-15",
      termMonths: 12,
      compounding: "quarterly",
      payout: "cumulative",
      autoRenew: true,
      rates: [{ from: "2026-01-15", rate: 7.1, confirmed: true }],
    });
  });

  it("edits an FD, keeping its rate history, and can turn FD off", () => {
    routeFetch();
    stubLocation();
    saveHolding({
      name: "HDFC FD",
      categoryId: "fd",
      fd: {
        deposit: 200000,
        start: "2025-01-01",
        compounding: "monthly",
        payout: "monthly",
        autoRenew: false,
        rates: [
          { from: "2025-01-01", rate: 7, confirmed: false },
          { from: "2026-01-01", rate: 6.5, confirmed: true },
        ],
      },
    });
    render(<UpdatePage />);
    fireEvent.click(screen.getByLabelText("Edit HDFC FD"));
    expect(text("Deposit (₹)").value).toBe("2,00,000");
    type("Opening rate (% a year)", "7.25");
    type("Compounding", "yearly");
    type("Payout", "quarterly");
    fireEvent.click(screen.getByRole("switch", { name: "Auto-renew" }));
    fireEvent.click(screen.getByText("Save holding"));
    const fd = loadSavings().holdings[0].fd!;
    expect(fd.rates).toEqual([
      { from: "2025-01-01", rate: 7.25, confirmed: true },
      { from: "2026-01-01", rate: 6.5, confirmed: true },
    ]);
    expect(fd).toMatchObject({ compounding: "yearly", payout: "quarterly", autoRenew: true });

    fireEvent.click(screen.getByLabelText("Edit HDFC FD"));
    fireEvent.click(screen.getByRole("switch", { name: "This is an FD" }));
    fireEvent.click(screen.getByText("Save holding"));
    expect(loadSavings().holdings[0].fd).toBeUndefined();
  });

  it("archives a holding: it leaves this month and the note counts it", () => {
    routeFetch();
    stubLocation();
    const { bank } = seed();
    render(<UpdatePage />);
    fireEvent.click(screen.getByLabelText("Edit HDFC savings"));
    fireEvent.click(screen.getByText("Archive"));
    expect(loadSavings().holdings.find((h) => h.id === bank.id)?.archivedMonth).toBe(now);
    // It still counts this month and keeps its history.
    expect(loadSavings().snapshots.some((s) => s.holdingId === bank.id)).toBe(true);
  });

  it("hides a holding archived before the month and says so", () => {
    routeFetch();
    stubLocation();
    const h = saveHolding({ name: "Old TD", categoryId: "other", archivedMonth: prev });
    saveSnapshots(prev, { [h.id]: 5000 });
    render(<UpdatePage />);
    expect(screen.queryByLabelText("Old TD value")).toBeNull();
    expect(screen.getByText(/1 archived holding is hidden/)).toBeTruthy();
  });

  it("deletes a holding only after confirming, with its snapshots", () => {
    routeFetch();
    stubLocation();
    const { bank } = seed();
    render(<UpdatePage />);
    fireEvent.click(screen.getByLabelText("Edit HDFC savings"));
    fireEvent.click(screen.getByText("Delete…"));
    fireEvent.click(screen.getByText("Keep it"));
    expect(loadSavings().holdings).toHaveLength(2);
    fireEvent.click(screen.getByText("Delete…"));
    expect(screen.getByText(/can't be undone/)).toBeTruthy();
    fireEvent.click(screen.getByText("Delete for good"));
    const doc = loadSavings();
    expect(doc.holdings.map((h) => h.name)).toEqual(["Zerodha"]);
    expect(doc.snapshots.some((s) => s.holdingId === bank.id)).toBe(false);
  });

  it("adds, renames, reorders and removes categories, refusing one that has holdings", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<UpdatePage />);
    fireEvent.click(screen.getByText("+ Add category"));
    const sheet = within(screen.getByRole("dialog"));
    fireEvent.click(sheet.getByText("Add"));
    expect(sheet.getByRole("alert").textContent).toContain("name");
    fireEvent.change(sheet.getByLabelText("New category name"), { target: { value: "bank" } });
    fireEvent.click(sheet.getByText("Add"));
    expect(sheet.getByRole("alert").textContent).toContain("already");
    fireEvent.change(sheet.getByLabelText("New category name"), { target: { value: "Crypto" } });
    fireEvent.click(sheet.getByText("Add"));
    const custom = loadSavings().categories.find((c) => c.name === "Crypto")!;
    expect(custom.order).toBe(7);

    fireEvent.click(sheet.getByLabelText("Remove Bank"));
    expect(sheet.getByRole("alert").textContent).toContain("still has 1 holding");
    fireEvent.click(sheet.getByLabelText("Remove Gold"));
    expect(sheet.getByRole("alert").textContent).toContain("built-in");
    fireEvent.click(sheet.getByLabelText("Remove Crypto"));
    expect(loadSavings().categories.some((c) => c.name === "Crypto")).toBe(false);
    expect(sheet.queryByRole("alert")).toBeNull();

    fireEvent.change(sheet.getByLabelText("Name of Gold"), { target: { value: "Gold & silver" } });
    fireEvent.blur(sheet.getByLabelText("Name of Gold"));
    expect(loadSavings().categories.find((c) => c.id === "gold")?.name).toBe("Gold & silver");
    fireEvent.change(sheet.getByLabelText("Name of Other"), { target: { value: "  " } });
    fireEvent.blur(sheet.getByLabelText("Name of Other"));
    expect(loadSavings().categories.find((c) => c.id === "other")?.name).toBe("Other");
    expect(text("Name of Other").value).toBe("Other");
    fireEvent.change(sheet.getByLabelText("Name of Other"), { target: { value: "shares" } });
    fireEvent.blur(sheet.getByLabelText("Name of Other"));
    expect(sheet.getByRole("alert").textContent).toContain("already");
    expect(text("Name of Other").value).toBe("Other");
    fireEvent.change(sheet.getByLabelText("Name of Other"), { target: { value: "Other" } });
    fireEvent.blur(sheet.getByLabelText("Name of Other"));
    fireEvent.change(sheet.getByLabelText("Name of Shares"), { target: { value: "Stocks" } });
    sheet.getByLabelText("Name of Shares").focus();
    fireEvent.keyDown(sheet.getByLabelText("Name of Shares"), { key: "Enter" });
    expect(loadSavings().categories.find((c) => c.id === "shares")?.name).toBe("Stocks");

    fireEvent.click(sheet.getByLabelText("Move Stocks up"));
    const order = loadSavings().categories.map((c) => c.id);
    expect(order.indexOf("shares")).toBeLessThan(order.indexOf("bank"));
    fireEvent.click(sheet.getByLabelText("Move Stocks down"));
    expect(loadSavings().categories.map((c) => c.id).indexOf("bank")).toBeLessThan(loadSavings().categories.map((c) => c.id).indexOf("shares"));

    fireEvent.change(sheet.getByLabelText("Name of Bank"), { target: { value: "Banks" } });
    fireEvent.keyDown(sheet.getByLabelText("Name of Bank"), { key: "Escape" });
    expect(loadSavings().categories.find((c) => c.id === "bank")?.name).toBe("Banks");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("defaults a new holding's category, and shows a lost category as Other", () => {
    routeFetch();
    stubLocation();
    saveHolding({ name: "Lost", categoryId: "gone" });
    render(<UpdatePage />);
    fireEvent.click(screen.getByText("+ Add holding"));
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("bank");
    fireEvent.click(screen.getByRole("switch", { name: "This is an FD" }));
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("fd");
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "gold" } });
    fireEvent.click(screen.getByRole("switch", { name: "This is an FD" }));
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("gold");
    fireEvent.click(screen.getByLabelText("Close Add holding"));
    fireEvent.click(screen.getByLabelText("Edit Lost"));
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("other");
    fireEvent.click(screen.getByText("Save holding"));
    expect(loadSavings().holdings[0].categoryId).toBe("other");
  });

  it("marks a changed opening rate confirmed and drops rates that now start before the FD", () => {
    routeFetch();
    stubLocation();
    saveHolding({
      name: "FD",
      categoryId: "fd",
      fd: {
        deposit: 1000,
        start: "2025-01-01",
        compounding: "quarterly",
        payout: "cumulative",
        autoRenew: true,
        rates: [
          { from: "2025-01-01", rate: 7, confirmed: false },
          { from: "2025-06-01", rate: 6, confirmed: false },
        ],
      },
    });
    render(<UpdatePage />);
    fireEvent.click(screen.getByLabelText("Edit FD"));
    fireEvent.click(screen.getByText("Save holding"));
    expect(loadSavings().holdings[0].fd!.rates[0].confirmed).toBe(false);
    fireEvent.click(screen.getByLabelText("Edit FD"));
    type("Opening rate (% a year)", "7.5");
    type("Start date", "2025-09-01");
    fireEvent.click(screen.getByText("Save holding"));
    expect(loadSavings().holdings[0].fd!.rates).toEqual([{ from: "2025-09-01", rate: 7.5, confirmed: true }]);
  });

  it("asks to confirm a renewed FD's rate for this month", () => {
    routeFetch();
    stubLocation();
    const start = addMonths(getTodayDate(), -12);
    saveHolding({ name: "SBI FD", categoryId: "fd", fd: { deposit: 321560, start, termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: true, rates: [{ from: start, rate: 7, confirmed: true }] } });
    render(<UpdatePage />);
    fireEvent.click(within(screen.getByRole("group", { name: "SBI FD renewal" })).getByText("Yes"));
    expect(screen.queryByRole("group", { name: "SBI FD renewal" })).toBeNull();
  });
});
