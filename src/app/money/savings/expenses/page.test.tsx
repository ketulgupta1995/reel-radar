// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import { big } from "@/test/money";
import type { BigExpense } from "@/lib/money/savings";
import BigExpensesPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/expenses" }));
afterEach(endPage);

const seed = (...expenses: BigExpense[]) => seedMoney({ savings: { holdings: [SALARY_BANK], expenses } });
const rows = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent);
type Box = ReturnType<typeof within>;
const set = (s: Box, label: string, value: string) => fireEvent.change(s.getByLabelText(label), { target: { value } });

it("lists what is kept for each", () => {
  seed(big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12", note: "Goa" }), big("Insurance", 24000, "2027-02", { yearly: true, kept: 24000, keptMonth: "2026-12" }), big("Tyres", 9000, "2026-11"));
  openPage(<BigExpensesPage />);
  expect(screen.getByText("₹93,000 in the next 12 months")).toBeTruthy();
  expect(screen.getByText("₹34,000")).toBeTruthy();
  const list = rows("Coming up");
  expect(list[0]).toContain("Was due in November");
  expect(list[1]).toBe("InsuranceFebruary, every year₹24,000 of ₹24,000. ReadyEditPaid");
  expect(list[2]).toBe("TripMayGoa₹10,000 of ₹60,000. Keep ₹10,000 a monthEditPaid");
});

it("marks one paid, adds next year's, and takes it back", () => {
  seed(big("Insurance", 24000, "2026-12", { yearly: true, kept: 24000, keptMonth: "2026-12" }));
  openPage(<BigExpensesPage />);
  fireEvent.click(button("Insurance is paid"));
  expect(rows("Paid")).toEqual(["Insurance24 Dec 2026, added again for 2027₹24,000Undo"]);
  expect(savedSavings().expenses.map((e) => e.due)).toEqual(["2026-12", "2027-12"]);
  fireEvent.click(button("Insurance isn’t paid"));
  expect(savedSavings().expenses).toMatchObject([{ due: "2026-12" }]);
  expect(savedSavings().expenses[0].paidOn).toBeUndefined();
});

describe("the form", () => {
  it("checks each box, says what it costs a month, and adds", () => {
    seed();
    openPage(<BigExpensesPage />);
    const s = card("Add a big expense");
    const says = (words: RegExp) => { fireEvent.click(s.getByRole("button", { name: "Add" })); expect(s.getByRole("alert").textContent).toMatch(words); };
    says(/what it’s for/);
    set(s, "What for", "Sofa");
    says(/Type the amount/);
    set(s, "Amount", "40,000");
    set(s, "Needed by", "");
    says(/Pick the month/);
    set(s, "Needed by", "2027-04");
    set(s, "Kept already", "x");
    says(/kept already/);
    set(s, "Kept already", "");
    expect(s.getByText("That’s ₹10,000 a month until April. Daily spending would drop to ₹1,10,000.")).toBeTruthy();
    set(s, "Amount", "8,00,000");
    expect(s.getByText(/Daily spending would be ₹80,000 short/)).toBeTruthy();
    set(s, "Amount", "40,000");
    fireEvent.click(s.getByRole("button", { name: "Every year" }));
    fireEvent.click(s.getByRole("button", { name: "Add" }));
    expect(savedSavings().expenses).toMatchObject([{ name: "Sofa", amount: 40000, due: "2027-04", yearly: true, kept: 0, keptMonth: "2026-12" }]);
    expect((s.getByLabelText("What for") as HTMLInputElement).value).toBe("");
  });

  it("changes one without touching what is kept, corrects it, and deletes", () => {
    seed(big("Trip", 60000, "2028-05", { kept: 10000, keptMonth: "2026-11" }));
    openPage(<BigExpensesPage />);
    const open = () => { fireEvent.click(button("Edit Trip")); return within(screen.getByRole("dialog", { name: "Trip" })); };
    let s = open();
    expect(s.getByText(/until May 2028\. Daily spending would be/)).toBeTruthy();
    set(s, "Amount", "70,000");
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedSavings().expenses[0]).toMatchObject({ amount: 70000, kept: 10000, keptMonth: "2026-11" });
    s = open();
    set(s, "Kept already", "30,000");
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedSavings().expenses[0]).toMatchObject({ kept: 30000, keptMonth: "2026-12" });
    s = open();
    fireEvent.click(s.getByRole("button", { name: "Delete" }));
    fireEvent.click(s.getByRole("button", { name: "Delete it" }));
    expect(savedSavings().expenses).toEqual([]);
    expect(card("Coming up").getByText(/Nothing coming up/)).toBeTruthy();
  });
});

it("shows a deposit that ends as money coming in", () => {
  seedMoney({ savings: { holdings: [{ id: "fd1", name: "City FD", categoryId: "fd", updatedAt: 1, fd: { deposit: 100000, start: "2026-02-10", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }] } }], expenses: [big("Old", 100, "2026-02", { paidOn: "2026-02-03" })] } });
  openPage(<BigExpensesPage />);
  expect(rows("Money coming in")[0]).toMatch(/^City FD ends10 Feb 2027\+₹1,07,/);
  fireEvent.click(card("Paid").getByRole("button", { name: "Old" }));
  expect(screen.getByRole("dialog", { name: "Old" })).toBeTruthy();
});
