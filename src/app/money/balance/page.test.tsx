// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, TODAY, button, card, endPage, goTo, openPage, savedSavings, savedTxns, seedMoney } from "@/test/moneyPage";
import { at, bank, pay, upi } from "@/test/money";
import { CASH_ID } from "@/lib/money/savings";
import BalancePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/balance" }));
afterEach(endPage);

const type = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(button("Save balance"));
};
const BANK = "What does your bank app say now?";
// 50,000 on the 10th, 1,000 spent since, and 46,000 really there: 3,000 has no record.
const short = (really = 46000) => seedMoney({ savings: { holdings: [bank([["2026-12-10", 50000], [`${TODAY}T10:00`, really]])] }, txns: [upi("2026-12-12", "Cafe", 1000)] });

describe("typing a balance", () => {
  it("saves it, lists it and takes it back", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-20", 50000]])] } });
    openPage(<BalancePage />);
    expect(card("Balance now").getByText(/it should be about ₹50,000/)).toBeTruthy();
    type(BANK, "50,000");
    expect(screen.getByRole("status").textContent).toBe("Saved.");
    const list = card("Balances you’ve typed");
    expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Today at 12:00 PM₹50,000Undo", "20 Dec at 9:00 AM₹50,000Undo"]);
    fireEvent.click(list.getByRole("button", { name: /typed today/ }));
    expect(savedSavings().holdings[0].balances).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Taken back.");
  });

  it("counts cash apart from savings", () => {
    goTo("/money/balance?cash=1");
    seedMoney();
    openPage(<BalancePage />);
    expect(screen.getByRole("heading", { name: "Cash" })).toBeTruthy();
    type("How much cash do you have?", "2400");
    expect(savedSavings().holdings.find((h) => h.id === CASH_ID)).toMatchObject({ spend: "cash", balances: [{ value: 2400 }] });
    expect(savedSavings().snapshots).toEqual([]);
    fireEvent.click(button("Bank"));
    expect(screen.getByLabelText(BANK)).toBeTruthy();
  });

  it("asks which account first", () => {
    seedMoney({ savings: { holdings: [{ ...SALARY_BANK, spend: undefined, balances: undefined }] } });
    const { unmount } = openPage(<BalancePage />);
    fireEvent.click(button("Use this account"));
    expect(savedSavings().holdings[0].spend).toBe("bank");
    expect(screen.getByLabelText(BANK)).toBeTruthy();
    unmount();
    seedMoney({ savings: { holdings: [] } });
    openPage(<BalancePage />);
    expect((button("Use this account") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "City Bank" } });
    fireEvent.click(button("Use this account"));
    expect(savedSavings().holdings).toMatchObject([{ name: "City Bank", categoryId: "bank", spend: "bank" }]);
  });
});

describe("when it doesn't match", () => {
  it("can be cash taken out", () => {
    short();
    openPage(<BalancePage />);
    const gap = card("Doesn’t match");
    expect(gap.getByText("₹49,000")).toBeTruthy();
    expect(gap.getByText("₹3,000 left without a record")).toBeTruthy();
    expect(gap.getByText(/Google Pay, last imported up to 12 Dec/)).toBeTruthy();
    fireEvent.click(button("I took out cash"));
    expect(savedTxns().find((t) => t.cashOut)).toMatchObject({ amount: 3000, kind: "transfer", date: TODAY, time: "10:00" });
    expect(savedSavings().holdings.find((h) => h.id === CASH_ID)!.balances).toEqual([{ at: at(TODAY, "10:00"), value: 3000 }]);
    expect(screen.queryByRole("region", { name: "Doesn’t match" })).toBeNull();
  });
  it("can be unknown spending", () => {
    short();
    openPage(<BalancePage />);
    fireEvent.click(button("Leave it as “unknown spending”"));
    expect(savedTxns().find((t) => t.unknown)).toMatchObject({ amount: 3000, kind: "spend", oneOff: true });
    expect(screen.getByRole("status").textContent).toContain("₹3,000 counts as unknown spending");
  });
  it("can be one payment you add, which closes the gap", () => {
    short();
    openPage(<BalancePage />);
    fireEvent.click(button("It was one payment I’ll add"));
    const sheet = within(screen.getByRole("dialog", { name: "Add a payment" }));
    expect(sheet.getByLabelText("Amount").textContent).toBe("₹3,000");
    fireEvent.click(sheet.getByRole("button", { name: "Save ₹3,000" }));
    expect(savedTxns().find((t) => t.amount === 3000)).toMatchObject({ date: TODAY, time: "10:00", source: "gpay" });
    expect(screen.getByRole("status").textContent).toBe("Added.");
    expect(screen.queryByRole("region", { name: "Doesn’t match" })).toBeNull();
  });
  it("can be more than expected: income", () => {
    short(50000);
    openPage(<BalancePage />);
    expect(card("More than expected").getByText(/₹1,000 came in without a record/)).toBeTruthy();
    fireEvent.click(button("Add it as income"));
    fireEvent.click(button("Save ₹1,000"));
    expect(savedTxns().find((t) => t.kind === "income")).toMatchObject({ amount: 1000 });
    expect(screen.queryByRole("region", { name: "More than expected" })).toBeNull();
  });
});

it("asks whether a payment on the day of the first balance came after it", () => {
  seedMoney({ savings: { holdings: [bank([["2026-12-10", 50000], [`${TODAY}T10:00`, 46000]])] }, txns: [pay("2026-12-10", "Shoes", 1000), pay("2026-12-11", "Cafe", 500)] });
  openPage(<BalancePage />);
  expect(card("Doesn’t match").getByText("₹3,500 left without a record")).toBeTruthy();
  const shoes = () => card("Before or after?").getByRole("switch", { name: "Shoes, ₹1,000" });
  expect(card("Before or after?").getAllByRole("switch")).toHaveLength(1);
  fireEvent.click(shoes());
  expect(card("Doesn’t match").getByText("₹2,500 left without a record")).toBeTruthy();
  expect(savedTxns().find((t) => t.payee === "Shoes")!.time).toBe("09:01");
  fireEvent.click(shoes());
  expect(card("Doesn’t match").getByText("₹3,500 left without a record")).toBeTruthy();
});
