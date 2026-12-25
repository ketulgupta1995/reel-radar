// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { TODAY, button, card, endPage, meera, openPage, savedSavings, savedTxns, seedMoney } from "@/test/moneyPage";
import { bank, upi, val } from "@/test/money";
import CatchUpPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/catch-up" }));
afterEach(endPage);

it("lists what keeps the numbers right, each with its button", () => {
  seedMoney({ people: [meera], txns: [upi("2026-12-14", "Bus", 950, { personId: "meera", category: "transport" }), upi("2026-12-14", "Odd Name", 100, { category: "other" })], savings: { holdings: [bank([["2026-12-10", 30000]])] } });
  openPage(<CatchUpPage />);
  expect(card("Check your balance").getByText(/It should be about ₹[\d,]+\./)).toBeTruthy();
  expect(screen.getByText("You owe Meera ₹950").closest("a")!.getAttribute("href")).toBe("/money/family#meera");
  expect(screen.getByText("1 payee to sort")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Sort" }).getAttribute("href")).toBe("/money/sort");
  expect(screen.getAllByRole("link", { name: "Import" }).length).toBeGreaterThan(0);
  fireEvent.click(button("I’ve paid"));
  expect(savedTxns().find((t) => t.kind === "settlement")).toMatchObject({ amount: 950, personId: "meera" });
  expect(screen.getByText("Saved: you paid Meera ₹950.")).toBeTruthy();
  fireEvent.click(button("Undo"));
  expect(savedTxns().some((t) => t.kind === "settlement")).toBe(false);
  fireEvent.change(screen.getByLabelText("What does your bank app say now?"), { target: { value: "25000" } });
  fireEvent.click(button("Save"));
  expect(savedSavings().holdings[0].balances!.at(-1)!.value).toBe(25000);
  expect(screen.getByText(/isn’t recorded$/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Find it" })).toBeTruthy();
});

it("points out money that came in unrecorded, a missing payday and a balance never typed", () => {
  seedMoney({ values: [val("setup:money", 1)], savings: { holdings: [bank([["2026-12-10", 30000], [TODAY, 31000]])] } });
  const { unmount } = openPage(<CatchUpPage />);
  expect(screen.getByText("₹1,000 more than expected")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Set it" }).getAttribute("href")).toBe("/money/settings");
  unmount();
  seedMoney({ savings: { holdings: [bank([])] } });
  openPage(<CatchUpPage />);
  expect(card("Check your balance").getByRole("link", { name: "Type it" }).getAttribute("href")).toBe("/money/balance");
});

it("says when there is nothing left", () => {
  seedMoney();
  openPage(<CatchUpPage />);
  expect(card("All done").getByText("All caught up.")).toBeTruthy();
});
