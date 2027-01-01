// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { SALARY_BANK, TODAY, VALUES, asLaptop, button, card, endPage, meera, openPage, savedSavings, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { at, bank, big, bill, pay, upi, val } from "@/test/money";
import { requests } from "@/test/pages";
import { hideAmounts } from "./useMoney";
import NowPage from "./page";
import PaymentsPage from "./payments/page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money" }));
afterEach(() => {
  hideAmounts(false);
  endPage();
});

const rent = bill("Rent", 22000, 1, { startMonth: "2027-01" });
const net = bill("Internet", 1000, 27);
const sip = bill("Flexi SIP", 5000, 28, { kind: "saving" });
const trip = big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" });

const PLAN = [...VALUES, val("goal", 60000), val("budget:home", 40000)]; // 60,000 to spend, 40,000 of it for the family home
const fund = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
const held = (month: string, value: number) => ({ id: `fund:${month}`, holdingId: "fund", month, value, updatedAt: 1 });
const inBank = (month: string, value: number) => ({ id: `bank-1:${month}`, holdingId: "bank-1", month, value, updatedAt: 1 });

describe("Now", () => {
  it("opens with one sync request, which asks for each doc once", async () => {
    seedMoney({ txns: [upi("2026-12-09", "Anand Kirana", 5000, { category: "groceries" })] });
    const { fetch } = openPage(<NowPage />);
    await waitFor(() => expect(requests(fetch, "/api/money/family")).toHaveLength(1)); // comes after the sync
    const pulls = requests(fetch, "/api/sync").filter((r) => r.init?.method !== "POST");
    expect(pulls.map((r) => r.url.searchParams.get("keys"))).toEqual(["money-settings,money-savings,money-2026-12"]);
  });

  it("shows everything you have, what this month has left, and the next check-in", () => {
    seedMoney({
      values: [...PLAN, val("target", 1000000)],
      txns: [upi("2026-12-09", "Anand Kirana", 5000, { category: "groceries" }), upi("2026-12-10", "Cafe", 2000)],
      savings: { holdings: [SALARY_BANK, fund], snapshots: [inBank("2025-12", 50000), inBank("2026-12", 80000), held("2025-12", 100000), held("2026-12", 120000)], recurring: [net, sip] },
    });
    openPage(<NowPage />);
    const all = card("Everything you have");
    expect(all.getByTitle("₹2,00,000").textContent).toBe("₹2.0 L");
    expect(all.getByText(/you saved/).textContent).toBe("Up ₹50,000 this year: ₹30,000 you saved and ₹20,000 it earned.");
    expect(all.getByRole("img", { name: "20% of the way to ₹10 lakh" })).toBeTruthy();
    expect(all.getByText(/^You’d get there in/).textContent).toMatch(/^You’d get there in \w+ 202\d if your salary rises 5% a year, or in \w+ 202\d if it never does\.$/);
    expect(all.getByRole("link", { name: /^What if you save more/ }).getAttribute("href")).toBe("/money/what-if");
    const month = card("December");
    // 1,20,000 - 60,000 to save - 7,000 spent - the 1,000 bill to come. The SIP is savings.
    expect(month.getByText("₹52,000")).toBeTruthy();
    expect(month.getByText("₹7,000")).toBeTruthy();
    expect(month.getByText("of ₹60,000")).toBeTruthy();
    expect(month.getByText("about ₹6,500 a day")).toBeTruthy();
    expect(month.getByText("On track")).toBeTruthy();
    expect(month.getByText(/you’ll save your/).textContent).toBe("Stay within that and you’ll save your ₹60,000 this month.");
    expect(month.getByRole("link", { name: "How it’s worked out" }).getAttribute("href")).toBe("/money/worked");
    const next = screen.getByRole("link", { name: /Next check-in on Sunday/ });
    expect(next.getAttribute("href")).toBe("/money/check-in");
    expect(next.textContent).toContain("1 number");
  });

  it("goes by the bank when it has less than the plan", () => {
    seedMoney({ values: PLAN, savings: { holdings: [bank([[TODAY, 30000]])], recurring: [net] } });
    openPage(<NowPage />);
    expect(card("December").getByText("₹29,000")).toBeTruthy();
    expect(card("December").getByText("That’s what your bank’s everyday money has free. Your plan has ₹59,000 left.")).toBeTruthy();
  });

  it("never counts the sweep-in FD as money to spend", () => {
    seedMoney({ savings: { holdings: [bank([[TODAY, 500000]], { everyday: 25000 })] } });
    openPage(<NowPage />);
    expect(card("December").getByText("₹25,000")).toBeTruthy();
    expect(card("December").getByRole("link", { name: "Set an amount to save" })).toBeTruthy();
  });

  it("says when the month is over its plan, and what is still saved", () => {
    const spend = (n: number) => [upi("2026-12-10", "Sofa shop", n, { category: "shopping" })];
    const say = (n: number, savings = {}) => {
      seedMoney({ values: PLAN, txns: spend(n), savings });
      const { unmount } = openPage(<NowPage />);
      const text = screen.getByRole("region", { name: "December" }).textContent;
      unmount();
      return text;
    };
    expect(say(70000)).toMatch(/Over.*Over by₹10,000.*That still saves about ₹50,000 of the ₹60,000 you wanted\./);
    expect(say(130000)).toContain("At this rate nothing is saved this month.");
    expect(say(57000)).toContain("A bit fast");
    expect(say(0, { holdings: [bank([[TODAY, 400]])], recurring: [net] })).toMatch(/Over by₹600.*Your bank’s everyday money doesn’t cover what is still to pay\./);
  });

  it("asks for a target, an amount to save and one for the family, and checks them", () => {
    seedMoney({ values: VALUES, savings: { holdings: [SALARY_BANK], snapshots: [inBank("2026-12", 80000)] } });
    openPage(<NowPage />);
    fireEvent.click(button("Set a target"));
    const all = card("Everything you have");
    fireEvent.click(all.getByRole("button", { name: "Save" }));
    expect(all.getAllByText("Type an amount, like 60,000.")).toHaveLength(2);
    fireEvent.change(all.getByLabelText("Total to reach"), { target: { value: "1,00,00,000" } });
    expect(all.getByText("₹1 crore")).toBeTruthy();
    fireEvent.change(all.getByLabelText("Save each month"), { target: { value: "60,000" } });
    const home = all.getByLabelText("Of the rest, for the family each month");
    fireEvent.change(home, { target: { value: "some" } });
    fireEvent.click(all.getByRole("button", { name: "Save" }));
    expect(all.getByText("Type an amount, or leave it blank.")).toBeTruthy();
    expect(savedValue("target")).toBeUndefined();
    fireEvent.change(home, { target: { value: "40,000" } });
    fireEvent.click(all.getByRole("button", { name: "Save" }));
    expect(["target", "goal", "budget:home"].map(savedValue)).toEqual([10000000, 60000, 40000]);
    expect(card("Everything you have").getByText("₹1 crore")).toBeTruthy();
  });

  it("says when the target is reached, or too far away", () => {
    const now = (target: number, goal: number) => {
      seedMoney({ values: [...VALUES, val("target", target), val("goal", goal)], savings: { holdings: [SALARY_BANK], snapshots: [inBank("2026-12", 80000)] } });
      const { unmount } = openPage(<NowPage />);
      const text = screen.getByRole("region", { name: "Everything you have" }).textContent;
      unmount();
      return text;
    };
    expect(now(50000, 1000)).toContain("You reached your target. Set a new one");
    expect(now(9000000000, 1)).toContain("At this pace it’s more than 60 years away.");
  });

  it("says when it all went down, money was taken out or prices fell", () => {
    seedMoney({ savings: { holdings: [SALARY_BANK, fund], snapshots: [inBank("2026-08", 90000), inBank("2026-12", 80000), held("2026-08", 100000), held("2026-12", 95000)] } });
    openPage(<NowPage />);
    expect(card("Everything you have").getByText(/you took out/).textContent).toBe("Down ₹15,000 since August: ₹10,000 you took out and ₹5,000 lost to falling prices.");
  });

  it("asks for a balance when none was typed", () => {
    seedMoney({ savings: { holdings: [bank([])], recurring: [net] } });
    openPage(<NowPage />);
    expect(card("December").getByText(/Say what you want to save each month, or type your bank balance/)).toBeTruthy();
    const box = screen.getByLabelText("Balance in Salary bank");
    fireEvent.change(box, { target: { value: "lots" } });
    fireEvent.click(button("Save balance"));
    expect(screen.getByRole("alert").textContent).toContain("Type the amount");
    fireEvent.change(box, { target: { value: "50,000" } });
    fireEvent.click(button("Save balance"));
    expect(card("December").getByText("₹49,000")).toBeTruthy();
    expect(savedSavings().holdings[0].balances).toEqual([{ at: at(TODAY, "12:00"), value: 50000 }]);
    expect(savedSavings().snapshots[0]).toMatchObject({ id: "bank-1:2026-12", value: 50000 });
  });

  it("offers to pick the account when there is none", () => {
    asLaptop();
    seedMoney({ values: [val("setup:money", 1)], savings: { holdings: [] } });
    openPage(<NowPage />);
    expect(screen.getByRole("link", { name: "Pick the account you spend from" }).getAttribute("href")).toBe("/money/balance");
    expect(screen.getByRole("link", { name: "Add what you have" }).getAttribute("href")).toBe("/money/savings");
    expect(screen.queryByRole("link", { name: /check-in/ })).toBeNull();
  });

  it("lists the most urgent things worth doing, each with its page", () => {
    const about = (health: number) => [val("about:spouse", 1), val("about:parents", 2), val("about:siblings", 0), val("about:children", 0), val("about:health", health), val("about:term", 0)];
    const savings = { holdings: [bank([[TODAY, 700000]], { bank: "City Bank" })], snapshots: [inBank("2026-12", 700000)] };
    seedMoney({ values: [...VALUES, val("limit:total", 150000), ...about(0)], savings });
    openPage(<NowPage />);
    const todo = card("Worth doing");
    expect(todo.getAllByRole("listitem").map((x) => x.textContent)).toEqual([
      "Get health insuranceNo cover for a family of fourSee why",
      "Get term insuranceThree people depend on your paySee why",
      "Build a safety fundAbout 4 months of spending is in the bankSee why",
    ]);
    expect(todo.getByRole("link", { name: "All 4" }).getAttribute("href")).toBe("/money/suggestions");
    expect(todo.getByRole("link", { name: "See why: Get health insurance" }).getAttribute("href")).toBe("/money/suggestions/health");
  });

  it("starts with the questions about your family", () => {
    seedMoney();
    openPage(<NowPage />);
    expect(card("Worth doing").getByRole("link", { name: "Answer: Answer a few quick questions" }).getAttribute("href")).toBe("/money/suggestions/about");
  });

  it("says when a check-in is waiting, for the week or the whole month", () => {
    const line = (today: string, typed: string, snapshots: ReturnType<typeof held>[]) => {
      seedMoney({ today, savings: { holdings: [bank([[typed, 80000]]), fund], snapshots } });
      const { unmount } = openPage(<NowPage />);
      const text = screen.getAllByRole("link").find((a) => a.getAttribute("href") === "/money/check-in" && a.textContent !== "Check in")!.textContent;
      unmount();
      return text;
    };
    expect(line("2026-12-24", "2026-12-15", [held("2026-12", 1000)])).toBe("Your check-in is waitingSince 20 December1 number");
    expect(line("2026-12-20", "2026-12-15", [held("2026-12", 1000)])).toBe("Today’s check-in1 number".replace("in1", "inSince 20 December1"));
    expect(line("2026-12-24", "2026-12-15", [held("2026-11", 1000)])).toBe("Your December check-in is waitingEvery account, about 3 minutes2 numbers");
  });

  it("hides and shows amounts from its own button, and remembers it", () => {
    seedMoney();
    const { unmount } = openPage(<NowPage />);
    expect(card("December").getByText("₹80,000")).toBeTruthy();
    fireEvent.click(button("Hide amounts"));
    expect(card("December").getAllByText("₹•••").length).toBeGreaterThan(0);
    expect(screen.queryByText("₹80,000")).toBeNull();
    unmount();
    openPage(<NowPage />);
    expect(screen.queryByText("₹80,000")).toBeNull();
    fireEvent.click(button("Show amounts"));
    expect(card("December").getByText("₹80,000")).toBeTruthy();
    expect(localStorage.getItem("reel-radar-money-hide")).toBeNull();
  });
});

