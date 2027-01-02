// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { VALUES, button, card, endPage, goTo, meera, openPage, savedTxns, seedMoney, vikram } from "@/test/moneyPage";
import { pay, upi, val } from "@/test/money";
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
  expect(card("Spent on the family").getByText("₹3,560")).toBeTruthy();
  expect(card("Spent on the family").getByRole("link", { name: "Set an amount for the family" }).getAttribute("href")).toBe("/money/plan");
  expect(rows("Whom it was for")).toEqual(["Shared by everyone1 payment in December₹60", "Meera2 payments in December, shown below₹3,500", "Vikram0 payments in December₹0"]);
  expect(rows("Meera’s payments")).toEqual(["Bus Pass14 Dec, Meera, bank account₹500", "Meera D3 Dec, Meera, money sent, Google Pay₹3,000", "Shoes15 Nov 2025, Meera, Google Pay₹900"]);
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
  expect(rows("Whom it was for")[1]).toContain("₹3,500");
});

it("switches person, moves a payment to another, and shows a long list on request", () => {
  seed({ txns: Array.from({ length: 23 }, (_, i) => pay(`2026-12-${String(i + 1).padStart(2, "0")}`, `Shop ${i + 1}`, 10, { home: true, member: "meera" })) });
  openPage(<FamilyPage />);
  expect(rows("Meera’s payments")).toHaveLength(8);
  fireEvent.click(button("Show all 23"));
  expect(rows("Meera’s payments")).toHaveLength(23);
  fireEvent.click(button("Shop 23"));
  const sheet = within(screen.getByRole("dialog"));
  fireEvent.click(sheet.getByRole("button", { name: "Vikram" }));
  fireEvent.click(sheet.getByRole("button", { name: "Save" }));
  expect(rows("Meera’s payments")).toHaveLength(22);
  fireEvent.click(button("Vikram"));
  expect(rows("Vikram’s payments")).toHaveLength(1);
  expect([window.location.search, window.location.hash]).toEqual(["", "#vikram"]);
  fireEvent.click(button("Shared by everyone"));
  expect(card("Shared payments").getByText(/pick Family under/)).toBeTruthy();
  act(() => {
    goTo("/money/family#nobody");
    window.dispatchEvent(new Event("hashchange"));
  });
  expect(card("Meera’s payments")).toBeTruthy(); // the first one
});

it("sets the month against its amount, and asks for people when there are none", () => {
  seed({ values: [...VALUES, val("budget:home", 3000)] });
  const { unmount } = openPage(<FamilyPage />);
  expect(card("Spent on the family").getByText("₹560 over the ₹3,000 a month")).toBeTruthy();
  unmount();
  seedMoney();
  openPage(<FamilyPage />);
  expect(card("Nobody here").getByRole("link", { name: "Add a person" }).getAttribute("href")).toBe("/money/settings");
});

it("has a line for someone with no payments", () => {
  goTo("/money/family#vikram");
  seedMoney({ people: [vikram] });
  openPage(<FamilyPage />);
  expect(screen.getByText(/pick Vikram under “Who it was for”/)).toBeTruthy();
  expect(card("Names in statements").getByText("Vikram Demo")).toBeTruthy();
});
