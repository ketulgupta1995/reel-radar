// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { VALUES, button, card, endPage, openPage, savedSavings, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { at, bank, pay, upi, val } from "@/test/money";
import type { Holding, Snapshot } from "@/lib/money/savings";
import CheckInPage from "./page";

const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/money/check-in", useRouter: () => ({ push }) }));
beforeEach(() => push.mockReset());
afterEach(endPage);

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const NOW = "What does your main bank show now?";
const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const of = (id: string, name: string, categoryId: string): Holding => ({ id, name, categoryId, updatedAt: 1 });
const alert = () => screen.getByRole("alert").textContent;

describe("the weekly check-in", () => {
  const week = (extra = {}) => seedMoney({ txns: [upi("2026-12-21", "Cafe", 2000)], savings: { holdings: [bank([["2026-12-20", 80000]])] }, ...extra });

  it("takes one number, says what left the bank, and asks where the rest went", () => {
    week();
    openPage(<CheckInPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Check-in");
    expect(screen.getByText(/^Last Sunday it was ₹80,000\. The whole balance/)).toBeTruthy();
    fireEvent.click(button("Done for this week"));
    expect(alert()).toBe("Type your main bank balance first, like 80,300.");
    type(NOW, "lots");
    expect(screen.queryByText(/first, like/)).toBeNull();
    expect(screen.getByText("Type the amount, like 80,300.")).toBeTruthy();
    type(NOW, "70,000");
    const happened = card("What happened this week");
    expect(happened.getByText("Payments and bills you recorded").parentElement!.textContent).toContain("₹2,000");
    expect(happened.getByText("Not recorded").parentElement!.textContent).toContain("₹8,000");
    expect(happened.getByText("Left the bank in all").parentElement!.textContent).toContain("₹10,000");
    const where = card("Where did the ₹8,000 go?");
    expect(where.getByRole("link", { name: "Or import a statement to find it" })).toBeTruthy();
    fireEvent.click(where.getByRole("button", { name: "Family home" }));
    fireEvent.click(button("Done for this week"));
    expect(savedSavings().holdings[0].balances!.at(-1)).toEqual({ at: at("2026-12-24", "12:00"), value: 70000 });
    expect(savedTxns().find((t) => t.payee !== "Cafe")).toMatchObject({ amount: 8000, home: true, unknown: true });
    expect(push).toHaveBeenCalledWith("/money");
  });

  it("can leave it as not recorded, or call it savings", () => {
    week();
    const { unmount } = openPage(<CheckInPage />);
    type(NOW, "70,000");
    fireEvent.click(button("Done for this week"));
    expect(savedTxns()).toHaveLength(1);
    unmount();
    localStorage.clear();
    week();
    openPage(<CheckInPage />);
    type(NOW, "70,000");
    fireEvent.click(button("I moved it to savings"));
    expect(screen.getByText(/Savings don’t count as spent/)).toBeTruthy();
    fireEvent.click(button("Done for this week"));
    expect(savedTxns().find((t) => t.payee !== "Cafe")).toMatchObject({ amount: 8000, kind: "transfer", saved: true });
  });

  it("says when more is there than expected, and notices the salary", () => {
    week();
    const { unmount } = openPage(<CheckInPage />);
    type(NOW, "78,500");
    expect(screen.getByText(/^₹500 more is there than expected/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Where did/ })).toBeNull();
    unmount();
    localStorage.clear();
    seedMoney({ today: "2026-12-03", values: VALUES.filter((v) => v.key !== "salary:2026-12"), savings: { holdings: [bank([["2026-11-29", 5000]])] } });
    openPage(<CheckInPage />);
    type(NOW, "1,20,000");
    expect(screen.getByText(/It looks like your salary has come/)).toBeTruthy();
    expect(card("What happened this week").getByText("Came in").parentElement!.textContent).toContain("₹1,20,000");
    fireEvent.click(button("Done for this week"));
    expect(savedValue("salary:2026-12")).toBe(120000);
  });

  it("knows a sweep-in FD, a longer gap, and a first balance", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-05", 80000]], { everyday: 25000 })] } });
    const { unmount } = openPage(<CheckInPage />);
    expect(screen.getByText("On 5 December it was ₹80,000. Include the sweep-in FD, as your bank app does.")).toBeTruthy();
    type(NOW, "79,950");
    expect(card("Since 5 December").getByText("Left the bank in all")).toBeTruthy();
    unmount();
    localStorage.clear();
    seedMoney({ savings: { holdings: [bank([])] } });
    openPage(<CheckInPage />);
    expect(screen.getByText(/^Your first one\./)).toBeTruthy();
    type(NOW, "50000");
    expect(screen.queryByRole("region", { name: /happened/ })).toBeNull();
    fireEvent.click(button("Done for this week"));
    expect(savedSavings().holdings[0].balances).toHaveLength(1);
  });

  it("asks which account it is when none is picked", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<CheckInPage />);
    expect(screen.getByRole("link", { name: "Pick the account you spend from" })).toBeTruthy();
  });
});

