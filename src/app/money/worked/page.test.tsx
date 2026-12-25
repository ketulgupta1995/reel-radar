// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { TODAY, VALUES, card, endPage, meera, openPage, seedMoney } from "@/test/moneyPage";
import { bank, big, bill, pay, upi, val } from "@/test/money";
import { CASH_ID } from "@/lib/money/savings";
import WorkedPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/worked" }));
afterEach(endPage);

it("lists the plan and the bank line by line, and which one decides", () => {
  const power = (m: string, n: number) => upi(`${m}-20`, "Power Board", n, { category: "bills" });
  seedMoney({
    people: [meera],
    values: [...VALUES, val("goal", 100000)],
    txns: [upi("2026-12-22", "Cafe", 500), pay("2026-12-23", "Tea", 100, { source: "cash" }), upi("2026-12-14", "Bus", 950, { category: "transport", home: true, member: "meera" }), power("2026-09", 1000), power("2026-10", 1500), power("2026-11", 1250)],
    savings: { holdings: [bank([["2026-12-21", 60000]]), { id: CASH_ID, name: "Cash", categoryId: "bank", spend: "cash", balances: [{ at: new Date("2026-12-20T10:00").getTime(), value: 2500 }], updatedAt: 1 }], recurring: [bill("Power", 1200, 27, { match: "Power Board" })], expenses: [big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" })] },
  });
  openPage(<WorkedPage />);
  const sum = card("Your bank");
  expect(sum.getByText("Bank ₹59,500, cash ₹2,400")).toBeTruthy();
  expect(sum.getByText("− ₹1,250")).toBeTruthy(); // the average of the last three bills
  expect(sum.queryByText(/Meera/)).toBeNull(); // nobody is owed anything
  expect(sum.getByText("Everything kept so far, not only this month’s share")).toBeTruthy();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("How ₹17,200 is worked out"); // 20,000 - 600 - 950 - 1,250
  expect(card("How sure is this?").getByText(/typed in on 21 Dec at 9:00 AM: ₹60,000\. What’s recorded since then took off ₹500\. Cash was counted on 20 Dec at 10:00 AM\. Power is a guess/)).toBeTruthy();
  expect(card("Which one decides").getByText("your plan for December")).toBeTruthy();
  const plan = card("Your plan for December");
  expect(plan.getByText("− ₹1,00,000")).toBeTruthy();
  expect(plan.getByText("Spent on the family").closest("li")!.textContent).toContain("− ₹950");
  expect(plan.getByText("Spent on you").closest("li")!.textContent).toContain("− ₹600");
  expect(plan.getByText("Bills still to come")).toBeTruthy();
  expect(plan.getByText("Left to spend").parentElement!.textContent).toBe("Left to spend₹17,200");
});

it("leaves the sweep-in FD out, and lets it hold what is kept", () => {
  seedMoney({ savings: { holdings: [bank([[TODAY, 200000]], { everyday: 25000 })], expenses: [big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" })] } });
  openPage(<WorkedPage />);
  expect(card("Your bank").getByText("− ₹1,75,000")).toBeTruthy();
  expect(card("Your bank").getByText("The sweep-in FD holds it")).toBeTruthy();
  expect(card("Your bank").getByText("Your bank could cover").parentElement!.textContent).toBe("Your bank could cover₹25,000");
  expect(card("No plan yet").getByRole("link", { name: "Set them" }).getAttribute("href")).toBe("/money/settings");
});

it("counts what nobody recorded, by a spending limit when there is no goal", () => {
  seedMoney({ values: [...VALUES, val("limit:total", 20000)], savings: { holdings: [bank([["2026-12-13", 90000], ["2026-12-20", 85000]])] } });
  openPage(<WorkedPage />);
  const plan = card("Your plan for December");
  expect(plan.getByText("Your spending limit")).toBeTruthy();
  expect(plan.getByText("It left the bank between two check-ins")).toBeTruthy();
  expect(plan.getByText("Left to spend").parentElement!.textContent).toBe("Left to spend₹15,000");
});

it("says when money is short, over the plan, or there is no balance", () => {
  seedMoney({ values: [...VALUES, val("limit:total", 100)], txns: [upi("2026-12-22", "Cafe", 500)], savings: { holdings: [bank([[TODAY, 500]])], recurring: [bill("Rent", 900, 26)] } });
  const { unmount } = openPage(<WorkedPage />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("How ₹1,300 over is worked out");
  expect(card("Your plan for December").getByText("Over by").parentElement!.textContent).toBe("Over by₹1,300");
  expect(card("Your bank").getByText("Your bank is short by")).toBeTruthy();
  expect(card("How sure is this?").getByText(/The bills have fixed amounts/)).toBeTruthy();
  unmount();
  seedMoney({ savings: { holdings: [] } });
  openPage(<WorkedPage />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("How this is worked out");
  expect(screen.getByRole("link", { name: "Type your balance" }).getAttribute("href")).toBe("/money/check-in");
});
