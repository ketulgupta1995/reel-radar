// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { button, card, endPage, goTo, meera, openPage, savedTxns, seedMoney, vikram } from "@/test/moneyPage";
import { pay, upi } from "@/test/money";
import FamilyPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/family" }));
afterEach(endPage);

const seed = (extra = {}) => {
  goTo("/money/family#meera");
  seedMoney({
    people: [meera, vikram],
    txns: [
      pay("2026-12-14", "Bus Pass", 500, { category: "transport", home: true, member: "meera" }),
      upi("2026-12-03", "Meera D", 3000, { kind: "settlement", personId: "meera", category: "family" }),
      pay("2026-12-05", "Milk", 60, { category: "groceries", home: true }),
      upi("2025-11-15", "Shoes", 900, { home: true, member: "meera" }),
      upi("2026-12-15", "Books", 450, { personId: "meera", batch: "gpay:meera:1" }),
    ],
    ...extra,
  });
};
const rows = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent);

it("shows what was spent on them, and apart from it what came from their own statement", () => {
  seed();
  openPage(<FamilyPage />);
  expect(card("Spent on Meera").getByText("₹3,500")).toBeTruthy();
  expect(rows("Payments")).toEqual(["Bus Pass14 Dec, Meera, bank account₹500", "Meera D3 Dec, Meera, money sent, Google Pay₹3,000", "Shoes15 Nov 2025, Meera, Google Pay₹900"]);
  expect(screen.queryByText("Books")).toBeNull();
  const theirs = card("From Meera’s own statements");
  expect(theirs.getByText(/They aren’t counted/)).toBeTruthy();
  fireEvent.click(theirs.getByRole("button", { name: "See the 1 payment" }));
  expect(rows("From Meera’s own statements")).toEqual(["Books15 Dec, Meera’s own, not counted, Google Pay₹450"]);
  fireEvent.click(button("Books"));
  const sheet = within(screen.getByRole("dialog"));
  expect(sheet.queryByRole("group", { name: "Who it was for" })).toBeNull();
  fireEvent.click(sheet.getByRole("button", { name: "More" }));
  fireEvent.click(sheet.getByRole("button", { name: "Education" }));
  fireEvent.click(sheet.getByRole("button", { name: "Save" }));
  expect(savedTxns().find((t) => t.payee === "Books")).toMatchObject({ category: "education", personId: "meera" }); // still hers
  expect(card("Spent on Meera").getByText("₹3,500")).toBeTruthy();
});

it("switches person, moves a payment to another, and shows a long list on request", () => {
  seed({ txns: Array.from({ length: 23 }, (_, i) => pay(`2026-12-${String(i + 1).padStart(2, "0")}`, `Shop ${i + 1}`, 10, { home: true, member: "meera" })) });
  openPage(<FamilyPage />);
  expect(rows("Payments")).toHaveLength(20);
  fireEvent.click(button("Show all 23"));
  expect(rows("Payments")).toHaveLength(23);
  fireEvent.click(button("Shop 23"));
  const sheet = within(screen.getByRole("dialog"));
  fireEvent.click(sheet.getByRole("button", { name: "Vikram" }));
  fireEvent.click(sheet.getByRole("button", { name: "Save" }));
  expect(rows("Payments")).toHaveLength(22);
  fireEvent.click(button("Vikram"));
  expect(screen.getByRole("heading", { name: "Vikram" })).toBeTruthy();
  expect(card("Spent on Vikram").getByText("₹10")).toBeTruthy();
  act(() => {
    goTo("/money/family#nobody");
    window.dispatchEvent(new Event("hashchange"));
  });
  expect(screen.getByText(/nobody by that name/)).toBeTruthy();
});

it("has a line for someone with no payments", () => {
  goTo("/money/family#vikram");
  seedMoney({ people: [vikram] });
  openPage(<FamilyPage />);
  expect(screen.getByText(/pick Vikram under “Who it was for”/)).toBeTruthy();
  expect(card("Names in statements").getByText("Vikram Demo")).toBeTruthy();
});
