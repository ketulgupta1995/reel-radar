// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { VALUES, asLaptop, card, endPage, goTo, meera, openPage, seedMoney } from "@/test/moneyPage";
import { big, bill, pay, upi, val } from "@/test/money";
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

describe("this month", () => {
  it("shows what is spent and left, the dearest day, and what changed", () => {
    seedMoney({ people: [meera], txns: [...before, ...december, pay("2026-12-10", "Books", 500, { personId: "meera", category: "education" })], values: [...VALUES, val("limit:total", 90000), val("goal", 60000)], savings: { recurring: [bill("Rent", 21000, 2), bill("Internet", 1000, 27)] } });
    openPage(<MonthPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("December");
    expect(screen.getByText("24 of 31 days")).toBeTruthy();
    const spent = card("Spent");
    expect(spent.getByText("₹78,900")).toBeTruthy();
    expect(spent.getByText("Limit left").parentElement!.textContent).toBe("Limit left₹10,100"); // the internet bill still to come
    expect(spent.getByRole("img", { name: "Spent: Everyday ₹6,900, Bills ₹22,000, One-offs ₹50,000" })).toBeTruthy();
    expect(spent.getByText(/^Heading for/).textContent).toMatch(/You’d save ₹[\d,]+, and your goal is ₹60,000\.$/);
    const days = card("Everyday spending");
    expect(days.getByText("₹2,900 over usual")).toBeTruthy();
    expect(days.getByRole("status").textContent).toBe("Saturday 5 December₹6,000Cafe");
    fireEvent.click(days.getByRole("button", { name: "Day after" }));
    expect(days.getByRole("status").textContent).toBe("Sunday 6 December₹0Nothing spent");
    fireEvent.click(days.getByRole("button", { name: "8 Dec, ₹400" }));
    expect(days.getByRole("status").textContent).toContain("Metro");
    fireEvent.click(days.getByRole("button", { name: "Day before" }));
    expect(days.getByRole("status").textContent).toContain("Monday 7 December");
    expect((days.getByRole("button", { name: "25 Dec, ₹0" }) as HTMLButtonElement).disabled).toBe(true);
    const changed = card("What changed");
    expect(changed.getAllByRole("listitem")).toHaveLength(3);
    expect(changed.getByText("+₹3,000")).toBeTruthy();
    expect(changed.getByText("−₹600")).toBeTruthy();
    expect(changed.getByRole("link", { name: "All categories" }).getAttribute("href")).toBe("/money/month/all");
    expect(screen.getByRole("link", { name: "See all 5 payments" })).toBeTruthy();
  });

  it("has every category beside the days on a laptop", () => {
    asLaptop();
    seedMoney({ txns: [...before, ...december, pay("2026-12-07", "Cafe", 100)], values: [...VALUES, val("limit:total", 60000)] });
    openPage(<MonthPage />);
    expect(card("Spent").getByText("Over your limit")).toBeTruthy();
    const changed = card("What changed");
    expect(changed.getByText(/Food is up/).parentElement!.textContent).toBe("Food is up ₹3,100. Cafe: 2 payments, usually 1. 1 more differs from usual.");
    expect(changed.getByRole("img", { name: "₹6,100, usually ₹3,000" })).toBeTruthy();
    expect(changed.getByRole("link", { name: "Food" }).getAttribute("href")).toBe("/money/month/food?month=2026-12");
    expect(changed.getByText(/The white line is your usual by the 24th, from September, October and November/)).toBeTruthy();
    expect(changed.getByText(/^Heading for/)).toBeTruthy();
  });

  it("has nothing to compare with in the first month, and says when it is all as usual", () => {
    seedMoney({ txns: [pay("2026-12-05", "Cafe", 6000)], values: [val("setup:money", 1), val("income", 1000)] });
    const { unmount } = openPage(<MonthPage />);
    expect(card("What changed").getByText(/After one complete month/)).toBeTruthy();
    expect(card("Spent").getByText(/more than your salary/)).toBeTruthy();
    unmount();
    seedMoney({ txns: [...before, pay("2026-12-05", "Cafe", 3000), pay("2026-12-08", "Metro", 1000, { category: "transport" })] });
    openPage(<MonthPage />);
    expect(card("What changed").getByText("Every category is about the same as usual.")).toBeTruthy();
  });

  it("says so when nothing is recorded", () => {
    seedMoney();
    openPage(<MonthPage />);
    expect(card("Nothing recorded").getByText(/Nothing is recorded for December/)).toBeTruthy();
  });
});

describe("a past month", () => {
  it("is reached with the arrows, and opens with its summary", () => {
    seedMoney({ txns: [...before, pay("2026-11-20", "Cafe", 700)], values: [...VALUES, val("salary:2026-11", 120000), val("goal", 60000)], savings: { expenses: [big("Trip", 60000, "2027-01", { kept: 20000, keptMonth: "2026-11" })] } });
    openPage(<MonthPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "Month before" })[0]);
    expect(window.location.search).toBe("?month=2026-11");
    expect(screen.getByText("Finished")).toBeTruthy();
    const short = card("November in short");
    expect(short.getByText(/^You kept/).textContent).toBe("You kept ₹1,15,300 of your salary, ₹55,300 more than your goal.");
    expect(short.getByText("Food was up ₹700.")).toBeTruthy();
    expect(short.getByRole("heading", { name: "Watch in December" })).toBeTruthy();
    expect(short.getByRole("link", { name: /Trip/ }).getAttribute("href")).toBe("/money/savings/expenses");
    expect(localStorage.getItem("reel-radar-money-summary-seen")).toBe("2026-11");
    expect(screen.queryByText(/^Heading for/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Month after" })[0]);
    expect(window.location.search).toBe("");
    act(() => {
      goTo("/money/month?month=2025-12");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("December 2025");
  });

  it("says when more went out than came in, a goal was missed, and what to watch", () => {
    goTo("/money/month?month=2026-11");
    const fd = { id: "fd1", name: "City FD", categoryId: "fd", updatedAt: 1, fd: { deposit: 100000, start: "2025-12-20", termMonths: 12, compounding: "quarterly" as const, payout: "cumulative" as const, autoRenew: false, rates: [{ from: "2025-12-20", rate: 7, confirmed: true }] } };
    const video = [pay("2026-10-07", "Video Club", 500, { category: "bills" }), pay("2026-11-07", "Video Club", 650, { category: "bills" })];
    const income = (n: number) => [...VALUES, val("salary:2026-11", n), val("goal", 60000)];
    const txns = [...before.filter((t) => !t.date.startsWith("2026-11")), ...video, pay("2026-11-05", "Cafe", 9000), pay("2026-11-08", "Metro", 1000, { category: "transport" })];
    seedMoney({ txns, values: income(10000), savings: { holdings: [fd], recurring: [bill("Video Club", 500, 7)] } });
    const { unmount } = openPage(<MonthPage />);
    expect(card("November in short").getByText(/^You spent/).textContent).toBe("You spent ₹650 more than came in.");
    expect(card("November in short").getByText("Video Club costs more")).toBeTruthy();
    expect(card("November in short").getByText("City FD ends on 20 Dec")).toBeTruthy();
    expect(card("November in short").getByText("Food was ₹6,000 over usual")).toBeTruthy();
    unmount();
    seedMoney({ txns, values: income(40000) });
    openPage(<MonthPage />);
    expect(card("November in short").getByText("₹30,650 short")).toBeTruthy();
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
