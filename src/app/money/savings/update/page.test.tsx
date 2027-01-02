// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { SALARY_BANK, VALUES, button, card, endPage, openPage, savedSavings, savedValue, seedMoney } from "@/test/moneyPage";
import { val } from "@/test/money";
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
  expect(card("Total").getByText("From your statement or the balance you typed")).toBeTruthy();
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

const MOVED = (name: string, n: string, up = true) => `${name} is ${up ? "up" : "down"} ${n}. How much of that did you ${up ? "put in" : "take out"}?`;
const second: Holding = { id: "second", name: "City savings", categoryId: "bank", updatedAt: 1 };

it("asks how much of a change you put in or took out", () => {
  seedMoney({ savings: { holdings: [SALARY_BANK, fund, second], snapshots: [snap("fund", "2026-11", 90000), snap("second", "2026-11", 20000)] } });
  openPage(<RecordPage />);
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  expect(screen.queryByText(/How much of that/)).toBeNull();
  type("Index fund", "95,000");
  expect((screen.getByLabelText(MOVED("Index fund", "₹5,000")) as HTMLInputElement).value).toBe(""); // only you know
  type("City savings", "15,000");
  expect((screen.getByLabelText(MOVED("City savings", "₹5,000", false)) as HTMLInputElement).value).toBe("5,000"); // a bank's went somewhere
  type(MOVED("Index fund", "₹5,000"), "some");
  fireEvent.click(button("Save December"));
  expect(screen.getByRole("alert").textContent).toContain("Index fund: type an amount");
  type(MOVED("Index fund", "₹5,000"), "3,000");
  fireEvent.click(button("Save December"));
  expect([savedValue("moved:fund:2026-12"), savedValue("moved:second:2026-12")]).toEqual([3000, -5000]);
});

it("keeps an answer given before, and drops it when the amount goes back", () => {
  const seeded = () => seedMoney({ values: [...VALUES, val("moved:fund:2026-12", 3000)], savings: { holdings: [SALARY_BANK, fund], snapshots: [snap("fund", "2026-11", 90000), snap("fund", "2026-12", 95000)] } });
  seeded();
  const { unmount } = openPage(<RecordPage />);
  expect((screen.getByLabelText(MOVED("Index fund", "₹5,000")) as HTMLInputElement).value).toBe("3,000");
  fireEvent.click(button("Save December"));
  expect(savedValue("moved:fund:2026-12")).toBe(3000);
  unmount();
  seeded();
  openPage(<RecordPage />);
  fireEvent.change(screen.getByLabelText("Index fund"), { target: { value: "90,000" } });
  fireEvent.click(button("Save December"));
  expect(savedValue("moved:fund:2026-12") ?? 0).toBe(0);
});

it("asks for nothing the first time an account gets an amount", () => {
  seedMoney({ savings: { holdings: [SALARY_BANK, fund], snapshots: [] } });
  openPage(<RecordPage />);
  expect(card("Mutual funds").getByText("First time")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Index fund"), { target: { value: "95,000" } });
  expect(screen.queryByText(/How much of that/)).toBeNull();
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
