// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { within } from "@testing-library/react";
import { screen } from "@testing-library/react";
import { endPage, meera, openPage, seedMoney } from "@/test/moneyPage";
import { big, bill, pay, upi } from "@/test/money";
import MorePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/more" }));
afterEach(endPage);

const links = () => within(screen.getByRole("navigation", { name: "More of Money" })).getAllByRole("link").map((a) => [a.getAttribute("href"), (a.closest("li") ?? a).textContent]);

it("lists the other pages, each with where it stands", () => {
  seedMoney({
    people: [meera],
    txns: [upi("2026-12-23", "Cafe", 10), upi("2026-12-14", "Bus", 950, { personId: "meera" }), pay("2026-12-02", "Rent", 22000, { category: "bills" })],
    savings: { recurring: [bill("Rent", 22000, 2), bill("Internet", 1000, 27)], expenses: [big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" })] },
  });
  openPage(<MorePage />);
  expect(links()).toEqual([
    ["/money/update", "Update your moneyStatement is up to 23 December"],
    ["/money/plan", "Your planTarget, salary, monthly saving"],
    ["/money/payments", "PaymentsSearch every month"],
    ["/money/bills", "Bills and SIPs1 still to pay"],
    ["/money/savings/expenses", "Big expenses₹20,000 kept so far"],
    ["/money/accounts", "AccountsBalances, FDs, funds and cash"],
    ["/money/family", "Family₹22,000 spent in December"],
    ["/money/suggestions", "Suggestions1 worth doing"],
    ["/money/settings", "SettingsLimits, tax, names, reminders, backup"],
  ]);
  expect(screen.getAllByRole("link", { name: "More" }).some((a) => a.getAttribute("aria-current") === "page")).toBe(true);
});

it("says what each is for before there is anything", () => {
  seedMoney();
  openPage(<MorePage />);
  expect(links().map(([, t]) => t)).toEqual(expect.arrayContaining(["Bills and SIPsRent, subscriptions and SIPs", "Big expensesInsurance, a trip, a new phone"]));
  expect(links().some(([h]) => h === "/money/family")).toBe(false);
});
