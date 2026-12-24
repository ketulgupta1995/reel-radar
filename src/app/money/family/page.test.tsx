// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { button, card, endPage, goTo, meera, openPage, savedTxns, seedMoney, vikram } from "@/test/moneyPage";
import { upi } from "@/test/money";
import FamilyPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/family" }));
afterEach(endPage);

const spent = [upi("2026-12-14", "Bus Pass", 500, { personId: "meera" }), upi("2026-12-15", "Books", 450, { personId: "meera" }), upi("2026-12-16", "Books", 50, { personId: "meera", kind: "refund" })];
const paid = upi("2026-12-03", "Meera D", 3000, { kind: "settlement", personId: "meera" });
const seed = (extra = {}) => {
  goTo("/money/family#meera");
  seedMoney({ people: [meera, vikram], txns: [...spent, paid, upi("2025-11-15", "Shoes", 3000, { personId: "meera" })], ...extra });
};
const tags = () => card("With Meera").getAllByRole("listitem").map((li) => li.textContent);

it("shows what you owe, why, and settles it", () => {
  seed();
  openPage(<FamilyPage />);
  expect(card("You owe").getByText("₹900")).toBeTruthy();
  expect(card("You owe").getByText("What Meera has spent since you paid ₹3,000 on 3 Dec.")).toBeTruthy();
  expect(tags()).toEqual(["Books16 DecOwed+₹50", "Books15 DecOwed₹450", "Bus Pass14 DecOwed₹500", "You paid Meera3 DecPaid₹3,000", "Shoes15 Nov 2025Covered₹3,000"]);
  fireEvent.click(button("I paid ₹900"));
  expect(savedTxns().find((t) => t.date === "2026-12-24")).toMatchObject({ kind: "settlement", personId: "meera", amount: 900 });
  expect(card("You owe").getByText("₹0")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("you paid Meera ₹900");
  expect(button("I paid Meera some money")).toBeTruthy();
});

it("takes a different amount, and leaves the rest owed if you say so", () => {
  seed();
  openPage(<FamilyPage />);
  fireEvent.click(button("I paid a different amount"));
  fireEvent.click(button("Cancel"));
  fireEvent.click(button("I paid a different amount"));
  const box = screen.getByLabelText("How much did you pay Meera?");
  fireEvent.submit(box.closest("form")!); // nothing typed: nothing saved
  fireEvent.change(box, { target: { value: "600" } });
  fireEvent.click(button("₹300 stays owed"));
  fireEvent.click(button("Save"));
  expect(savedTxns().find((t) => t.date === "2026-12-24")).toMatchObject({ amount: 600, owedAfter: 300 });
  expect(card("You owe").getByText("₹300")).toBeTruthy();
  expect(tags()[0]).toContain("24 Dec, ₹300 still owed");
});

it("switches person, opens a payment, and shows a long history on request", () => {
  seed({ txns: Array.from({ length: 23 }, (_, i) => upi(`2026-12-${String(i + 1).padStart(2, "0")}`, `Shop ${i + 1}`, 10, { personId: "meera" })) });
  openPage(<FamilyPage />);
  expect(tags()).toHaveLength(20);
  fireEvent.click(button("Show all 23"));
  expect(tags()).toHaveLength(23);
  fireEvent.click(button("Shop 23"));
  const sheet = within(screen.getByRole("dialog"));
  fireEvent.click(sheet.getByRole("button", { name: "Vikram" }));
  fireEvent.click(sheet.getByRole("button", { name: "Save" }));
  expect(tags()).toHaveLength(22);
  fireEvent.click(button("Vikram"));
  expect(screen.getByRole("heading", { name: "Vikram" })).toBeTruthy();
  expect(card("You owe").getByText(/You haven’t paid them back yet/)).toBeTruthy();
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
  expect(screen.getByText(/Import Vikram’s statement/)).toBeTruthy();
  expect(card("Names in statements").getByText("Vikram Demo")).toBeTruthy();
});
