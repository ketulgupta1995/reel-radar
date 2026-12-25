// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import type { Holding, Snapshot } from "@/lib/money/savings";
import RecordPage from "./page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/update", useRouter: () => ({ push }) }));
afterEach(() => { push.mockReset(); endPage(); });

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fund: Holding = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
const fd = (id: string): Holding => ({ id, name: `FD ${id}`, categoryId: "fd", updatedAt: 1, fd: { deposit: 100000, start: "2026-12-01", termMonths: 12, compounding: "yearly", payout: "monthly", autoRenew: false, rates: [{ from: "2026-12-01", rate: 7, confirmed: true }] } });

it("records this month in one go", () => {
  seedMoney({ savings: { holdings: [SALARY_BANK, fund, fd("a"), fd("b")], snapshots: [snap("fund", "2026-11", 90000), snap("bank-1", "2026-12", 80000), snap("bank-1", "2026-11", 70000)] } });
  openPage(<RecordPage />);
  const box = screen.getByLabelText("Index fund") as HTMLInputElement;
  expect(box.value).toBe("90,000");
  expect(card("Mutual funds").getByText("Nov ₹90,000")).toBeTruthy();
  expect(card("Total").getByText("2 fixed deposits")).toBeTruthy();
  expect(card("Total").getByText("The last balance you typed")).toBeTruthy();
  fireEvent.change(box, { target: { value: "ninety" } });
  fireEvent.click(button("Save December"));
  expect(screen.getByRole("alert").textContent).toContain("Index fund: type an amount");
  fireEvent.change(box, { target: { value: "95,000" } });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(card("Total").getByText("+₹2,15,000 on November")).toBeTruthy();
  fireEvent.click(button("Save December"));
  expect(savedSavings().snapshots.find((s) => s.id === "fund:2026-12")!.value).toBe(95000);
  expect(push).toHaveBeenCalledWith("/money/savings");
});

it("sends you to type the bank balance, and says when there is nothing to record", () => {
  seedMoney({ savings: { holdings: [{ ...SALARY_BANK, balances: undefined }, fd("a")], snapshots: [] } });
  const { unmount } = openPage(<RecordPage />);
  expect(card("Total").getByText("FD a")).toBeTruthy();
  expect(card("Total").getByText("No balance typed in December yet")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Type your bank balance" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save December" })).toBeNull();
  unmount();
  seedMoney({ savings: { holdings: [] } });
  openPage(<RecordPage />);
  expect(screen.getByText(/nothing to record yet/)).toBeTruthy();
});
