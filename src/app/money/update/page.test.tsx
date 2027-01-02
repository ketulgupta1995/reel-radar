// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { SALARY_BANK, TODAY, card, endPage, openPage, seedMoney } from "@/test/moneyPage";
import { bank, upi, val } from "@/test/money";
import type { Holding } from "@/lib/money/savings";
import CatchUpPage from "../catch-up/page";
import CheckInPage from "../check-in/page";
import UpdatePage from "./page";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/money/update", redirect }));
afterEach(endPage);

const fund: Holding = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
const held = (month: string) => ({ id: `fund:${month}`, holdingId: "fund", month, value: 1000, updatedAt: 1 });
const to = (region: string | RegExp, link: string) => card(region).getByRole("link", { name: link }).getAttribute("href");

it("starts with the statement, and says how far it reaches", () => {
  seedMoney({ txns: [upi("2026-12-14", "Cafe", 950)] });
  const { unmount } = openPage(<UpdatePage />);
  expect(card("Bank statement").getByText("Statement is up to 14 December")).toBeTruthy();
  expect(to("Bank statement", "Import the rest")).toBe("/money/import");
  expect(card("No statement at hand?").getByText("Type your bank balance instead. It was last typed today at 9:00 AM")).toBeTruthy();
  expect(to("No statement at hand?", "Type the balance")).toBe("/money/balance");
  expect(screen.queryByRole("region", { name: "Funds and other accounts" })).toBeNull(); // none to type
  unmount();
  localStorage.clear();
  seedMoney({ savings: { holdings: [] } });
  openPage(<UpdatePage />);
  expect(to("Bank statement", "Import a statement")).toBe("/money/import");
  expect(to("No statement at hand?", "Pick your account")).toBe("/money/balance");
});

it("asks for funds and other accounts once a month", () => {
  seedMoney({ savings: { holdings: [SALARY_BANK, fund], snapshots: [held("2026-11")] } });
  const { unmount } = openPage(<UpdatePage />);
  expect(card("Funds and other accounts").getByText("Once a month. December is still to record")).toBeTruthy();
  expect(to("Funds and other accounts", "Record December")).toBe("/money/savings/update");
  unmount();
  localStorage.clear();
  seedMoney({ savings: { holdings: [SALARY_BANK, fund], snapshots: [held("2026-12")] } });
  openPage(<UpdatePage />);
  expect(card("Funds and other accounts").getByText("Done for December. Next on 1 January")).toBeTruthy();
  expect(to("Funds and other accounts", "Change December’s amounts")).toBe("/money/savings/update");
});

it("asks only what is missing: names, money with no record and the payday", () => {
  seedMoney({ txns: [upi("2026-12-14", "Odd Name", 100, { category: "other" })], savings: { holdings: [bank([["2026-12-10", 30000], [TODAY, 25000]])] } });
  const { unmount } = openPage(<UpdatePage />);
  expect(to("1 name without a category", "Sort it")).toBe("/money/sort");
  expect(to("₹4,900 isn’t recorded", "Say where it went")).toBe("/money/balance");
  unmount();
  localStorage.clear();
  seedMoney({ values: [val("setup:money", 1)], savings: { holdings: [bank([["2026-12-10", 30000], [TODAY, 31000]])] } });
  openPage(<UpdatePage />);
  expect(to("₹1,000 more than expected", "Look")).toBe("/money/balance");
  expect(to("When does your salary come?", "Set the day")).toBe("/money/plan");
});

it("takes the place of the check-in and catch up pages", () => {
  CheckInPage();
  CatchUpPage();
  expect(redirect.mock.calls).toEqual([["/money/update"], ["/money/update"]]);
});
