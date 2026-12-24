// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { VALUES, button, card, endPage, goTo, openPage, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { pay, upi, val } from "@/test/money";
import CategoryPage from "./page";

const params = vi.hoisted(() => ({ category: "food" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/money/month/food", useParams: () => params }));
afterEach(() => {
  params.category = "food";
  endPage();
});

const cafe = (d: string, n = 100) => pay(d, "Cafe", n);
const before = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [cafe(`${m}-05`), pay(`${m}-06`, "Deli", 200)]);
const who = () => card("Who you paid").getAllByRole("listitem").map((li) => li.textContent);

it("says who made it rise, and shows six months", () => {
  seedMoney({ txns: [...before, cafe("2026-12-01", 500), cafe("2026-12-02", 500), pay("2026-12-03", "Deli", 200)] });
  openPage(<CategoryPage />);
  const top = card("Food in December");
  expect(top.getByText("+₹900 on usual")).toBeTruthy();
  expect(top.getByText(/of the rise is/).textContent).toBe("Almost all of the rise is Cafe: 2 payments, when you usually have 1 by now.");
  expect(top.getByRole("img").getAttribute("aria-label")).toBe("July ₹0, August ₹0, September ₹300, October ₹300, November ₹300, December ₹1,200");
  expect(who()).toEqual(["Cafe2 payments₹1,000+₹900", "Deli1 payment₹200as usual"]);
});

it("words a rise from the same number of payments, and from a new place", () => {
  seedMoney({ txns: [...before, cafe("2026-12-01", 900), pay("2026-12-03", "Deli", 200)] });
  const { unmount } = openPage(<CategoryPage />);
  expect(screen.getByText(/of the rise is/).textContent).toContain("1 payment, the same number as usual but for more");
  unmount();
  seedMoney({ txns: [...before, pay("2026-12-03", "Grill", 900)] });
  openPage(<CategoryPage />);
  expect(screen.getByText(/of the rise is/).textContent).toContain("Grill: 1 payment, which is new");
});

it("folds many places into one line and opens the payments", () => {
  seedMoney({ txns: Array.from({ length: 8 }, (_, i) => upi("2026-12-10", `Place ${i + 1}`, 100 * (i + 1))) });
  openPage(<CategoryPage />);
  expect(who()).toHaveLength(6);
  expect(who()[5]).toBe("3 other places3 payments₹600");
  fireEvent.click(button("See all 8 payments"));
  fireEvent.click(card("Payments").getByRole("button", { name: "Place 3" }));
  const s = within(screen.getByRole("dialog", { name: "Edit payment" }));
  fireEvent.click(s.getByRole("button", { name: "Groceries" }));
  fireEvent.click(s.getByRole("button", { name: "Save" }));
  expect(savedTxns().find((t) => t.payee === "Place 3")!.category).toBe("groceries");
  expect(card("Payments").getAllByRole("listitem")).toHaveLength(7);
  fireEvent.click(button("Hide the payments"));
  expect(screen.queryByRole("region", { name: "Payments" })).toBeNull();
});

it("sets a limit", () => {
  seedMoney({ txns: [cafe("2026-12-01")] });
  openPage(<CategoryPage />);
  fireEvent.click(button("Set a limit"));
  const box = screen.getByLabelText("Limit for food each month");
  fireEvent.change(box, { target: { value: "6,000" } });
  fireEvent.blur(box);
  expect(savedValue("limit:food")).toBe(6000);
  expect(button("Change the ₹6,000 limit")).toBeTruthy();
});

it("opens a past month, marks an incomplete one, and refuses an unknown category", () => {
  goTo("/money/month/food?month=2026-11");
  seedMoney({ txns: before, values: [...VALUES, val("cover:gpay:me:2026-10", 9), val("cover:gpay:me:2026-11", 30)] });
  const { unmount } = openPage(<CategoryPage />);
  expect(card("Food in November").getByText(/October is dashed because/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "November" }).getAttribute("href")).toBe("/money/month?month=2026-11");
  unmount();
  params.category = "nope";
  openPage(<CategoryPage />);
  expect(screen.getByRole("heading", { name: "No such category" })).toBeTruthy();
});