describe("the first check-in of a month", () => {
  const holdings = [bank([["2026-12-27", 60000]]), of("second", "City savings", "bank"), of("fund", "Index fund", "mutual-funds"), of("gold", "Gold coins", "gold")];
  const snapshots = [snap("second", "2026-12", 100000), snap("fund", "2026-12", 50000)];
  const values = [val("setup:money", 1), val("income", 120000), val("salaryDay", 1), val("salary:2026-12", 120000), val("salary:2027-01", 120000), val("goal", 60000)];
  const january = (more = {}) => seedMoney({ today: "2027-01-03", values, txns: [pay("2026-12-10", "Shop", 40000)], savings: { holdings, snapshots }, ...more });

  it("takes every account, what was put in, and shows how the month went", () => {
    january();
    openPage(<CheckInPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("January check-in");
    type("Salary bank, main bank", "1,30,000");
    const rest = card("The rest");
    expect(rest.getAllByText("Same as last month")).toHaveLength(2);
    expect(rest.getByText("First time")).toBeTruthy();
    type("City savings", "1,40,000");
    expect(rest.getByText("Was ₹1,00,000")).toBeTruthy();
    // A bank account's change came from the main bank unless you say otherwise.
    expect((screen.getByLabelText("How much of that did you put in?") as HTMLInputElement).value).toBe("40,000");
    type("Index fund", "45,000");
    expect(rest.getByText("Leave it blank if only the price moved.")).toBeTruthy();
    expect((screen.getByLabelText("How much of that did you take out?") as HTMLInputElement).value).toBe("");
    type("Gold coins", "30,000"); // the first time, so nothing to ask
    expect(screen.getAllByLabelText(/How much of that/)).toHaveLength(2);
    // 60,000 + 1,20,000 of salary - 40,000 moved = 1,40,000, and 1,30,000 is there
    expect(card("Where did the ₹10,000 go?")).toBeTruthy();
    const december = card("Your December");
    expect(december.getByText("Goal met")).toBeTruthy();
    expect(december.getByText("Saved").parentElement!.textContent).toMatch(/^Saved₹\d/);
    fireEvent.click(button("Save January"));
    expect(savedSavings().snapshots).toEqual(expect.arrayContaining([expect.objectContaining({ id: "second:2027-01", value: 140000 }), expect.objectContaining({ id: "fund:2027-01", value: 45000 }), expect.objectContaining({ id: "gold:2027-01", value: 30000 }), expect.objectContaining({ id: "bank-1:2027-01", value: 130000 })]));
    expect(savedValue("moved:second:2027-01")).toBe(40000);
    expect(savedValue("moved:fund:2027-01")).toBeUndefined();
    expect(push).toHaveBeenCalledWith("/money");
  });

  it("names the account whose amount can’t be read, and a goal that was missed", () => {
    january({ txns: [pay("2026-12-10", "Shop", 75000)] });
    openPage(<CheckInPage />);
    type("Salary bank, main bank", "1,80,000");
    expect(card("Your December").getByText("₹15,000 under your goal")).toBeTruthy();
    type("Index fund", "x");
    fireEvent.click(button("Save January"));
    expect(alert()).toBe("Index fund: type an amount, like 3,90,000.");
    type("Index fund", "55,000");
    type("How much of that did you put in?", "y");
    fireEvent.click(button("Save January"));
    expect(alert()).toBe("Index fund: type an amount, like 3,90,000.");
    type("How much of that did you put in?", "5,000");
    type("Gold coins", "0");
    fireEvent.click(button("Save January"));
    expect(savedValue("moved:fund:2027-01")).toBe(5000);
  });

  it("asks about an FD that renewed", () => {
    const fd: Holding = { ...of("fd1", "City FD", "fd"), fd: { deposit: 100000, start: "2026-01-02", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: true, rates: [{ from: "2026-01-02", rate: 7, confirmed: true }] } };
    january({ savings: { holdings: [...holdings, fd], snapshots } });
    openPage(<CheckInPage />);
    fireEvent.click(button("Yes, 7%"));
    expect(savedSavings().holdings.find((h) => h.id === "fd1")!.fd!.rates.at(-1)).toMatchObject({ from: "2027-01-02", rate: 7, confirmed: true });
  });
});
