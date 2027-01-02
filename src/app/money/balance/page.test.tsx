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
const BANK = "What does your bank app show now?";
// 50,000 on the 10th, 1,000 spent since, and 46,000 really there: 3,000 has no record.
const short = (really = 46000) => seedMoney({ savings: { holdings: [bank([["2026-12-10", 50000], [`${TODAY}T10:00`, really]])] }, txns: [upi("2026-12-12", "Cafe", 1000)] });

describe("typing a balance", () => {
  it("saves it, lists it and takes it back", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-20", 50000]])] } });
    openPage(<BalancePage />);
    expect(card("Balance now").getByText("It should be about").nextElementSibling!.textContent).toBe("₹50,000");
    type(BANK, "50,000");
    expect(screen.getByRole("status").textContent).toBe("Saved.");
    const list = card("Balances you’ve typed");
    expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["₹50,000Typed today at 12:00 PMUndo", "₹50,000Typed on 20 Dec at 9:00 AMUndo"]);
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
    const gap = card("₹3,000 isn’t recorded");
    expect(gap.getByText(/₹49,000 should be there, and ₹46,000 is/)).toBeTruthy();
    expect(gap.getByText(/Google Pay, last imported up to 12 Dec/)).toBeTruthy();
    fireEvent.click(button("I took out cash"));
    expect(savedTxns().find((t) => t.cashOut)).toMatchObject({ amount: 3000, kind: "transfer", date: TODAY, time: "10:00" });
    expect(savedSavings().holdings.find((h) => h.id === CASH_ID)!.balances).toEqual([{ at: at(TODAY, "10:00"), value: 3000 }]);
    expect(screen.queryByRole("region", { name: /isn’t recorded$/ })).toBeNull();
  });
  it("can be unknown spending", () => {
    short();
    openPage(<BalancePage />);
    fireEvent.click(button("Leave it as unknown"));
    expect(savedTxns().find((t) => t.unknown)).toMatchObject({ amount: 3000, kind: "spend", oneOff: true });
    expect(screen.getByRole("status").textContent).toContain("₹3,000 counts as unknown spending");
  });
  it("can be for the family, for you, or money moved to savings", () => {
    const pick = (name: string) => {
      short();
      const { unmount } = openPage(<BalancePage />);
      fireEvent.click(within(screen.getByRole("group", { name: "Where did it go?" })).getByRole("button", { name }));
      const said = screen.getByRole("status").textContent;
      expect(screen.queryByRole("region", { name: /isn’t recorded$/ })).toBeNull();
      unmount();
      return [said, savedTxns().find((t) => t.amount === 3000)];
    };
    expect(pick("Family")).toEqual(["₹3,000 now counts as spent for the family.", expect.objectContaining({ kind: "spend", unknown: true, home: true })]);
    expect(pick("Me")).toEqual(["₹3,000 now counts as spent on you.", expect.objectContaining({ kind: "spend", unknown: true, home: false })]);
    expect(pick("Moved to savings")).toEqual(["₹3,000 is now money moved to savings, so it isn’t spent.", expect.objectContaining({ kind: "transfer" })]);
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
    expect(screen.queryByRole("region", { name: /isn’t recorded$/ })).toBeNull();
  });
  it("can be more than expected: income", () => {
    short(50000);
    openPage(<BalancePage />);
    expect(card("₹1,000 more than expected").getByText(/it came in without a record/)).toBeTruthy();
    fireEvent.click(button("Add it as income"));
    fireEvent.click(button("Save ₹1,000"));
    expect(savedTxns().find((t) => t.kind === "income")).toMatchObject({ amount: 1000 });
    expect(screen.queryByRole("region", { name: /more than expected$/ })).toBeNull();
  });
});

it("asks whether a payment on the day of the first balance came after it", () => {
  seedMoney({ savings: { holdings: [bank([["2026-12-10", 50000], [`${TODAY}T10:00`, 46000]])] }, txns: [pay("2026-12-10", "Shoes", 1000), pay("2026-12-11", "Cafe", 500)] });
  openPage(<BalancePage />);
  expect(card("₹3,500 isn’t recorded")).toBeTruthy();
  const shoes = () => card("Before or after?").getByRole("switch", { name: "Shoes, ₹1,000" });
  expect(card("Before or after?").getAllByRole("switch")).toHaveLength(1);
  fireEvent.click(shoes());
  expect(card("₹2,500 isn’t recorded")).toBeTruthy();
  expect(savedTxns().find((t) => t.payee === "Shoes")!.time).toBe("09:01");
  fireEvent.click(shoes());
  expect(card("₹3,500 isn’t recorded")).toBeTruthy();
});
