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
  it("shows what is free until payday, what it is made of and what needs you", () => {
    seedMoney({
      people: [meera],
      txns: [upi("2026-12-24", "Metro Card", 251, { category: "transport", time: "13:05" }), upi("2026-12-03", "Meera D", 3000, { kind: "settlement", personId: "meera", category: "family" }), upi("2026-12-14", "Bus Pass", 950, { personId: "meera", category: "transport" }), upi("2026-12-09", "Anand Kirana", 1450, { category: "other" })],
      savings: { recurring: [net, sip, rent], expenses: [trip] },
    });
    openPage(<NowPage />);
    const free = card("Free to spend");
    // 80,000 typed, less the 6,000 of bills, 950 owed and 20,000 kept. The metro ride at 1:05 PM hasn't happened yet at noon.
    expect(free.getByText("₹53,050", { selector: "div" })).toBeTruthy();
    expect(free.getByText("₹6,631 a day")).toBeTruthy();
    expect(free.getByText(/Salary comes on 1 Jan/)).toBeTruthy();
    expect(free.getByRole("img", { name: "What you have: Bills and SIP to come ₹6,000, Owed to family ₹950, Kept for big expenses ₹20,000, Free to spend ₹53,050" })).toBeTruthy();
    const needs = card("Needs you");
    expect(needs.getByText("Meera’s Google Pay stops at 14 Dec")).toBeTruthy();
    expect(needs.getByText("1 payee to sort")).toBeTruthy();
    expect(needs.getByText("You owe Meera ₹950")).toBeTruthy();
    expect(needs.getByText("Since you paid on 3 Dec")).toBeTruthy();
    const before = card("Before payday");
    expect(before.getByText("Sun 27 Dec")).toBeTruthy();
    expect(before.getByText("Mon 28 Dec, moves to savings")).toBeTruthy();
    expect(before.queryByText("Rent")).toBeNull(); // due on payday itself
    expect(card("This month").getByText(/Heading for about/)).toBeTruthy();
    expect(card("Latest payments").getAllByRole("listitem")).toHaveLength(3);
  });

  it("shows your own limit when it leaves less, or is already passed", () => {
    seedMoney({ values: [...VALUES, val("limit:total", 10000)], txns: [upi("2026-12-10", "Cafe", 2000)] });
    const { unmount } = openPage(<NowPage />);
    expect(card("Free to spend").getByText("₹10,000 limit")).toBeTruthy();
    expect(card("Free to spend").getByText("₹8,000")).toBeTruthy();
    unmount();
    seedMoney({ values: [...VALUES, val("limit:total", 1500)], txns: [upi("2026-12-10", "Cafe", 2000)] });
    openPage(<NowPage />);
    expect(card("Free to spend").getByText("₹500 over")).toBeTruthy();
  });

  it("compares this month with usual", () => {
    const month = (m: string, n: number) => [upi(`${m}-03`, "Cafe", n), upi(`${m}-28`, "Cafe", 1)];
    seedMoney({ txns: [...month("2026-09", 1000), ...month("2026-10", 1000), ...month("2026-11", 1000), upi("2026-12-22", "Cafe", 3000)] });
    const { unmount } = openPage(<NowPage />);
    expect(card("This month").getByText("₹2,000 more")).toBeTruthy();
    expect(card("This month").getByText(/mostly food/)).toBeTruthy();
    unmount();
    seedMoney({ txns: [...month("2026-09", 1000), ...month("2026-10", 1000), ...month("2026-11", 1000), upi("2026-12-22", "Cafe", 1000)] });
    openPage(<NowPage />);
    expect(card("This month").getByText(/about the same as usual/)).toBeTruthy();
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
    expect(card("Free to spend").getByText("₹49,000", { selector: "div" })).toBeTruthy();
    expect(savedSavings().holdings[0].balances).toEqual([{ at: at(TODAY, "12:00"), value: 50000 }]);
    expect(savedSavings().snapshots[0]).toMatchObject({ id: "bank-1:2026-12", value: 50000 });
  });

  it("offers to pick the account when there is none, and asks for the payday", () => {
    seedMoney({ values: [val("setup:money", 1)], savings: { holdings: [] } });
    openPage(<NowPage />);
    expect(screen.getByRole("link", { name: "Pick the account you spend from" }).getAttribute("href")).toBe("/money/balance");
    expect(card("Needs you").getByRole("link", { name: "Set it" }).getAttribute("href")).toBe("/money/settings");
    expect(card("Still to pay this month").getByText(/No bills added yet/)).toBeTruthy();
    expect(card("Latest payments").getByText(/Nothing yet/)).toBeTruthy();
  });

  it("doesn't trust an old balance", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-10", 30000]])] }, txns: [upi("2026-12-12", "Cafe", 1000)] });
    openPage(<NowPage />);
    expect(screen.getByText("Your balance is 14 days old.")).toBeTruthy();
    expect(screen.getByText("About ₹29,000")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Bank balance now"), { target: { value: "28000" } });
    fireEvent.click(button("Update"));
    expect(card("Free to spend").getByText("₹28,000", { selector: "div" })).toBeTruthy();
    expect(card("Needs you").getByText("₹1,000 isn’t recorded")).toBeTruthy();
  });

  it("points out money that came in without a record", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-10", 30000], [TODAY, 31000]])] } });
    openPage(<NowPage />);
    expect(card("Needs you").getByText("₹1,000 more than expected")).toBeTruthy();
  });

  it("says when money is short and offers ways out", () => {
    seedMoney({ savings: { holdings: [bank([[TODAY, 15000]])], recurring: [net, sip], expenses: [trip] } });
    openPage(<NowPage />);
    const free = card("Free to spend");
    expect(free.getByText("₹11,000 short")).toBeTruthy();
    expect(free.getByText("Your bills are safe.")).toBeTruthy();
    const ways = card("What you can do");
    expect(ways.getByText("Use ₹11,000 of the big-expense money")).toBeTruthy();
    fireEvent.click(ways.getByRole("button", { name: "Skip" }));
    expect(savedSavings().ticks).toMatchObject([{ id: "flexi-sip:2026-12", state: "paid", skip: true }]);
    expect(card("Free to spend").getByText("₹6,000 short")).toBeTruthy();
    fireEvent.click(card("What you can do").getByRole("button", { name: "Do it" }));
    expect(savedSavings().expenses[0].kept).toBe(14000);
    expect(card("Free to spend").getByText("₹0", { selector: "div" })).toBeTruthy();
  });

  it("warns when even the bills can't be paid", () => {
    seedMoney({ savings: { holdings: [bank([[TODAY, 400]])], recurring: [net] } });
    openPage(<NowPage />);
    expect(card("Free to spend").getByText("Your bills need ₹600 more than you have.")).toBeTruthy();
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
      expect(card("Free to spend").getByText("₹1,23,000", { selector: "div" })).toBeTruthy();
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
    expect(card("Free to spend").getAllByText("₹•••").length).toBeGreaterThan(0);
    expect(screen.queryByText("₹80,000")).toBeNull();
    fireEvent.click(button("Show amounts"));
    expect(card("Free to spend").getAllByText("₹80,000").length).toBeGreaterThan(0);
    fireEvent.click(button("Hide amounts"));
    expect(screen.queryByText("₹80,000")).toBeNull();
  });

  it("opens a payment from the list, and reloads when the tab comes back", () => {
    seedMoney({ txns: [upi("2026-12-22", "Cafe", 100)] });
    openPage(<NowPage />);
    fireEvent.click(button("Cafe"));
    const sheet = within(screen.getByRole("dialog", { name: "Edit payment" }));
    fireEvent.click(sheet.getByRole("button", { name: "Shopping" }));
    fireEvent.click(sheet.getByRole("button", { name: "Save" }));
    expect(savedTxns()[0].category).toBe("shopping");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(button("Cafe"));
    fireEvent.click(screen.getAllByRole("button", { name: /Close/ })[0]);
    fireEvent(document, new Event("visibilitychange"));
    expect(button("Cafe")).toBeTruthy();
  });

  it("shows five payments on a laptop", () => {
    asLaptop();
    seedMoney({ txns: ["01", "02", "03", "04", "05", "06"].map((d) => upi(`2026-12-${d}`, "Cafe", 100)) });
    openPage(<NowPage />);
    expect(card("Latest payments").getAllByRole("listitem")).toHaveLength(5);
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
    fireEvent.click(screen.getAllByRole("button", { name: "Add a payment" }).at(-1)!);
    return within(screen.getByRole("dialog", { name: "Add a payment" }));
  };
  const type = (s: ReturnType<typeof open>, keys: string) => keys.split(" ").forEach((k) => fireEvent.click(s.getByRole("button", { name: k })));

  it("saves cash from the number pad, and says what is left", () => {
    seedMoney();
    openPage(<NowPage />);
    const s = open();
    expect((s.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    type(s, "0 4 5 00");
    fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    expect(s.getByLabelText("Amount").textContent).toBe("₹450");
    expect(s.getByRole("status").textContent).toContain("₹79,550 free");
    fireEvent.click(s.getByRole("button", { name: "Groceries" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹450" }));
    expect(savedTxns()).toMatchObject([{ payee: "Cash", amount: 450, category: "groceries", source: "cash", kind: "spend", date: TODAY }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("answers “Can I afford it?” without saving, and warns past what is free", () => {
    seedMoney({ savings: { expenses: [trip] } });
    openPage(<NowPage />);
    const s = open();
    fireEvent.click(s.getByRole("button", { name: "Can I afford it?" }));
    type(s, "7 0 00 0");
    fireEvent.click(s.getByRole("button", { name: "Delete a digit" }));
    expect(s.getByRole("status").textContent).toContain("If you buy this, you’ll have₹53,000 free");
    type(s, "0");
    expect(s.getByRole("status").textContent).toContain("₹10,000 short");
    expect(s.getByRole("status").textContent).toContain("big-expense money");
    type(s, "0");
    expect(s.getByRole("status").textContent).toContain("more than you have until payday");
    fireEvent.click(s.getByRole("button", { name: "Done, don’t save" }));
    expect(savedTxns()).toEqual([]);
  });

  it("takes digits from a keyboard, but not while typing in a box", () => {
    seedMoney();
    openPage(<NowPage />);
    const s = open();
    for (const key of ["1", "2", ".", "5", "0", "9", "a"]) fireEvent.keyDown(window.document.body, { key });
    fireEvent.keyDown(document.body, { key: "Backspace" });
    fireEvent.keyDown(document.body, { key: "7", ctrlKey: true });
    fireEvent.click(s.getByRole("button", { name: "Date, person, type, note" }));
    fireEvent.keyDown(s.getByLabelText("Note"), { key: "3" });
    expect(s.getByLabelText("Amount").textContent).toBe("₹12.5");
  });

  it("records money paid to family, for someone, on another day", () => {
    seedMoney({ people: [meera], values: VALUES.filter((v) => v.key !== "setup:money").concat(val("setup:money", 1)) });
    openPage(<NowPage />);
    const s = open();
    type(s, "5 00");
    fireEvent.click(s.getByRole("button", { name: "Date, person, type, note" }));
    fireEvent.change(s.getByLabelText("Date"), { target: { value: "2026-12-20" } });
    fireEvent.change(s.getByLabelText("Paid to"), { target: { value: "Meera New" } });
    fireEvent.click(s.getByRole("button", { name: "Paid back" }));
    fireEvent.click(s.getByRole("button", { name: "Paytm" }));
    fireEvent.change(s.getByLabelText("Note"), { target: { value: "December" } });
    fireEvent.click(s.getByRole("button", { name: "Save ₹500" }));
    expect(savedTxns()).toMatchObject([{ date: "2026-12-20", payee: "Meera New", kind: "settlement", personId: "meera", category: "family", source: "paytm", note: "December" }]);
  });

  it("puts income on top, and works from the plan without a balance", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<NowPage />);
    const s = open();
    type(s, "1 00");
    expect(s.getByRole("status").textContent).toContain("From your plan");
    fireEvent.click(s.getByRole("button", { name: "More" }));
    fireEvent.click(s.getByRole("button", { name: "Education" }));
    fireEvent.click(s.getByRole("button", { name: "Date, person, type, note" }));
    fireEvent.click(s.getByRole("button", { name: "Income" }));
    expect(s.getByRole("status").textContent).toContain("₹1,20,100 free");
    fireEvent.click(s.getByRole("button", { name: "Google Pay" }));
    fireEvent.click(s.getByRole("button", { name: "Save ₹100" }));
    expect(savedTxns()).toMatchObject([{ payee: "Payment", kind: "income", category: "education", source: "gpay" }]);
  });
});

describe("changing a payment", () => {
  const edit = (name: string) => {
    fireEvent.click(button(name));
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
