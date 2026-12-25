// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { TODAY, VALUES, button, card, endPage, meera, openPage, savedTxns, seedMoney } from "@/test/moneyPage";
import { bank, big, bill, pay, upi, val } from "@/test/money";
import { CASH_ID } from "@/lib/savings";
import WorkedPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/worked" }));
afterEach(endPage);

it("lists what is taken off, how old the balance is, and why your limit differs", () => {
  const power = (m: string, n: number) => upi(`${m}-20`, "Power Board", n, { category: "bills" });
  seedMoney({
    people: [meera],
    values: [...VALUES, val("limit:total", 20000)],
    txns: [upi("2026-12-22", "Cafe", 500), pay("2026-12-23", "Tea", 100, { source: "cash" }), upi("2026-12-14", "Bus", 950, { personId: "meera" }), power("2026-09", 1000), power("2026-10", 1500), power("2026-11", 1250)],
    savings: { holdings: [bank([["2026-12-21", 60000]]), { id: CASH_ID, name: "Cash", categoryId: "bank", spend: "cash", balances: [{ at: new Date("2026-12-20T10:00").getTime(), value: 2500 }], updatedAt: 1 }], recurring: [bill("Power", 1200, 27, { match: "Power Board" })], expenses: [big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" })] },
  });
  openPage(<WorkedPage />);
  const sum = card("Your bank");
  expect(sum.getByText("Bank ₹59,500, cash ₹2,400")).toBeTruthy();
  expect(sum.getByText("− ₹1,250")).toBeTruthy(); // the average of the last three bills
  expect(sum.getByText("Meera ₹950")).toBeTruthy();
  expect(sum.getByText("Everything kept so far, not only this month’s share")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("How ₹17,200 is worked out");
  const sure = card("How sure is this?");
  expect(sure.getByText(/typed in on 21 Dec at 9:00 AM: ₹60,000\. What’s recorded since then took off ₹500\. Cash was counted on 20 Dec at 10:00 AM\. Power is a guess/)).toBeTruthy();
  expect(card("Which one decides").getByText("your own limit")).toBeTruthy();
  const limit = card("Your limit");
  expect(limit.getByText("1 Dec to 31 Dec, payday to payday")).toBeTruthy();
  expect(limit.getByText("Bills ₹0, everyday ₹1,550")).toBeTruthy();
  expect(limit.getByText("Left of your limit")).toBeTruthy();
});

it("says when money is short, over the limit, or there is no balance", () => {
  seedMoney({ values: [...VALUES, val("limit:total", 100)], txns: [upi("2026-12-22", "Cafe", 500)], savings: { holdings: [bank([[TODAY, 500]])], recurring: [bill("Rent", 900, 26)] } });
  const { unmount } = openPage(<WorkedPage />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("How ₹400 short is worked out");
  expect(card("Your limit").getByText("Over your limit by").parentElement!.textContent).toBe("Over your limit by₹1,300");
  expect(card("Your bank").getByText("Your bank is short by")).toBeTruthy();
  expect(card("How sure is this?").getByText(/The bills have fixed amounts/)).toBeTruthy();
  unmount();
  seedMoney({ savings: { holdings: [] } });
  openPage(<WorkedPage />);
  expect(screen.getByRole("link", { name: "Type your balance" })).toBeTruthy();
});

it("explains a guess, and counts a payment left out of the limit again", () => {
  seedMoney({ values: [...VALUES, val("limit:total", 50000)], txns: [upi("2026-12-12", "Croma", 9000, { offLimit: true, oneOff: true })], savings: { holdings: [] } });
  openPage(<WorkedPage />);
  expect(card("Why “about”?").getByText(/What’s recorded stops at 12 Dec/)).toBeTruthy();
  fireEvent.click(button("Count Croma"));
  expect(savedTxns()[0].offLimit).toBeUndefined();
  expect(card("Your limit").getByText(/one-offs ₹9,000/)).toBeTruthy();
});
