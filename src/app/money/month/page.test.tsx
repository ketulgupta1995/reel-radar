// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { VALUES, asLaptop, button, card, endPage, goTo, meera, openPage, seedMoney } from "@/test/moneyPage";
import { bank, big, bill, pay, upi, val } from "@/test/money";
import MonthPage from "./page";
import ComparePage from "./compare/page";
import MonthsPage from "./months/page";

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

const items = (name: string) => card(name).getAllByRole("listitem").map((x) => x.textContent);
const pick = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Who it was for" })).getByRole("button", { name }));
const seed = (extra = {}) => seedMoney({ people: [meera], txns: [...before, ...december, pay("2026-12-10", "Books", 500, { home: true, member: "meera", category: "education" })], values: [...VALUES, val("goal", 60000), val("budget:home", 20000)], savings: { recurring: [bill("Rent", 21000, 2), bill("Internet", 1000, 27)] }, ...extra });

describe("this month", () => {
  it("shows the total, how it compares and where it went", () => {
    seed();
    openPage(<MonthPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("December");
    expect(screen.getByText("1 to 24 December")).toBeTruthy();
    const spent = card("Spent");
    expect(spent.getByText("₹78,900")).toBeTruthy();
    // 28,900 without the laptop, against 4,000 by the 24th in the three months before.
    expect(spent.getByText(/more/).textContent).toBe("₹24,900 morethan usual");
    expect(spent.getByRole("note").textContent).toBe("₹19,900 over the ₹60,000 this month could spend, with ₹1,000 of bills still to come.");
    expect(items("Where it went")).toEqual(["Shopping63% of spending₹50,000", "Bills28% of spending₹22,000", "Food8% of spending₹6,000", "Education1% of spending₹500", "Transport1% of spending₹400"]);
    expect(card("Where it went").getByRole("link", { name: "Food" }).getAttribute("href")).toBe("/money/month/food");
    expect(screen.getByRole("link", { name: "Compare" }).getAttribute("href")).toBe("/money/month/compare");
    expect(screen.getByRole("link", { name: "Month by month" }).getAttribute("href")).toBe("/money/month/months");
    expect(screen.getByRole("link", { name: "See all 5 payments" }).getAttribute("href")).toBe("/money/payments?month=2026-12");
  });

  it("can show one person's part, kept out of what is sent to the server", () => {
    seed();
    openPage(<MonthPage />);
    expect(screen.queryByRole("group", { name: "Family member" })).toBeNull();
    pick("Family");
    expect(card("Spent").getByText("₹22,500")).toBeTruthy();
    expect(card("Spent").getByRole("note").textContent).toBe("₹2,500 over its ₹20,000.");
    fireEvent.click(within(screen.getByRole("group", { name: "Family member" })).getByRole("button", { name: "Meera" }));
    expect(card("Spent").getByText("₹500")).toBeTruthy();
    expect(card("Spent").queryByRole("note")).toBeNull();
    expect(items("Where it went")).toEqual(["Education100% of spending₹500"]);
    expect([window.location.pathname + window.location.search, window.location.hash]).toEqual(["/", "#meera"]);
    expect(card("Where it went").getByRole("link", { name: "Education" }).getAttribute("href")).toBe("/money/month/education#meera");
    pick("Me");
    expect(card("Spent").getByText("₹56,400")).toBeTruthy();
    pick("Everyone");
    expect(card("Spent").getByText("₹78,900")).toBeTruthy();
    expect(window.location.hash).toBe("");
  });

  it("opens on the person in the address, and ignores one it doesn't know", () => {
    goTo("/money/month#meera");
    seed();
    openPage(<MonthPage />);
    expect(card("Spent").getByText("₹500")).toBeTruthy();
    act(() => {
      goTo("/money/month#nobody");
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(card("Spent").getByText("₹78,900")).toBeTruthy();
    act(() => {
      goTo("/money/month#%E0%A4%A");
      window.dispatchEvent(new Event("hashchange"));
    });
    expect(card("Spent").getByText("₹78,900")).toBeTruthy();
  });

  it("has Compare or the months beside it on a laptop", () => {
    asLaptop();
    seedMoney({ txns: [...before, ...december], values: [...VALUES, val("limit:total", 60000)] });
    openPage(<MonthPage />);
    expect(card("Spent").getByRole("note").textContent).toBe("₹18,400 over the ₹60,000 this month could spend.");
    expect(card("Against usual")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Compare" })).toBeNull();
    fireEvent.click(button("Month by month"));
    expect(screen.queryByRole("region", { name: "Against usual" })).toBeNull();
    fireEvent.click(card("Month by month").getByRole("button", { name: /^October/ }));
    vi.stubGlobal("scrollTo", vi.fn());
    fireEvent.click(button("Open October"));
    expect(window.location.search).toBe("?month=2026-10");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("October");
  });

  it("says what nobody recorded", () => {
    seedMoney({ values: [...VALUES, val("goal", 60000)], savings: { holdings: [bank([["2026-12-13", 90000], ["2026-12-20", 85000]])], recurring: [bill("Internet", 1000, 27)] } });
    openPage(<MonthPage />);
    expect(card("Spent").getByText("₹5,000")).toBeTruthy();
    expect(items("Where it went")).toEqual(["Not recorded100% of spending, it left the bank without a payment here₹5,000"]);
    expect(card("Where it went").getByRole("link", { name: "Not recorded" }).getAttribute("href")).toBe("/money/balance");
    pick("Me");
    expect(card("Where it went").getByText("No payments here yet.")).toBeTruthy();
  });

  it("says when your own part is over, and when it is the same as usual", () => {
    seedMoney({ txns: [...before, pay("2026-12-05", "Cafe", 50000, { home: false })], values: [...VALUES, val("goal", 60000), val("budget:home", 20000)] });
    const { unmount } = openPage(<MonthPage />);
    expect(card("Spent").getByRole("note").textContent).toBe("Your own part is ₹10,000 over its ₹40,000.");
    unmount();
    seedMoney({ txns: [...before, pay("2026-12-05", "Cafe", 3000), pay("2026-12-08", "Metro", 1000, { category: "transport" })] });
    openPage(<MonthPage />);
    expect(card("Spent").getByText("the same as usual")).toBeTruthy();
  });

  it("says so when nothing is recorded", () => {
    seedMoney();
    openPage(<MonthPage />);
    expect(card("Nothing recorded").getByText(/Nothing is recorded for December/)).toBeTruthy();
  });
});

describe("Compare", () => {
  it("says what changed, the family's part and yours, and where the month ends", () => {
    seed();
    openPage(<ComparePage />);
    expect(screen.getByRole("link", { name: "Back to December" }).getAttribute("href")).toBe("/money/month");
    const usual = card("Against usual");
    expect(usual.getByText("₹24,900 more")).toBeTruthy();
    expect(usual.getByText("Usual is your average for 1 to 24 in September, October and November, without one-offs.")).toBeTruthy();
    expect(items("Against usual")).toEqual(["Bills1 more payment+₹22,000", "FoodBigger amounts+₹3,000", "TransportSmaller amounts−₹600", "Education1 more payment+₹500"]);
    expect(usual.getByRole("link", { name: "Food" }).getAttribute("href")).toBe("/money/month/food");
    const both = card("Family and you");
    expect(both.getByText("₹22,500 of ₹20,000")).toBeTruthy();
    expect(both.getByText("₹2,500 over")).toBeTruthy();
    expect(both.getByText("₹56,400 of ₹40,000")).toBeTruthy();
    expect(items("Family and you")).toEqual(["Shared ₹22,000", "Meera ₹500"]);
    expect(card("At this pace").getByText(/ends at about/).textContent).toMatch(/^December ends at about ₹[\d,]+\. You’d save ₹[\d,]+, and your goal is ₹60,000\.$/);
    expect(screen.getByRole("link", { name: "Limits and one-offs" }).getAttribute("href")).toBe("/money/month/all");
  });

  it("goes day by day, saying what the money went on", () => {
    seed();
    openPage(<ComparePage />);
    const days = card("Day by day");
    expect(days.getByRole("status").textContent).toBe("Saturday 5 December₹6,000Food");
    fireEvent.click(days.getByRole("button", { name: "Day after" }));
    expect(days.getByRole("status").textContent).toBe("Sunday 6 December₹0Nothing spent");
    fireEvent.click(days.getByRole("button", { name: "8 Dec, ₹400" }));
    expect(days.getByRole("status").textContent).toContain("Transport");
    fireEvent.click(days.getByRole("button", { name: "Day before" }));
    expect(days.getByRole("status").textContent).toContain("Monday 7 December");
    expect((days.getByRole("button", { name: "25 Dec, ₹0" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is about one person when they were picked, and keeps them on the way back", () => {
    goTo("/money/month/compare#meera");
    seed();
    openPage(<ComparePage />);
    expect(screen.getByText("December, Meera")).toBeTruthy();
    expect(card("Against usual").getByText("₹500 more")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Family and you" })).toBeNull();
    expect(screen.queryByRole("region", { name: "At this pace" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to December" }).getAttribute("href")).toBe("/money/month#meera");
  });

  it("is held against the same days of last month while that is all there is", () => {
    const shirt = (date: string, amount: number, extra = {}) => pay(date, "Shirt", amount, { category: "shopping", home: false, ...extra });
    seedMoney({ people: [meera], txns: [shirt("2026-11-05", 1000), shirt("2026-11-29", 4000), shirt("2026-11-06", 300, { home: true, member: "meera" }), shirt("2026-12-05", 2500), shirt("2026-12-06", 900), shirt("2026-12-07", 300, { home: true, member: "meera" })] });
    const { unmount } = openPage(<ComparePage />);
    expect(card("Against November").getByText("₹2,400 more")).toBeTruthy();
    expect(card("Against November").getByText("That is 1 to 24 November, without one-offs.")).toBeTruthy();
    expect(items("Against November")).toEqual(["Shopping1 more payment, mostly you+₹2,400"]);
    expect(card("Family and you").getByRole("link", { name: "Set an amount for the family" }).getAttribute("href")).toBe("/money/plan");
    unmount();
    seedMoney({ people: [meera], txns: [shirt("2026-11-05", 1000), shirt("2026-11-06", 100, { home: true }), shirt("2026-11-07", 100, { home: true }), shirt("2026-12-05", 1000), shirt("2026-12-06", 2000, { home: true })] });
    openPage(<ComparePage />);
    expect(items("Against November")).toEqual(["ShoppingBigger amounts, mostly the family+₹1,800"]);
  });

  it("has nothing to compare with in the first month, and says when it is all the same", () => {
    seedMoney({ txns: [pay("2026-12-05", "Cafe", 6000)], values: [val("setup:money", 1), val("income", 1000)] });
    const { unmount } = openPage(<ComparePage />);
    expect(card("Against usual").getByText(/This needs all of November recorded as well/)).toBeTruthy();
    expect(card("At this pace").getByText(/more than your salary/)).toBeTruthy();
    unmount();
    seedMoney({ txns: [...before, pay("2026-12-05", "Cafe", 3000), pay("2026-12-08", "Metro", 1000, { category: "transport" })] });
    openPage(<ComparePage />);
    expect(card("Against usual").getByText("The same")).toBeTruthy();
    expect(card("Against usual").getByText("Every category is about the same.")).toBeTruthy();
  });

  it("looks back at a finished month without guessing where it ends", () => {
    goTo("/money/month/compare?month=2026-11");
    seed();
    openPage(<ComparePage />);
    expect(card("Against October").getByText("That is October, without one-offs.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "At this pace" })).toBeNull();
    expect(screen.getByRole("link", { name: "Back to November" }).getAttribute("href")).toBe("/money/month?month=2026-11");
  });
});

describe("Month by month", () => {
  it("sets money in beside money spent, with the average", () => {
    seed();
    openPage(<MonthsPage />);
    const chart = card("Month by month");
    const picked = () => card("The month you picked").getByRole("status").textContent;
    expect(within(chart.getByRole("group", { name: "Months" })).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["September 2026: ₹1,20,000 in, ₹4,000 spent", "October 2026: ₹1,20,000 in, ₹4,000 spent", "November 2026: ₹1,20,000 in, ₹4,000 spent", "December 2026: ₹1,20,000 in, ₹78,900 spent"]);
    expect(picked()).toBe("December so farMoney in₹1,20,000Salary₹1,20,000Spent₹78,900Regular₹28,900One-off₹50,000Saved₹41,100");
    const average = card("An average month");
    expect(["In", "Spent", "Saved"].map((t) => average.getByText(t).nextElementSibling!.textContent)).toEqual(["₹1,20,000", "₹4,000", "₹1,16,000"]);
    expect(average.getByText("September to November, one-offs included. September, October and November use your usual salary.")).toBeTruthy();
    fireEvent.click(chart.getByRole("button", { name: /^October/ }));
    expect(picked()).toContain("Your usual salary₹1,20,000");
    expect(screen.getByRole("link", { name: "Open October" }).getAttribute("href")).toBe("/money/month?month=2026-10");
  });

  it("waits for a second month", () => {
    seedMoney({ txns: [pay("2026-12-05", "Cafe", 6000)] });
    openPage(<MonthsPage />);
    expect(card("One month so far")).toBeTruthy();
  });
});

describe("a past month", () => {
  it("is reached with the arrows, and opens with what it saved", () => {
    seedMoney({ txns: [...before, pay("2026-11-20", "Cafe", 700)], values: [...VALUES, val("salary:2026-11", 120000), val("goal", 60000)], savings: { expenses: [big("Trip", 60000, "2027-01", { kept: 20000, keptMonth: "2026-11" })] } });
    openPage(<MonthPage />);
    fireEvent.click(button("Month before"));
    expect(window.location.search).toBe("?month=2026-11");
    expect(screen.getByText("Finished")).toBeTruthy();
    const saved = card("You saved");
    expect(saved.getByText("₹1,15,300")).toBeTruthy();
    expect(saved.getByText(/than your goal/).textContent).toBe("₹55,300 more than your goal. You spent ₹4,700.");
    expect(card("Watch in December").getByRole("link", { name: /Trip/ }).getAttribute("href")).toBe("/money/savings/expenses");
    pick("Me");
    expect(screen.queryByRole("region", { name: "You saved" })).toBeNull();
    expect(card("Spent")).toBeTruthy();
    fireEvent.click(button("Month after"));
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
    expect(card("You overspent").getByText("₹650")).toBeTruthy();
    const watch = card("Watch in December");
    expect(watch.getByText("Video Club costs more")).toBeTruthy();
    expect(watch.getByText("City FD ends on 20 Dec")).toBeTruthy();
    expect(watch.getByText("Food went up ₹6,000")).toBeTruthy();
    unmount();
    seedMoney({ txns, values: income(40000) });
    openPage(<MonthPage />);
    expect(card("You saved").getByText("₹30,650 short")).toBeTruthy();
  });

  it("says when a statement for it is missing, and leaves it out of usual", () => {
    goTo("/money/month?month=2026-11");
    const txns = [...["2026-09", "2026-10"].map((m) => upi(`${m}-28`, "Cafe", 3000)), upi("2026-11-09", "Cafe", 500)];
    seedMoney({ people: [meera], txns, values: [...VALUES, val("cover:gpay:me:2026-11", 15)] });
    openPage(<MonthPage />);
    expect(card("November isn’t complete").getByText(/Google Pay was imported only up to 15 Nov/)).toBeTruthy();
    expect(card("Spent").getByText("₹500")).toBeTruthy(); // not "You saved": part of it is missing
    fireEvent.click(button("Month after"));
    expect(card("Nothing recorded")).toBeTruthy();
  });
});
