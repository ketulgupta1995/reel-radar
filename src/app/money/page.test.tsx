// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { SALARY_BANK, TODAY, VALUES, asLaptop, button, card, endPage, meera, openPage, savedSavings, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { at, bank, big, bill, pay, upi, val } from "@/test/money";
import { chooseHide } from "./useMoney";
import NowPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money" }));
afterEach(() => {
  chooseHide(false);
  endPage();
});

const rent = bill("Rent", 22000, 1, { startMonth: "2027-01" });
const net = bill("Internet", 1000, 27);
const sip = bill("Flexi SIP", 5000, 28, { kind: "saving" });
const trip = big("Trip", 60000, "2027-05", { kept: 20000, keptMonth: "2026-12" });

describe("Now", () => {
  it("shows what you can spend, how sure that is, the days to payday and what needs you", () => {
    seedMoney({
      people: [meera],
      txns: [upi("2026-12-24", "Metro Card", 251, { category: "transport", time: "13:05" }), upi("2026-12-03", "Meera D", 3000, { kind: "settlement", personId: "meera", category: "family" }), upi("2026-12-14", "Bus Pass", 950, { personId: "meera", category: "transport" }), upi("2026-12-09", "Anand Kirana", 1450, { category: "other" })],
      savings: { recurring: [net, sip, rent], expenses: [trip] },
    });
    openPage(<NowPage />);
    const now = card("You can spend");
    // 80,000 typed, less the 6,000 of bills, 950 owed and 20,000 kept. The metro ride at 1:05 PM hasn't happened yet at noon.
    expect(now.getByText("₹53,050", { selector: "div" })).toBeTruthy();
    expect(now.getByText("Up to date")).toBeTruthy();
    expect(now.getByText("Left for today")).toBeTruthy();
    expect(now.getByText("Each day after")).toBeTruthy();
    expect(now.getByRole("img", { name: "What you have: Bills and SIP to come ₹6,000, Owed to family ₹950, Kept for big expenses ₹20,000, Free to spend ₹53,050" })).toBeTruthy();
    expect(now.getByRole("link", { name: "How it’s worked out" }).getAttribute("href")).toBe("/money/worked");
    const days = card("8 days to payday");
    expect(days.getByRole("listitem", { name: "Sun 27 Dec, ₹1,000 due" })).toBeTruthy();
    expect(days.getByRole("listitem", { name: "Fri 1 Jan, payday" })).toBeTruthy();
    expect(days.getByText("Internet on Sunday and Flexi SIP on Monday.")).toBeTruthy(); // the rent is due on payday itself
    const todo = screen.getByRole("link", { name: /Catch up/ });
    expect(todo.getAttribute("href")).toBe("/money/catch-up");
    expect(todo.textContent).toContain("3 quick things");
  });

  it("goes by your own limit when it leaves less", () => {
    seedMoney({ values: [...VALUES, val("limit:total", 10000)], txns: [upi("2026-12-10", "Cafe", 2000), upi(TODAY, "Cafe", 0.4)], savings: { recurring: [net, sip] } });
    openPage(<NowPage />);
    const now = card("You can spend");
    expect(now.getByText("₹7,000", { selector: "div" })).toBeTruthy(); // 10,000 − 2,000 − the 1,000 bill; a SIP is saving
    expect(now.getByRole("img", { name: /Your limit: Spent ₹2,000, Bills to come ₹1,000, Left of ₹10,000 ₹7,000/ })).toBeTruthy();
    expect(now.getByText(/Your bank could cover ₹74,000/)).toBeTruthy();
  });

  it("says what pushed you over your limit, and lets you leave a one-off out or raise it", () => {
    const over = [upi("2026-12-10", "Croma Store", 9000, { oneOff: true, category: "shopping" }), upi(TODAY, "Cafe", 2000)];
    seedMoney({ values: [...VALUES, val("limit:total", 10000)], txns: over });
    const { unmount } = openPage(<NowPage />);
    expect(card("You can spend").getByText("₹1,000")).toBeTruthy();
    expect(card("You can spend").getByText("Your bills are safe.")).toBeTruthy();
    expect(card("What pushed it over").getByText("Croma Store")).toBeTruthy();
    fireEvent.click(button("Leave Croma out"));
    expect(savedTxns().find((t) => t.payee === "Croma Store")).toMatchObject({ offLimit: true });
    expect(card("You can spend").getByText("₹8,000", { selector: "div" })).toBeTruthy();
    unmount();
    seedMoney({ values: [...VALUES, val("limit:total", 10000)], txns: over.map((t) => ({ ...t, date: "2026-12-10" })), savings: { holdings: [bank([["2026-12-12", 400]])], recurring: [net] } }); // typed too long ago to be sure
    openPage(<NowPage />);
    expect(card("You can spend").getByText("The bank may be ₹600 short too.")).toBeTruthy();
    fireEvent.click(button("Raise the limit"));
    const box = screen.getByLabelText("New limit");
    fireEvent.change(box, { target: { value: "15,000" } });
    fireEvent.blur(box);
    expect(savedValue("limit:total")).toBe(15000);
  });

  it("asks for a balance when none was typed, with a rougher number from the plan", async () => {
    seedMoney({ savings: { holdings: [bank([])], recurring: [net] }, txns: [upi("2026-12-22", "Cafe", 3000)] });
    openPage(<NowPage />);
    expect(card("Until then, a rougher number").getByText("₹1,20,000")).toBeTruthy();
    const box = screen.getByLabelText("Balance in Salary bank");
    fireEvent.change(box, { target: { value: "lots" } });
    fireEvent.click(button("Save balance"));
    expect(screen.getByRole("alert").textContent).toContain("Type the amount");
    fireEvent.change(box, { target: { value: "50,000" } });
    fireEvent.click(button("Save balance"));
    expect(card("You can spend").getByText("₹49,000", { selector: "div" })).toBeTruthy();
    expect(savedSavings().holdings[0].balances).toEqual([{ at: at(TODAY, "12:00"), value: 50000 }]);
    expect(savedSavings().snapshots[0]).toMatchObject({ id: "bank-1:2026-12", value: 50000 });
  });

  it("offers to pick the account when there is none", () => {
    asLaptop();
    seedMoney({ values: [val("setup:money", 1)], savings: { holdings: [] } });
    openPage(<NowPage />);
    expect(screen.getByRole("link", { name: "Pick the account you spend from" }).getAttribute("href")).toBe("/money/balance");
    expect(card("8 days left this month").getByText(/No bills added yet/)).toBeTruthy();
    expect(card("Latest").getByText(/Nothing yet/)).toBeTruthy();
  });

  it("guesses when payments stop some days ago, and a typed balance makes it exact", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-10", 30000]])] }, txns: [upi("2026-12-12", "Cafe", 1000)] });
    openPage(<NowPage />);
    const now = card("You can spend");
    expect(now.getByText("You can spend about")).toBeTruthy();
    expect(now.getByText("12 days old")).toBeTruthy();
    expect(now.getByText(/payments stop at 12 December/)).toBeTruthy();
    expect(card("Make it exact").getByRole("link", { name: /Import Google Pay from 13 Dec/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What does your bank app say now?"), { target: { value: "28000" } });
    fireEvent.click(button("Save"));
    expect(card("You can spend").getByText("Up to date")).toBeTruthy();
    expect(card("You can spend").getByText("₹28,000", { selector: "div" })).toBeTruthy();
  });

  it("offers last month's summary until it was opened", () => {
    const txns = [...["2026-10", "2026-11"].flatMap((m) => [upi(`${m}-01`, "Cafe", 100), upi(`${m}-30`, "Cafe", 100)]), upi("2026-12-02", "Cafe", 100)];
    seedMoney({ today: "2026-12-03", txns, savings: { holdings: [bank([["2026-12-03", 9000]])] } });
    const { unmount } = openPage(<NowPage />);
    expect(screen.getByRole("link", { name: /November’s summary is ready/ }).getAttribute("href")).toBe("/money/month?month=2026-11");
    unmount();
    localStorage.setItem("reel-radar-money-summary-seen", "2026-11");
    openPage(<NowPage />);
    expect(screen.queryByRole("link", { name: /summary is ready/ })).toBeNull();
  });

  it("says when money is short and offers ways out", () => {
    seedMoney({ savings: { holdings: [bank([[TODAY, 15000]])], recurring: [net, sip], expenses: [trip] } });
    openPage(<NowPage />);
    const free = card("You can spend");
    expect(free.getByText("₹11,000 short")).toBeTruthy();
    expect(free.getByText("Your bills are safe.")).toBeTruthy();
    const ways = card("What you can do");
    expect(ways.getByText("Use ₹11,000 of the big-expense money")).toBeTruthy();
    fireEvent.click(ways.getByRole("button", { name: "Skip" }));
    expect(savedSavings().ticks).toMatchObject([{ id: "flexi-sip:2026-12", state: "paid", skip: true }]);
    expect(card("You can spend").getByText("₹6,000 short")).toBeTruthy();
    fireEvent.click(card("What you can do").getByRole("button", { name: "Do it" }));
    expect(savedSavings().expenses[0].kept).toBe(14000);
    expect(card("You can spend").getAllByText("₹0", { selector: "div" }).length).toBeGreaterThan(0);
  });

  it("warns when even the bills can't be paid", () => {
    seedMoney({ savings: { holdings: [bank([[TODAY, 400]])], recurring: [net] } });
    openPage(<NowPage />);
    expect(card("You can spend").getByText("Your bills need ₹600 more than you have.")).toBeTruthy();
  });

  describe("payday", () => {
    const due = [val("setup:money", 1), val("income", 120000), val("salaryDay", 1), val("salary:2026-11", 120000)];
    const late = () => seedMoney({ today: "2026-12-03", values: due, savings: { holdings: [bank([["2026-12-02", 9000]])], recurring: [bill("Rent", 5000, 2), net] } });
    it("asks whether the salary came, and counts it once you say so", () => {
      late();
      openPage(<NowPage />);
      expect(card("Has your salary come?").getByText(/was due on 1 Dec, 2 days ago/)).toBeTruthy();
      expect(card("Rent is due").getByText(/If your salary is late/)).toBeTruthy();
      expect(screen.getByText(/December’s number starts when you say it has arrived/)).toBeTruthy();
      fireEvent.click(button("Yes, ₹1,20,000"));
      expect(savedValue("salary:2026-12")).toBe(120000);
      expect(screen.queryByRole("region", { name: "Has your salary come?" })).toBeNull();
      // 9,000 + 1,20,000 − rent 5,000 − internet 1,000
      expect(card("You can spend").getByText("₹1,23,000", { selector: "div" })).toBeTruthy();
    });
    it("takes a different amount for this month only", () => {
      late();
      openPage(<NowPage />);
      fireEvent.click(button("A different amount"));
      fireEvent.click(button("Back"));
      fireEvent.click(button("A different amount"));
      fireEvent.change(screen.getByLabelText("December’s salary"), { target: { value: "1,30,000" } });
      fireEvent.click(button("It came"));
      expect(savedValue("salary:2026-12")).toBe(130000);
      expect(savedValue("income")).toBe(120000);
    });
    it("leaves you alone for the day after Not yet", () => {
      late();
      const { unmount } = openPage(<NowPage />);
      fireEvent.click(button("Not yet"));
      expect(screen.queryByRole("region", { name: "Has your salary come?" })).toBeNull();
      unmount();
      openPage(<NowPage />);
      expect(screen.queryByRole("region", { name: "Has your salary come?" })).toBeNull();
      expect(savedValue("salary:2026-12")).toBeUndefined();
    });
  });

  it("hides amounts until tapped", () => {
    chooseHide(true);
    seedMoney();
    openPage(<NowPage />);
    expect(card("You can spend").getAllByText("₹•••").length).toBeGreaterThan(0);
    expect(screen.queryByText("₹80,000")).toBeNull();
    fireEvent.click(button("Show amounts"));
    expect(card("You can spend").getAllByText("₹80,000").length).toBeGreaterThan(0);
    fireEvent.click(button("Hide amounts"));
    expect(screen.queryByText("₹80,000")).toBeNull();
  });

  it("opens a payment from the list, and reloads when the tab comes back", () => {
    seedMoney({ txns: [upi("2026-12-22", "Cafe", 100)] });
    openPage(<NowPage />);
    fireEvent.click(button(/^Latest payment: Cafe/));
    const sheet = within(screen.getByRole("dialog", { name: "Edit payment" }));
    fireEvent.click(sheet.getByRole("button", { name: "Shopping" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0].category).toBe("shopping");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(button(/^Latest payment: Cafe/));
    fireEvent.click(screen.getAllByRole("button", { name: /Close/ })[0]);
    fireEvent(document, new Event("visibilitychange"));
    expect(button(/^Latest payment: Cafe/)).toBeTruthy();
  });

  it("has the latest payments and what needs you beside it on a laptop", () => {
    asLaptop();
    seedMoney({ txns: ["15", "16", "17", "18", "19", "20", "21", "22"].map((d) => upi(`2026-12-${d}`, "Odd Name", 100, { category: "other" })) });
    openPage(<NowPage />);
    expect(card("Latest").getAllByRole("listitem")).toHaveLength(7);
    expect(card("Latest").getByRole("link", { name: "All 8" })).toBeTruthy();
    expect(card("Catch up").getByText("1 payee to sort")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /quick thing/ })).toBeNull();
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

describe("adding a payment", () => {
  const open = () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Add a payment" })[0]);
    return within(screen.getByRole("dialog", { name: "Add a payment" }));
  };
  const type = (s: ReturnType<typeof open>, keys: string) => keys.split(" ").forEach((k) => fireEvent.click(s.getByRole("button", { name: k })));
  const words = (s: ReturnType<typeof open>) => s.getByRole("status").textContent;

  it("saves cash from the number pad, and says what it does to your number", () => {
    seedMoney();
    openPage(<NowPage />);
    const s = open();
    expect((s.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    expect((s.getByRole("button", { name: "Can I afford it?" }) as HTMLButtonElement).disabled).toBe(true);
    expect(words(s)).toBe("₹10,000 for today, ₹80,000 to payday");
    type(s, "0 4 5 00");
    fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    expect(s.getByLabelText("Amount").textContent).toBe("₹450");
    expect(words(s)).toBe("Leaves ₹9,550 for today, ₹79,550 to payday");
    type(s, "00");
    expect(words(s)).toBe("₹35,000 over today’s share, leaves ₹35,000 to payday");
    type(s, "0");
    expect(words(s)).toBe("₹3,70,000 more than you have before payday");
    for (let i = 0; i < 3; i++) fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    fireEvent.click(s.getByRole("button", { name: "Groceries" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹450" }));
    expect(savedTxns()).toMatchObject([{ payee: "Cash", amount: 450, category: "groceries", source: "cash", kind: "spend", date: TODAY }]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("Latest payment: Cash ₹450")).toBeTruthy(); // the page under it has it at once
  });

  it("takes digits from a keyboard, but not while typing in a box", () => {
    seedMoney();
    openPage(<NowPage />);
    const s = open();
    for (const key of ["1", "2", ".", "5", "0", "9", "a"]) fireEvent.keyDown(window.document.body, { key });
    fireEvent.keyDown(document.body, { key: "Backspace" });
    fireEvent.keyDown(document.body, { key: "7", ctrlKey: true });
    fireEvent.click(s.getByRole("button", { name: "Add who, a name or a note" }));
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

  it("records money paid to family, for someone, on another day", () => {
    seedMoney({ people: [meera] });
    openPage(<NowPage />);
    const s = open();
    type(s, "5 00");
    fireEvent.change(s.getByLabelText("Date"), { target: { value: "2026-12-20" } });
    fireEvent.change(s.getByLabelText("Paid with"), { target: { value: "paytm" } });
    fireEvent.click(s.getByRole("button", { name: "Add who, a name or a note" }));
    fireEvent.change(s.getByLabelText("Paid to"), { target: { value: "Meera New" } });
    fireEvent.click(s.getByRole("button", { name: "Paid back" }));
    expect(words(s)).toBe("Money you owed was already set aside.");
    fireEvent.change(s.getByLabelText("Note"), { target: { value: "December" } });
    fireEvent.click(s.getByRole("button", { name: "Back to the keypad" }));
    expect(s.getByRole("button", { name: "Meera New, Paid back, December" })).toBeTruthy();
    fireEvent.click(s.getByRole("button", { name: "Save ₹500" }));
    expect(savedTxns()).toMatchObject([{ date: "2026-12-20", payee: "Meera New", kind: "settlement", personId: "meera", category: "family", source: "paytm", note: "December" }]);
  });

  it("knows what isn't spending, and works from the plan without a balance", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<NowPage />);
    const s = open();
    type(s, "1 00");
    expect(words(s)).toBe("Leaves ₹1,19,900 to payday");
    fireEvent.click(s.getByRole("button", { name: "More" }));
    fireEvent.click(s.getByRole("button", { name: "Education" }));
    fireEvent.click(s.getByRole("button", { name: "Add who, a name or a note" }));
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
    it("says no when your own limit is passed, and saves up for it instead", () => {
      seedMoney({ values: [...VALUES, val("limit:total", 20000)], txns: ["09", "10", "11"].flatMap((m) => ["01", "28", "30"].map((d) => upi(`2026-${m}-${d}`, "Cafe", 1000))) });
      openPage(<NowPage />);
      const a = ask("3 00 00");
      expect(a.getByRole("status").textContent).toBe("Not before paydayYour bank can pay for it, but your own limit can’t.");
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
      expect(say(poor, [...VALUES, val("limit:total", 90000)])).toContain("Your limit has room, but the bank");
      expect(say(poor, [...VALUES, val("limit:total", 9000)])).toContain("Neither your limit nor your bank");
      expect(say({ holdings: [] }, [...VALUES, val("limit:total", 9000)])).toContain("It’s more than your own limit has left.");
      expect(say({ holdings: [] }, [val("setup:money", 1)])).toContain("Can’t say yet");
    });
  });
});

describe("changing a payment", () => {
  const edit = (name: string) => {
    fireEvent.click(button(new RegExp(`^Latest payment: ${name} ₹`)));
    return within(screen.getByRole("dialog", { name: "Edit payment" }));
  };
  it("teaches a statement's payee its category, unless told not to", async () => {
    seedMoney({ txns: [upi("2026-12-20", "Corner Shop", 100, { category: "other" })] });
    const { unmount } = openPage(<NowPage />);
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
    openPage(<NowPage />);
    let s = edit("Shop");
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "x" } });
    expect((s.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "150" } });
    fireEvent.change(s.getByLabelText("Date"), { target: { value: "2026-12-21" } });
    fireEvent.change(s.getByLabelText("Paid to"), { target: { value: "Shop 2" } });
    fireEvent.click(s.getByRole("button", { name: "Meera" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()).toMatchObject([{ amount: 150, date: "2026-12-21", payee: "Shop 2", personId: "meera" }]);
    s = edit("Shop 2");
    fireEvent.click(s.getByRole("button", { name: "Delete" }));
    fireEvent.click(s.getByRole("button", { name: "Keep it" }));
    fireEvent.click(s.getByRole("button", { name: "Delete" }));
    fireEvent.click(s.getByRole("button", { name: "Delete it" }));
    expect(savedTxns()).toEqual([]);
  });

  it("turns a payment into money paid back, and remembers the name", () => {
    seedMoney({ people: [meera], txns: [upi("2026-12-20", "M Demo", 700, { category: "other" })] });
    openPage(<NowPage />);
    const s = edit("M Demo");
    fireEvent.click(s.getByRole("button", { name: "Paid back" }));
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0]).toMatchObject({ kind: "settlement", personId: "meera", category: "family" });
    expect(JSON.parse(localStorage.getItem("reel-radar-money-settings")!).people.find((p: { id: string }) => p.id === "meera").aliases).toContain("M Demo");
  });
});