describe("the first time", () => {
  it("waits for the sync, then asks its questions once", async () => {
    seedMoney({ values: [], savings: { holdings: [] } });
    openPage(<NowPage />);
    expect(screen.getByRole("status").textContent).toContain("Getting your latest numbers");
    expect(await screen.findByText("Your money, in one place")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Its name"), { target: { value: "City Bank" } });
    fireEvent.change(screen.getByLabelText("What day does your salary come?"), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Salary each month"), { target: { value: "lots" } });
    fireEvent.click(button("Open Money"));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["A day from 1 to 31", "Type an amount, like 44,000"]);
    fireEvent.change(screen.getByLabelText("What day does your salary come?"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Salary each month"), { target: { value: "90,000" } });
    fireEvent.click(button("Open Money"));
    expect(savedSavings().holdings).toMatchObject([{ name: "City Bank", spend: "bank" }]);
    expect([savedValue("setup:money"), savedValue("income"), savedValue("salaryDay"), savedValue("salary:2026-12")]).toEqual([1, 90000, 5, 90000]);
    expect(screen.getByRole("heading", { name: "Now" })).toBeTruthy();
  });

  it("carries on from what is already here: a backup, the same account, and what is kept", async () => {
    const link = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
    seedMoney({ values: [val("income", 120000)], txns: [pay("2026-12-02", "Cafe", 100)], savings: { holdings: [{ ...SALARY_BANK, spend: undefined, balances: undefined }], expenses: [trip, big("Phone", 40000, "2027-08")] } });
    openPage(<NowPage />);
    expect(await screen.findByText("Your money, in a new layout")).toBeTruthy();
    expect((screen.getByLabelText("Which account do you spend from?") as HTMLSelectElement).value).toBe("bank-1");
    fireEvent.change(screen.getByLabelText("What day does your salary come?"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Kept already for big expenses"), { target: { value: "x" } });
    fireEvent.click(button("Open Money"));
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Kept already for big expenses"), { target: { value: "50,000" } });
    fireEvent.click(button("Open Money"));
    expect(link).toHaveBeenCalledTimes(1);
    expect(savedSavings().holdings[0].spend).toBe("bank");
    expect(savedSavings().expenses.reduce((n, e) => n + (e.kept ?? 0), 0)).toBe(50000);
    link.mockRestore();
  });

  it("lets you say later", async () => {
    seedMoney({ values: [], savings: { holdings: [] } });
    openPage(<NowPage />);
    fireEvent.change(await screen.findByLabelText("Which account do you spend from?"), { target: { value: "" } });
    fireEvent.click(button("Open Money"));
    expect(savedValue("setup:money")).toBe(1);
    expect(savedSavings().holdings).toEqual([]);
  });
});

describe("adding a payment on a laptop", () => {
  const open = () => {
    asLaptop();
    openPage(<NowPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add payments" })[0]);
    fireEvent.click(button("Use the keypad"));
    return within(screen.getByRole("dialog", { name: "Add a payment" }));
  };
  const put = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

  it("is a form with everything in view, and Enter saves", () => {
    seedMoney({ people: [meera] });
    const s = open();
    const amount = s.getByLabelText("Amount") as HTMLInputElement;
    expect(document.activeElement).toBe(amount);
    expect(s.queryByRole("button", { name: "Delete a digit" })).toBeNull();
    expect(s.queryByRole("button", { name: "More" })).toBeNull();
    fireEvent.submit(amount.form!); // nothing typed yet
    expect(savedTxns()).toEqual([]);
    put(amount, "₹1,250.50");
    put(amount, "12x");
    expect(amount.value).toBe("1250.50");
    put(s.getByLabelText("Paid to"), "Corner Shop");
    put(s.getByLabelText("Note"), "lamp");
    fireEvent.click(s.getByRole("button", { name: "Shopping" }));
    fireEvent.submit(amount.form!);
    expect(savedTxns()).toMatchObject([{ payee: "Corner Shop", amount: 1250.5, category: "shopping", note: "lamp", source: "manual", kind: "spend", date: TODAY }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("records money sent to a member, and keeps what was typed after Can I afford it?", () => {
    seedMoney({ people: [meera] });
    const s = open();
    put(s.getByLabelText("Amount"), "500");
    fireEvent.click(s.getByRole("button", { name: "Can I afford it?" }));
    fireEvent.click(button("Change"));
    const back = within(screen.getByRole("dialog", { name: "Add a payment" }));
    expect((back.getByLabelText("Amount") as HTMLInputElement).value).toBe("500");
    fireEvent.click(back.getByRole("button", { name: "Money sent" }));
    fireEvent.click(back.getByRole("button", { name: "Meera" }));
    fireEvent.click(back.getByRole("button", { name: "Save ₹500" }));
    expect(savedTxns()).toMatchObject([{ kind: "settlement", personId: "meera", payee: "Meera", amount: 500 }]);
  });
});

describe("adding a payment", () => {
  const open = () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Add payments" })[0]);
    fireEvent.click(button("Use the keypad"));
    return within(screen.getByRole("dialog", { name: "Add a payment" }));
  };
  const type = (s: ReturnType<typeof open>, keys: string) => keys.split(" ").forEach((k) => fireEvent.click(s.getByRole("button", { name: k })));
  const words = (s: ReturnType<typeof open>) => s.getByRole("status").textContent;

  it("saves from the number pad, and says what it does to your number", () => {
    seedMoney();
    openPage(<NowPage />);
    const s = open();
    expect((s.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect((s.getByRole("button", { name: "Can I afford it?" }) as HTMLButtonElement).disabled).toBe(true);
    expect(words(s)).toBe("₹80,000 left for December");
    type(s, "0 4 5 00");
    fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    expect(s.getByLabelText("Amount").textContent).toBe("₹450");
    expect(words(s)).toBe("Leaves ₹79,550 for December");
    type(s, "00");
    expect(words(s)).toBe("Leaves ₹35,000 for December");
    type(s, "0");
    expect(words(s)).toBe("₹3,70,000 more than your bank has free");
    for (let i = 0; i < 3; i++) fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    fireEvent.click(s.getByRole("button", { name: "Groceries" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹450" }));
    expect(savedTxns()).toMatchObject([{ payee: "Payment", amount: 450, category: "groceries", source: "manual", kind: "spend", date: TODAY }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(card("December").getByText("₹450")).toBeTruthy(); // the page under it has it at once
  });

  it("is for the family until you pick a member or yourself", () => {
    seedMoney({ people: [meera] });
    openPage(<NowPage />);
    let s = open();
    type(s, "5 00");
    expect(s.getByRole("button", { name: "Family" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(s.getByRole("button", { name: "Save ₹500" }));
    s = open();
    type(s, "6 00");
    fireEvent.click(s.getByRole("button", { name: "Meera" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹600" }));
    s = open();
    type(s, "7 00");
    fireEvent.click(s.getByRole("button", { name: "Me" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹700" }));
    const by = (n: number) => savedTxns().find((t) => t.amount === n)!;
    expect(by(500)).toMatchObject({ home: true, personId: "me" });
    expect(by(500).member).toBeUndefined();
    expect(by(600)).toMatchObject({ home: true, member: "meera", personId: "me" });
    expect(by(700).home).toBe(false);
  });

  it("takes digits from a keyboard, but not while typing in a box", () => {
    seedMoney();
    openPage(<NowPage />);
    const s = open();
    for (const key of ["1", "2", ".", "5", "0", "9", "a"]) fireEvent.keyDown(window.document.body, { key });
    fireEvent.keyDown(document.body, { key: "Backspace" });
    fireEvent.keyDown(document.body, { key: "7", ctrlKey: true });
    fireEvent.click(s.getByRole("button", { name: "Name, note or something else" }));
    fireEvent.keyDown(s.getByLabelText("Note"), { key: "3" });
    expect(s.getByLabelText("Amount").textContent).toBe("₹12.5");
  });

  it("fills in something you often buy at a tap", () => {
    seedMoney({ txns: ["01", "05", "09", "14"].map((d) => pay(`2026-12-${d}`, "Milk Man", 60, { category: "groceries", source: "paytm" })) });
    openPage(<NowPage />);
    const s = open();
    fireEvent.click(within(s.getByRole("group", { name: "Again?" })).getByRole("button", { name: "Milk Man ₹60" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹60" }));
    expect(savedTxns().filter((t) => t.date === TODAY)).toMatchObject([{ payee: "Milk Man", amount: 60, category: "groceries", source: "paytm" }]);
  });

  it("takes a name, a note, another day and another app", () => {
    seedMoney({ people: [meera] });
    openPage(<NowPage />);
    const s = open();
    type(s, "5 00");
    fireEvent.change(s.getByLabelText("Date"), { target: { value: "2026-12-20" } });
    fireEvent.change(s.getByLabelText("Paid with"), { target: { value: "paytm" } });
    fireEvent.click(s.getByRole("button", { name: "Name, note or something else" }));
    fireEvent.change(s.getByLabelText("Paid to"), { target: { value: "Corner Shop" } });
    fireEvent.click(s.getByRole("button", { name: "Refund" }));
    fireEvent.change(s.getByLabelText("Note"), { target: { value: "lamp" } });
    fireEvent.click(s.getByRole("button", { name: "Back to the keypad" }));
    expect(s.getByRole("button", { name: "Corner Shop, Refund, lamp" })).toBeTruthy();
    fireEvent.click(s.getByRole("button", { name: "Save ₹500" }));
    expect(savedTxns()).toMatchObject([{ date: "2026-12-20", payee: "Corner Shop", kind: "refund", personId: "me", source: "paytm", note: "lamp" }]);
  });

  it("knows what isn't spending, and works from the plan without a balance", () => {
    seedMoney({ values: PLAN, savings: { holdings: [] } });
    openPage(<NowPage />);
    const s = open();
    type(s, "1 00");
    expect(words(s)).toBe("Leaves ₹59,900 for December");
    type(s, "00 0");
    expect(words(s)).toBe("₹40,000 over what December can spend");
    for (let i = 0; i < 3; i++) fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    fireEvent.click(s.getByRole("button", { name: "More" }));
    fireEvent.click(s.getByRole("button", { name: "Education" }));
    fireEvent.click(s.getByRole("button", { name: "Name, note or something else" }));
    fireEvent.click(s.getByRole("button", { name: "Moved to savings" }));
    expect(words(s)).toBe("Not counted as spending.");
    fireEvent.click(s.getByRole("button", { name: "Income" }));
    expect(words(s)).toBe("Adds ₹100 to your bank.");
    fireEvent.change(s.getByLabelText("Paid with"), { target: { value: "gpay" } });
    fireEvent.click(s.getByRole("button", { name: "Save ₹100" }));
    expect(savedTxns()).toMatchObject([{ payee: "Payment", kind: "income", category: "education", source: "gpay" }]);
  });

  describe("Can I afford it?", () => {
    const ask = (keys: string) => {
      const s = open();
      type(s, keys);
      fireEvent.click(s.getByRole("button", { name: "Can I afford it?" }));
      return within(screen.getByRole("dialog", { name: "Can I afford it?" }));
    };
    it("says yes without saving anything, or lets you save it after all", () => {
      seedMoney({ savings: { expenses: [trip] } });
      openPage(<NowPage />);
      let a = ask("7 00");
      expect(a.getByRole("status").textContent).toContain("Yes, you can");
      expect(a.getByText("₹59,300 left")).toBeTruthy();
      expect(a.queryByRole("region", { name: "Better ways" })).toBeNull();
      fireEvent.click(a.getByRole("button", { name: "Done" }));
      expect(savedTxns()).toEqual([]);
      a = ask("7 00");
      fireEvent.click(a.getByRole("button", { name: "I bought it" }));
      fireEvent.click(button("Save ₹700"));
      expect(savedTxns()).toMatchObject([{ amount: 700 }]);
    });
    it("says no when the month’s plan has no room, and saves up for it instead", () => {
      seedMoney({ values: [...VALUES, val("goal", 100000)], txns: ["09", "10", "11"].flatMap((m) => ["01", "28", "30"].map((d) => upi(`2026-${m}-${d}`, "Cafe", 1000))) });
      openPage(<NowPage />);
      const a = ask("3 00 00");
      expect(a.getByRole("status").textContent).toBe("Not this monthYour bank can pay for it, but then you’d save less than you want to.");
      expect(a.getByText("₹10,000 over")).toBeTruthy();
      fireEvent.click(card("Better ways").getByRole("button", { name: /Save up for it/ }));
      const what = screen.getByLabelText("What are you saving for?");
      fireEvent.submit(what);
      fireEvent.change(what, { target: { value: "Phone" } });
      fireEvent.submit(what);
      expect(savedSavings().expenses).toMatchObject([{ name: "Phone", amount: 30000 }]);
      expect(a.getByText(/Phone is in your big expenses/)).toBeTruthy();
    });
    it("says when the bank is what stops it, both, or nothing can tell", () => {
      const say = (savings: object, values = VALUES) => {
        seedMoney({ savings, values });
        const { unmount } = openPage(<NowPage />);
        const text = ask("3 00 00").getByRole("status").textContent;
        unmount();
        return text;
      };
      const poor = { holdings: [bank([[TODAY, 9000]])] };
      expect(say(poor)).toContain("The bank needs that money for something else.");
      expect(say(poor, [...VALUES, val("limit:total", 90000)])).toContain("This month has room, but the bank");
      expect(say(poor, [...VALUES, val("limit:total", 9000)])).toContain("Neither this month’s plan nor your bank");
      expect(say({ holdings: [] }, [...VALUES, val("limit:total", 9000)])).toContain("It’s more than this month has left.");
      expect(say({ holdings: [] }, [val("setup:money", 1)])).toContain("Can’t say yet");
    });
  });
});

describe("changing a payment", () => {
  const edit = (name: string) => {
    fireEvent.click(button(name));
    return within(screen.getByRole("dialog", { name: "Edit payment" }));
  };
  it("teaches a statement's payee its category, unless told not to", async () => {
    seedMoney({ txns: [upi("2026-12-20", "Corner Shop", 100, { category: "other" })] });
    const { unmount } = openPage(<PaymentsPage />);
    let s = edit("Corner Shop");
    fireEvent.click(s.getByRole("button", { name: "More" }));
    fireEvent.click(s.getByRole("button", { name: "Health" }));
    fireEvent.click(s.getByRole("switch", { name: "Do the same next time" }));
    fireEvent.click(s.getByRole("switch", { name: "One-off" }));
    fireEvent.change(s.getByLabelText("Note"), { target: { value: "Gift" } });
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0]).toMatchObject({ category: "health", oneOff: true, note: "Gift" });
    const rules = () => JSON.parse(localStorage.getItem("reel-radar-money-settings")!).rules;
    expect(rules()).toEqual([]);
    s = edit("Corner Shop");
    fireEvent.click(s.getByRole("button", { name: "Moved to savings" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(rules()).toMatchObject([{ payee: "corner shop", kind: "transfer", saved: true }]);
    expect(savedTxns()[0]).toMatchObject({ kind: "transfer", saved: true, dir: "out" });
    expect(savedTxns()[0].oneOff).toBeUndefined();
    s = edit("Corner Shop");
    fireEvent.click(s.getByRole("button", { name: "Don’t count" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(rules()[0].saved).toBeUndefined());
    unmount();
  });

  it("corrects one typed by hand in full, or deletes it", () => {
    seedMoney({ people: [meera], txns: [pay("2026-12-20", "Shop", 100, { source: "cash" })] });
    openPage(<PaymentsPage />);
    let s = edit("Shop");
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "x" } });
    expect((s.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "150" } });
    fireEvent.change(s.getByLabelText("Date"), { target: { value: "2026-12-21" } });
    fireEvent.change(s.getByLabelText("Paid to"), { target: { value: "Shop 2" } });
    fireEvent.click(s.getByRole("button", { name: "Meera" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()).toMatchObject([{ amount: 150, date: "2026-12-21", payee: "Shop 2", personId: "me", member: "meera", home: true }]);
    s = edit("Shop 2");
    fireEvent.click(s.getByRole("button", { name: "Delete" }));
    fireEvent.click(s.getByRole("button", { name: "Keep it" }));
    fireEvent.click(s.getByRole("button", { name: "Delete" }));
    fireEvent.click(s.getByRole("button", { name: "Delete it" }));
    expect(savedTxns()).toEqual([]);
  });

  it("remembers who a payee is for", () => {
    seedMoney({ txns: [upi("2026-12-20", "Corner Shop", 100, { category: "food" })] });
    openPage(<PaymentsPage />);
    const s = edit("Corner Shop");
    fireEvent.click(s.getByRole("button", { name: "Family" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0].home).toBe(true);
    expect(savedValue("home:corner shop")).toBe(1);
  });

  it("turns a payment into money sent to a member, remembers the name, and turns it back", () => {
    seedMoney({ people: [meera], txns: [upi("2026-12-20", "M Demo", 700, { category: "other" })] });
    openPage(<PaymentsPage />);
    let s = edit("M Demo");
    fireEvent.click(s.getByRole("button", { name: "Meera" }));
    fireEvent.click(s.getByRole("button", { name: "More" }));
    fireEvent.click(s.getByRole("button", { name: "Money sent" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0]).toMatchObject({ kind: "settlement", personId: "meera", category: "family" });
    expect(JSON.parse(localStorage.getItem("reel-radar-money-settings")!).people.find((p: { id: string }) => p.id === "meera").aliases).toContain("M Demo");
    s = edit("M Demo");
    expect(s.getByRole("button", { name: "Money sent" }).getAttribute("aria-pressed")).toBe("true");
    expect(s.getByRole("button", { name: "Meera" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(s.getByRole("button", { name: "Food" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0]).toMatchObject({ kind: "spend", personId: "me", member: "meera", home: true, category: "food" });
  });

  it("leaves whom it was for open when nobody has said", () => {
    seedMoney({ people: [meera], txns: [upi("2026-12-20", "Corner Shop", 100, { category: "food" }), pay("2026-12-21", "Old one", 50, { personId: "meera" })] });
    openPage(<PaymentsPage />);
    let s = edit("Corner Shop");
    fireEvent.click(s.getByRole("button", { name: "Groceries" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns().find((t) => t.payee === "Corner Shop")).not.toHaveProperty("home");
    s = edit("Old one"); // typed as hers in an older version
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns().find((t) => t.payee === "Old one")).toMatchObject({ personId: "me", member: "meera" });
  });
});
