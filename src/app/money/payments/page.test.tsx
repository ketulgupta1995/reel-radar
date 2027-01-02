// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { asLaptop, button, card, endPage, goTo, meera, openPage, savedTxns, seedMoney } from "@/test/moneyPage";
import { pay, upi } from "@/test/money";
import PaymentsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/payments" }));
afterEach(endPage);

const food = [{ payee: "cafe", category: "food" as const, updatedAt: 1 }];
const TXNS = [
  upi("2026-12-23", "Cafe", 450, { time: "21:12", note: "with Ravi" }),
  pay("2026-12-23", "Vegetables", 120, { source: "cash", category: "groceries", personId: "meera" }),
  upi("2026-12-04", "Taxi", 90, { personId: "meera", category: "transport", batch: "gpay:meera:1" }),
  upi("2026-12-03", "Meera D", 3000, { kind: "settlement", personId: "meera", category: "family" }),
  pay("2026-12-02", "Rent", 22000, { category: "bills" }),
  pay("2026-11-05", "Cafe", 300),
  pay("2025-11-05", "Tailor", 700, { category: "personal" }),
];
const seed = () => seedMoney({ people: [meera], txns: TXNS, rules: food });
const titles = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent);
const summary = () => screen.getAllByRole("status").at(-1)!.textContent;
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search every month"), { target: { value } });

describe("on a phone", () => {
  it("lists a month by day, with what isn't counted apart", () => {
    seed();
    openPage(<PaymentsPage />);
    expect(summary()).toBe("5 payments, ₹25,570");
    expect(screen.getByText("5 in December")).toBeTruthy();
    expect(titles("Yesterday")).toEqual(["CafeMe, 9:12 PM, Google Pay, with Ravi₹450", "VegetablesMeera, bank account₹120"]);
    expect(card("Yesterday").getByText("₹570")).toBeTruthy();
    expect(titles("Wednesday 2 December")).toHaveLength(1);
    expect(titles("Not counted")).toEqual(["TaxiFriday 4 December, Meera’s own, not counted, Google Pay₹90"]);
    expect(titles("Thursday 3 December")).toEqual(["Meera DMeera, money sent, Google Pay₹3,000"]);
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "not" } });
    expect(summary()).toBe("1 payment, ₹0");
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "bills" } });
    expect(summary()).toBe("1 payment, ₹22,000");
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "oneOff" } });
    expect(summary()).toBe("0 payments, ₹0");
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Who it was for"), { target: { value: "meera" } });
    expect(summary()).toBe("3 payments, ₹3,120");
    fireEvent.change(screen.getByLabelText("Who it was for"), { target: { value: "family" } });
    expect(summary()).toBe("3 payments, ₹25,120"); // rent, vegetables and what was sent; not what she paid herself
    fireEvent.change(screen.getByLabelText("Who it was for"), { target: { value: "me" } });
    expect(summary()).toBe("1 payment, ₹450");
  });

  it("searches every month by name, note, category or amount", () => {
    seed();
    openPage(<PaymentsPage />);
    search("cafe");
    expect(summary()).toBe("2 payments, ₹750");
    search("ravi");
    expect(summary()).toBe("1 payment, ₹450");
    search("₹22,000");
    expect(titles("Wednesday 2 December")).toHaveLength(1);
    search("personal");
    expect(titles("Wednesday 5 November 2025")).toHaveLength(1);
    search("zebra");
    expect(card("No payments").getByText("Nothing matches that in any month.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-11" } });
    expect(summary()).toBe("1 payment, ₹300");
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "all" } });
    expect(summary()).toBe("7 payments, ₹26,570");
  });

  it("edits a payment in a sheet, and shows long lists a part at a time", () => {
    seedMoney({ txns: Array.from({ length: 70 }, (_, i) => pay("2026-11-05", `Shop ${i}`, 1)) });
    goTo("/money/payments?month=2026-11");
    openPage(<PaymentsPage />);
    expect(titles("Thursday 5 November")).toHaveLength(60);
    fireEvent.click(button("Show 10 more"));
    expect(titles("Thursday 5 November")).toHaveLength(70);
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
  expect(rows[3]).toEqual(["4 Dec", "Taxinot counted", "–", "Meera’s own", "Google Pay", "₹90"]);
  expect(rows[4]).toEqual(["3 Dec", "Meera D", "Money sent", "Meera", "Google Pay", "₹3,000"]);
  fireEvent.click(button("Rent"));
  fireEvent.click(card("Edit payment").getByRole("button", { name: "Close" }));
  fireEvent.click(button("Rent"));
  fireEvent.click(card("Edit payment").getByRole("button", { name: "Delete" }));
  fireEvent.click(card("Edit payment").getByRole("button", { name: "Delete it" }));
  expect(savedTxns().some((t) => t.payee === "Rent")).toBe(false);
  search("tailor");
  expect(screen.getByText("5 Nov 2025")).toBeTruthy();
});

it("calls one typed without a name by its note or category", () => {
  seedMoney({ txns: [pay("2026-12-23", "Payment", 60, { id: "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a", source: "gpay", category: "groceries", note: "milk" }), pay("2026-12-23", "Cash", 80, { source: "cash", category: "transport" })] });
  openPage(<PaymentsPage />);
  expect(titles("Yesterday")).toEqual(["milkFamily, Google Pay₹60", "TransportMe, bank account₹80"]);
  fireEvent.click(button("Transport"));
  const s = within(screen.getByRole("dialog", { name: "Edit payment" }));
  expect((s.getByLabelText("Paid to") as HTMLInputElement).value).toBe("");
  fireEvent.click(s.getByRole("button", { name: "Family" }));
  fireEvent.click(s.getByRole("button", { name: "Save" }));
  expect(savedTxns().find((t) => t.amount === 80)).toMatchObject({ payee: "Payment", home: true, personId: "me" });
});

it("leads to sorting while a payee has no sure category", () => {
  seedMoney({ txns: [upi("2026-12-20", "Zed Traders", 100, { category: "other" })] });
  openPage(<PaymentsPage />);
  const link = screen.getByRole("link", { name: /^1 name without a category/ });
  expect(link.getAttribute("href")).toBe("/money/sort");
  search("zed");
  expect(screen.queryByRole("link", { name: /without a category/ })).toBeNull();
});
