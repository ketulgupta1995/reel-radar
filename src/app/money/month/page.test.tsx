// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { VALUES, asLaptop, card, endPage, goTo, meera, openPage, seedMoney } from "@/test/moneyPage";
import { bank, big, bill, pay, upi, val } from "@/test/money";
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

const items = (name: string) => card(name).getAllByRole("listitem").map((x) => x.textContent);
const pick = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Who it was for" })).getByRole("button", { name }));

describe("this month", () => {
  const seed = (extra = {}) => seedMoney({ people: [meera], txns: [...before, ...december, pay("2026-12-10", "Books", 500, { home: true, member: "meera", category: "education" })], values: [...VALUES, val("goal", 60000), val("budget:home", 20000)], savings: { recurring: [bill("Rent", 21000, 2), bill("Internet", 1000, 27)] }, ...extra });

  it("shows the total, how it compares, where it went and what changed", () => {
    seed();
    openPage(<MonthPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("December");
    expect(screen.getByText("1 to 24 December")).toBeTruthy();
    const spent = card("Spent");
    expect(spent.getByText("₹78,900")).toBeTruthy();
    // 28,900 without the laptop, against 4,000 by the 24th in the three months before.
    expect(spent.getByText("₹24,900 more").closest("p")!.textContent).toBe("₹24,900 more than your usual by this day, one-offs left out.");
    expect(spent.getByText(/over$/).closest("p")!.textContent).toBe("₹19,900 over the ₹60,000 this month could spend. ₹1,000 of bills still to come is counted in.");
    expect(items("Where it went")).toEqual(["Shopping1 payment₹50,000", "Bills1 payment₹22,000", "Food1 payment₹6,000", "Education1 payment₹500", "Transport1 payment₹400"]);
    expect(card("Where it went").getByRole("link", { name: "Limits and one-offs" }).getAttribute("href")).toBe("/money/month/all");
    expect(items("What changed")).toEqual(["Bills1 more payment+₹22,000", "FoodSame number of payments, bigger amounts+₹3,000", "TransportSame number of payments, smaller amounts−₹600", "Education1 more payment+₹500"]);
    const amounts = card("This month’s amounts");
    expect(amounts.getByText("₹2,500 over ₹20,000")).toBeTruthy();
    expect(amounts.getByText("₹16,400 over ₹40,000")).toBeTruthy();
    expect(items("This month’s amounts")).toEqual(["Shared by everyone₹22,000", "Meera₹500"]);
    expect(screen.getByText(/^Heading for/).textContent).toMatch(/You’d save ₹[\d,]+, and your goal is ₹60,000\.$/);
    expect(screen.getByRole("link", { name: "See all 5 payments" })).toBeTruthy();
  });

  it("sets money in beside money spent, month by month, with the average", () => {
    seed();
    openPage(<MonthPage />);
    const chart = () => card("Month by month");
    expect(within(chart().getByRole("group", { name: "Months" })).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["September 2026: ₹1,20,000 in, ₹4,000 spent", "October 2026: ₹1,20,000 in, ₹4,000 spent", "November 2026: ₹1,20,000 in, ₹4,000 spent", "December 2026: ₹1,20,000 in, ₹78,900 spent"]);
    expect(chart().getByRole("status").textContent).toBe("December so farMoney in₹1,20,000Salary₹1,20,000Spent₹78,900Regular₹28,900One-off₹50,000Left₹41,100");
    expect(chart().getByText("Average month").parentElement!.textContent).toBe("Average monthMoney in₹1,20,000Spent₹4,000Left₹1,16,000September to November, one-offs included. September, October and November use your usual salary.");
    fireEvent.click(chart().getByRole("button", { name: /^October/ }));
    expect(chart().getByRole("status").textContent).toContain("Your usual salary₹1,20,000");
    vi.stubGlobal("scrollTo", vi.fn());
    fireEvent.click(chart().getByRole("button", { name: "Open October" }));
    expect(window.location.search).toBe("?month=2026-10");
    expect(chart().getByRole("button", { name: /^October/ }).getAttribute("aria-pressed")).toBe("true");
    pick("Meera");
    expect(screen.queryByRole("region", { name: "Month by month" })).toBeNull();
  });

  it("goes day by day, saying what the money went on", () => {
    seed();
    openPage(<MonthPage />);
    const days = card("Everyday spending");
    expect(days.getByText("₹2,900 over usual")).toBeTruthy();
    expect(days.getByRole("status").textContent).toBe("Saturday 5 December₹6,000Food");
    fireEvent.click(days.getByRole("button", { name: "Day after" }));
    expect(days.getByRole("status").textContent).toBe("Sunday 6 December₹0Nothing spent");
    fireEvent.click(days.getByRole("button", { name: "8 Dec, ₹400" }));
    expect(days.getByRole("status").textContent).toContain("Transport");
    fireEvent.click(days.getByRole("button", { name: "Day before" }));
    expect(days.getByRole("status").textContent).toContain("Monday 7 December");
    expect((days.getByRole("button", { name: "25 Dec, ₹0" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("can show one person's part, without putting them in the address", () => {
    seed();
    openPage(<MonthPage />);
    pick("Meera");
    expect(card("Spent").getByText("₹500")).toBeTruthy();
    expect(card("Spent").queryByText(/this month could spend/)).toBeNull();
    expect(items("Where it went")).toEqual(["Education1 payment₹500"]);
    expect(screen.queryByText(/^Heading for/)).toBeNull();
    pick("Family");
    expect(card("Spent").getByText("₹22,500")).toBeTruthy();
    pick("Me");
    expect(card("Spent").getByText("₹56,400")).toBeTruthy();
    expect(window.location.href).not.toContain("meera");
    pick("Everyone");
    expect(card("Spent").getByText("₹78,900")).toBeTruthy();
  });

  it("opens a category on its payments, and lets you correct one", () => {
    seed();
    openPage(<MonthPage />);
    fireEvent.click(card("What changed").getByRole("button", { name: "Food" }));
    let sheet = within(screen.getByRole("dialog", { name: "Food" }));
    expect(sheet.getByRole("link", { name: "Food over six months" }).getAttribute("href")).toBe("/money/month/food?month=2026-12");
    fireEvent.click(sheet.getByRole("button", { name: "Cafe" }));
    sheet = within(screen.getByRole("dialog", { name: "Edit payment" }));
    fireEvent.click(sheet.getByRole("button", { name: "Groceries" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    expect(within(screen.getByRole("dialog", { name: "Food" })).getByText("No payments here this month.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close Food" }));
    expect(items("Where it went")[2]).toBe("Groceries1 payment₹6,000");
    pick("Me");
    fireEvent.click(card("Where it went").getByRole("button", { name: "Transport" }));
    expect(screen.getByRole("dialog", { name: "Transport, you" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close Transport, you" }));
    pick("Meera");
    fireEvent.click(card("Where it went").getByRole("button", { name: "Education" }));
    expect(screen.getByRole("dialog", { name: "Education, Meera" })).toBeTruthy();
  });

  it("lists a bill ticked as paid that has no payment of its own", () => {
    seedMoney({ savings: { recurring: [bill("Rent", 21000, 2)], ticks: [{ id: "rent:2026-12", state: "paid", updatedAt: 1 }] } });
    openPage(<MonthPage />);
    fireEvent.click(card("Where it went").getByRole("button", { name: "Bills" }));
    expect(within(screen.getByRole("dialog")).getByRole("listitem").textContent).toMatch(/^Rent.*marked as paid₹21,000$/);
  });

  it("is held against the same days of last month while that is all there is", () => {
    const shirt = (date: string, amount: number, extra = {}) => pay(date, "Shirt", amount, { category: "shopping", home: false, ...extra });
    seedMoney({ people: [meera], txns: [shirt("2026-11-05", 1000), shirt("2026-11-29", 4000), shirt("2026-11-06", 300, { home: true, member: "meera" }), shirt("2026-12-05", 2500), shirt("2026-12-06", 900), shirt("2026-12-07", 300, { home: true, member: "meera" })] });
    const { unmount } = openPage(<MonthPage />);
    expect(card("Spent").getByText("₹2,400 more").closest("p")!.textContent).toBe("₹2,400 more than 1 to 24 November.");
    expect(card("What changed").getByText("Against 1 to 24 November")).toBeTruthy();
    expect(items("What changed")).toEqual(["Shopping1 more payment, mostly you+₹2,400"]);
    unmount();
    seedMoney({ people: [meera], txns: [shirt("2026-11-05", 1000), shirt("2026-11-06", 100, { home: true }), shirt("2026-11-07", 100, { home: true }), shirt("2026-12-05", 1000), shirt("2026-12-06", 2000, { home: true })] });
    openPage(<MonthPage />);
    expect(items("What changed")).toEqual(["ShoppingFewer payments, but bigger amounts, mostly shared family spending+₹1,800"]);
  });

  it("puts what changed and the amounts beside the categories on a laptop", () => {
    asLaptop();
    seedMoney({ txns: [...before, ...december], values: [...VALUES, val("limit:total", 60000)] });
    openPage(<MonthPage />);
    expect(card("Spent").getByText("₹18,400 over")).toBeTruthy();
    expect(card("This month’s amounts").getByRole("link", { name: "Set an amount for the family" })).toBeTruthy();
    expect(card("Everyday spending, day by day")).toBeTruthy();
  });

  it("says what nobody recorded, and what is left of the plan", () => {
    seedMoney({ values: [...VALUES, val("goal", 60000), val("budget:home", 40000)], savings: { holdings: [bank([["2026-12-13", 90000], ["2026-12-20", 85000]])], recurring: [bill("Internet", 1000, 27)] } });
    openPage(<MonthPage />);
    expect(card("Spent").getByText("₹54,000 left").closest("p")!.textContent).toBe("₹54,000 left if you want to save ₹60,000. ₹1,000 of bills still to come is already taken off.");
    expect(card("Spent").getByText(/^₹5,000 of it left the bank without a record/)).toBeTruthy();
    expect(card("This month’s amounts").getByText("₹20,000 left of ₹20,000")).toBeTruthy();
    expect(card("Where it went").getByText("No payments here yet.")).toBeTruthy();
  });

  it("has nothing to compare with in the first month, and says when it is all the same", () => {
    seedMoney({ txns: [pay("2026-12-05", "Cafe", 6000)], values: [val("setup:money", 1), val("income", 1000)] });
    const { unmount } = openPage(<MonthPage />);
    expect(card("What changed").getByText(/This needs November recorded as well/)).toBeTruthy();
    expect(screen.getByText(/more than your salary/)).toBeTruthy();
    unmount();
    seedMoney({ txns: [...before, pay("2026-12-05", "Cafe", 3000), pay("2026-12-08", "Metro", 1000, { category: "transport" })] });
    openPage(<MonthPage />);
    expect(card("What changed").getByText("Every category is about the same.")).toBeTruthy();
    expect(card("Spent").getByText("The same as your usual by this day.")).toBeTruthy();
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
    expect(card("November in short").getByText("Food went up ₹6,000")).toBeTruthy();
    unmount();
    seedMoney({ txns, values: income(40000) });
    openPage(<MonthPage />);
    expect(card("November in short").getByText("₹30,650 short")).toBeTruthy();
  });

  it("says when a statement for it is missing, and leaves it out of usual", () => {
    goTo("/money/month?month=2026-11");
    const txns = [...["2026-09", "2026-10"].map((m) => upi(`${m}-28`, "Cafe", 3000)), upi("2026-11-09", "Cafe", 500)];
    seedMoney({ people: [meera], txns, values: [...VALUES, val("cover:gpay:me:2026-11", 15)] });
    openPage(<MonthPage />);
    expect(card("November isn’t complete").getByText(/Google Pay was imported only up to 15 Nov/)).toBeTruthy();
    expect(card("Spent").getByText("Spent, as far as recorded")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Month after" })[0]);
    expect(card("Nothing recorded")).toBeTruthy();
  });
});
