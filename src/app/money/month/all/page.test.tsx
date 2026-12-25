// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { VALUES, button, card, endPage, goTo, meera, openPage, savedTxns, seedMoney } from "@/test/moneyPage";
import { bill, pay, val } from "@/test/money";
import WherePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/month/all" }));
afterEach(endPage);

const cafe = ["2026-09", "2026-10", "2026-11"].map((m) => pay(`${m}-05`, "Cafe", 3000));

it("shows every category against usual, the limits, whom it was for and what stands apart", () => {
  seedMoney({
    people: [meera],
    txns: [...cafe, pay("2026-12-05", "Cafe", 6000), pay("2026-12-06", "Books", 500, { home: true, member: "meera", category: "education" }), pay("2026-12-09", "Laptop shop", 50000, { category: "shopping", oneOff: true }), pay("2026-11-07", "Video Club", 500, { category: "bills" }), pay("2026-12-07", "Video Club", 650, { category: "bills" })],
    values: [...VALUES, val("limit:total", 90000), val("limit:food", 5000)],
    savings: { recurring: [bill("Video Club", 500, 7), bill("Internet", 1000, 27)] },
  });
  openPage(<WherePage />);
  expect(screen.getByText("Everyday, ₹6,500")).toBeTruthy();
  expect(screen.getByRole("link", { name: "December" }).getAttribute("href")).toBe("/money/month");
  expect(card("Categories").getByRole("img", { name: "₹6,000, usually ₹3,000" })).toBeTruthy();
  const limits = card("Your limits");
  expect(limits.getByText("₹1,000 over ₹5,000")).toBeTruthy();
  expect(limits.getByText("₹31,850 left of ₹90,000")).toBeTruthy();
  expect(limits.getByText("Bills still to come are counted in it.")).toBeTruthy();
  expect(card("Who it was for").getByRole("img", { name: "Who it was for: Family ₹650, Meera ₹500, Me ₹56,000" })).toBeTruthy();
  expect(card("Bills that changed").getByText("Video Club went up from ₹500 to ₹650.")).toBeTruthy();
  fireEvent.click(card("One-offs").getByRole("button", { name: "Laptop shop" }));
  const sheet = within(screen.getByRole("dialog", { name: "Edit payment" }));
  fireEvent.click(sheet.getByRole("switch", { name: "One-off" }));
  fireEvent.click(sheet.getByRole("button", { name: "Save" }));
  expect(savedTxns().find((t) => t.payee === "Laptop shop")).not.toHaveProperty("oneOff");
  expect(screen.queryByRole("region", { name: "One-offs" })).toBeNull();
  expect(card("Your limits").getByText("₹31,850 left of ₹90,000")).toBeTruthy(); // it still counts
});

it("opens a past month, and closes a payment without saving", () => {
  goTo("/money/month/all?month=2026-11");
  seedMoney({ txns: [...cafe, pay("2026-11-09", "Sofa", 9000, { oneOff: true }), pay("2026-11-10", "Bed", 9000, { oneOff: true })], values: [...VALUES, val("limit:total", 90000)] });
  openPage(<WherePage />);
  expect(screen.getByRole("link", { name: "November" }).getAttribute("href")).toBe("/money/month?month=2026-11");
  expect(card("Your limits").getByText("₹69,000 left of ₹90,000")).toBeTruthy();
  expect(card("One-offs").getByText(/they don’t make a normal month/)).toBeTruthy();
  fireEvent.click(button("Sofa"));
  fireEvent.click(screen.getAllByRole("button", { name: /Close/ })[0]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("says so with nothing to show", () => {
  seedMoney();
  openPage(<WherePage />);
  expect(card("Categories").getByText("No everyday spending yet.")).toBeTruthy();
  expect(card("Your limits").getByText(/No limits set/)).toBeTruthy();
});
