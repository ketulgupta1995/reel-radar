// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { VALUES, asLaptop, card, endPage, goTo, meera, openPage, seedMoney } from "@/test/moneyPage";
import { bill, pay, upi, val } from "@/test/money";
import MonthPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/month" }));
afterEach(endPage);

// Sep to Nov: 3,000 on food and 1,000 on transport each by the 10th. December so far: 6,000 and 400.
const before = ["2026-09", "2026-10", "2026-11"].flatMap((m) => [pay(`${m}-05`, "Cafe", 3000), pay(`${m}-08`, "Metro", 1000, { category: "transport" })]);
const december = [
  pay("2026-12-02", "Rent", 22000, { category: "bills" }),
  pay("2026-12-05", "Cafe", 6000),
  pay("2026-12-08", "Metro", 400, { category: "transport" }),
  pay("2026-12-09", "Laptop shop", 50000, { category: "shopping", oneOff: true }),
];
const row = (name: string) => within(card("Daily spending").getByRole("rowheader", { name }).closest("tr")!).getAllByRole("cell").map((c) => c.textContent);

describe("this month", () => {
  it("shows what is spent, where it is heading and what is unusual", () => {
    seedMoney({ people: [meera], txns: [...before, ...december, pay("2026-12-10", "Books", 500, { personId: "meera", category: "education" })], values: [...VALUES, val("limit:total", 90000), val("limit:food", 5000), val("goal", 60000)], savings: { recurring: [bill("Rent", 21000, 2), bill("Internet", 1000, 27)] } });
    openPage(<MonthPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("December");
    expect(screen.getByText("24 of 31 days")).toBeTruthy();
    const spent = card("Spent");
    expect(spent.getByText("₹78,900")).toBeTruthy();
    expect(spent.getByText(/Heading for/).textContent).toMatch(/by 31 Dec: ₹23,000 of bills and about ₹[\d,]+ of daily spending, plus ₹50,000 of one-offs/);
    const daily = card("Daily spending");
    expect(daily.getByText(/your usual by this day, from September, October and November/)).toBeTruthy();
    expect(daily.getByText("₹2,900 over usual")).toBeTruthy();
    expect(daily.getByRole("link", { name: "Food" }).getAttribute("href")).toBe("/money/month/food?month=2026-12");
    expect(daily.getByText("+₹3,000")).toBeTruthy();
    expect(daily.getByText("−₹600")).toBeTruthy();
    expect(card("One-offs").getByText("Laptop shop")).toBeTruthy();
    expect(card("Your limits").getByText("₹11,100 left of ₹90,000")).toBeTruthy();
    expect(card("Your limits").getByText("₹1,000 over ₹5,000")).toBeTruthy();
    expect(card("Savings goal").getByText(/Heading ₹[\d,]+ short/)).toBeTruthy();
    expect(card("Bills").getByText("₹22,000")).toBeTruthy();
    expect(card("Bills").getByText("₹1,000")).toBeTruthy();
    expect(card("Whose spending").getByText("₹78,400")).toBeTruthy();
    expect(screen.getByRole("link", { name: "See all 5 payments" })).toBeTruthy();
  });

  it("is a table with reasons on a laptop", () => {
    asLaptop();
    seedMoney({ txns: [...before, ...december, pay("2026-12-07", "Cafe", 100)] });
    openPage(<MonthPage />);
    expect(row("Food")).toEqual(["₹6,100", "₹3,000", "+₹3,100", "Cafe: 2 payments, usually 1"]);
    expect(row("Total").slice(0, 3)).toEqual(["₹6,500", "₹4,000", "+₹2,500"]);
    expect(card("Your limits").getByText(/No limits set/)).toBeTruthy();
  });

  it("warns when a limit is heading over, and says when a bill went up", () => {
    seedMoney({ txns: [pay("2026-11-07", "Video Club", 500, { category: "bills" }), pay("2026-12-07", "Video Club", 650, { category: "bills" }), pay("2026-12-08", "Cafe", 9000)], values: [...VALUES, val("limit:total", 10000), val("goal", 1000)], savings: { recurring: [bill("Video Club", 500, 7)] } });
    openPage(<MonthPage />);
    expect(card("Your limits").getByText(/You’re heading ₹[\d,]+ over/)).toBeTruthy();
    expect(card("Bills").getByText("Video Club went up from ₹500 to ₹650.")).toBeTruthy();
    expect(card("Bills").getByText(/Nothing to come/)).toBeTruthy();
    expect(card("Savings goal").getByText("On course.")).toBeTruthy();
  });

  it("says so when nothing is recorded", () => {
    seedMoney();
    openPage(<MonthPage />);
    expect(card("Nothing recorded").getByText(/Nothing is recorded for December/)).toBeTruthy();
  });
});

describe("a past month", () => {
  it("is reached with the arrows and compared with the one before", () => {
    seedMoney({ txns: [...before, pay("2026-11-20", "Cafe", 700)], values: [...VALUES, val("goal", 60000)] });
    openPage(<MonthPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "Month before" })[0]);
    expect(window.location.search).toBe("?month=2026-11");
    expect(screen.getByText("Finished")).toBeTruthy();
    expect(card("Compared with October").getByText("Up ₹700")).toBeTruthy();
    expect(card("Compared with October").getByText("The same")).toBeTruthy();
    expect(card("Savings goal").getByText("Reached.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Month after" })[0]);
    expect(window.location.search).toBe("");
    act(() => {
      goTo("/money/month?month=2025-12");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("December 2025");
  });

  it("says when a statement for it is missing, and leaves it out of usual", () => {
    goTo("/money/month?month=2026-11");
    const txns = [...["2026-09", "2026-10"].map((m) => upi(`${m}-28`, "Cafe", 3000)), upi("2026-11-08", "Cafe", 500, { personId: "meera" }), upi("2026-11-09", "Cafe", 500)];
    seedMoney({ people: [meera], txns, values: [...VALUES, val("cover:gpay:me:2026-11", 15)] });
    openPage(<MonthPage />);
    expect(card("November isn’t complete").getByText(/Google Pay was imported only up to 15 Nov/).textContent).toContain("Meera’s Google Pay was imported only up to 8 Nov");
    expect(card("Spent").getByText("Spent, as far as recorded")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Month after" })[0]);
    expect(card("Nothing recorded")).toBeTruthy();
  });
});
