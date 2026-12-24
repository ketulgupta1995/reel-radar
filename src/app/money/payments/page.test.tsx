// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { asLaptop, button, card, endPage, goTo, meera, openPage, savedSettings, savedTxns, seedMoney } from "@/test/moneyPage";
import { pay, upi } from "@/test/money";
import PaymentsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/payments" }));
afterEach(endPage);

const food = [{ payee: "cafe", category: "food" as const, updatedAt: 1 }];
const TXNS = [
  upi("2026-12-23", "Cafe", 450, { time: "21:12", note: "with Ravi" }),
  pay("2026-12-23", "Vegetables", 120, { source: "cash", category: "groceries", personId: "meera" }),
  upi("2026-12-03", "Meera D", 3000, { kind: "settlement", personId: "meera", category: "family" }),
  pay("2026-12-02", "Rent", 22000, { category: "bills" }),
  pay("2026-11-05", "Cafe", 300),
  pay("2025-11-05", "Tailor", 700, { category: "personal" }),
];
const seed = () => seedMoney({ people: [meera], txns: TXNS, rules: food });
const titles = (name = "Payments") => card(name).getAllByRole("listitem").map((li) => li.textContent);
const summary = () => screen.getAllByRole("status").at(-1)!.textContent;
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search every month"), { target: { value } });

describe("on a phone", () => {
  it("lists a month by day, with what isn't counted apart", () => {
    seed();
    openPage(<PaymentsPage />);
    expect(summary()).toBe("4 payments, ₹22,570");
    expect(card("Payments").getAllByRole("heading").map((h) => h.parentElement!.textContent)).toEqual(["Wed 23 Dec₹570", "Wed 2 Dec₹22,000"]);
    expect(titles()[0]).toBe("CafeMe, 9:12 PM, Google Pay, with Ravi₹450");
    expect(titles("Not counted")).toEqual(["Meera DThu 3 Dec, paid back, not counted again, Google Pay₹3,000"]);
    fireEvent.click(button("Meera"));
    expect(summary()).toBe("2 payments, ₹120");
  });

  it("searches every month by name, note, category or amount", () => {
    seed();
    openPage(<PaymentsPage />);
    search("cafe");
    expect(summary()).toBe("2 payments, ₹750");
    search("ravi");
    expect(summary()).toBe("1 payment, ₹450");
    search("₹22,000");
    expect(titles()).toHaveLength(1);
    search("personal");
    expect(card("Payments").getByRole("heading").textContent).toBe("Wed 5 Nov 2025");
    search("zebra");
    expect(card("No payments").getByText("Nothing matches that in any month.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-11" } });
    expect(summary()).toBe("1 payment, ₹300");
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "all" } });
    expect(summary()).toBe("6 payments, ₹23,570");
  });

  it("edits a payment in a sheet, and shows long lists a part at a time", () => {
    seedMoney({ txns: Array.from({ length: 70 }, (_, i) => pay("2026-11-05", `Shop ${i}`, 1)) });
    goTo("/money/payments?month=2026-11");
    openPage(<PaymentsPage />);
    expect(titles()).toHaveLength(60);
    fireEvent.click(button("Show 10 more"));
    expect(titles()).toHaveLength(70);
    fireEvent.click(button("Shop 3"));
    const s = within(screen.getByRole("dialog", { name: "Edit payment" }));
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "40" } });
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns("2026-11").find((t) => t.payee === "Shop 3")!.amount).toBe(40);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

it("is a table with the form beside it on a laptop", () => {
  asLaptop();
  seed();
  openPage(<PaymentsPage />);
  const rows = card("Payments").getAllByRole("row").map((r) => within(r).queryAllByRole("cell").map((c) => c.textContent));
  expect(rows[1]).toEqual(["23 Dec", "Cafewith Ravi", "Food", "Me", "Google Pay", "₹450"]);
  expect(rows[3]).toEqual(["3 Dec", "Meera Dpaid back, not counted again", "–", "Meera", "Google Pay", "₹3,000"]);
  fireEvent.click(button("Rent"));
  fireEvent.click(card("Edit payment").getByRole("button", { name: "Close" }));
  fireEvent.click(button("Rent"));
  fireEvent.click(card("Edit payment").getByRole("button", { name: "Delete" }));
  fireEvent.click(card("Edit payment").getByRole("button", { name: "Delete it" }));
  expect(savedTxns().some((t) => t.payee === "Rent")).toBe(false);
  search("tailor");
  expect(screen.getByText("5 Nov 2025")).toBeTruthy();
});

describe("sorting imported payments", () => {
  it("files every payment to a payee at a tap, and can skip", () => {
    seedMoney({ people: [meera], txns: [upi("2026-12-20", "Zed Traders", 100, { category: "other" }), upi("2026-12-22", "Zed Traders", 200, { category: "other", personId: "meera" }), upi("2026-12-21", "Quux", 50, { category: "other" })] });
    openPage(<PaymentsPage />);
    const q = () => card("Sort your spending");
    expect(q().getByText(/2 payees to go/)).toBeTruthy();
    expect(q().getByText("Zed Traders")).toBeTruthy();
    fireEvent.click(q().getByRole("button", { name: /Groceries/ }));
    expect(savedTxns().filter((t) => t.category === "groceries")).toHaveLength(2);
    expect(savedSettings().rules).toMatchObject([{ payee: "zed traders", category: "groceries" }]);
    fireEvent.click(q().getByRole("button", { name: /Skip for now/ }));
    fireEvent.click(q().getByRole("button", { name: "Show them again" }));
    fireEvent.click(q().getByRole("button", { name: "Keep as Other" }));
    expect(q().getByText(/All sorted/)).toBeTruthy();
  });
});
