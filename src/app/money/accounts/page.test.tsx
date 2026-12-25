// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, meera, openPage, savedSavings, seedMoney, vikram } from "@/test/moneyPage";
import { at, bank, upi } from "@/test/money";
import { CASH_ID, type Holding } from "@/lib/money/savings";
import AccountsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/accounts" }));
afterEach(endPage);

const fd = (id: string, name: string, extra: Partial<Holding["fd"]> = {}): Holding => ({ id, name, categoryId: "fd", updatedAt: 1, fd: { deposit: 100000, start: "2026-01-15", termMonths: 14, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-01-15", rate: 7.1, confirmed: true }], ...extra } });
const rows = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent);

it("lists everything in one place", () => {
  seedMoney({
    people: [meera, vikram],
    txns: [upi("2026-12-14", "Bus", 950, { personId: "meera" }), upi("2026-12-03", "Meera D", 10, { kind: "settlement", personId: "meera" }), upi("2026-12-23", "Cafe", 100)],
    savings: {
      holdings: [
        bank([["2026-12-22", 5000]]),
        { id: CASH_ID, name: "Cash", categoryId: "bank", spend: "cash", balances: [{ at: at("2026-12-20"), value: 700 }], updatedAt: 1 },
        { id: "other-bank", name: "City Bank", categoryId: "bank", rate: 3, updatedAt: 1 },
        { id: "ppf", name: "PPF", categoryId: "pf-ppf", rate: 7.1, taxFree: true, updatedAt: 1 },
        { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 },
        fd("fd1", "First FD"), fd("fd2", "Second FD", { autoRenew: true }), fd("fd3", "Old FD", { termMonths: 6 }), fd("fd4", "Open FD", { termMonths: undefined }),
        { ...fd("gone", "Gone FD"), archivedMonth: "2026-05", renewedTo: "fd1" },
      ],
      snapshots: [{ id: "ppf:2026-11", holdingId: "ppf", month: "2026-11", value: 255000, updatedAt: 1 }, { id: "other-bank:2026-12", holdingId: "other-bank", month: "2026-12", value: 9000, updatedAt: 1 }],
    },
  });
  openPage(<AccountsPage />);
  expect(rows("Money you spend from")).toEqual(["Salary bankTyped in on 22 Dec, and what’s recorded since₹4,900", "CashCounted 20 Dec, less what you spent₹700"]);
  expect(rows("Family")).toEqual(["MeeraSpent on them in December₹10", "VikramSpent on them in December₹0"]);
  expect(rows("Other bank accounts")).toEqual(["City Bank3%, recorded this month₹9,000"]);
  expect(rows("PF and PPF")).toEqual(["PPF7.1%, tax-free, last recorded in November₹2,55,000"]);
  expect(rows("Mutual funds")).toEqual(["Index fundNo value yet₹0"]);
  expect(rows("Fixed deposits").map((r) => r!.replace(/₹.*/, ""))).toEqual(["First FD7.1%, ends 15 Mar 2027", "Second FD7.1%, renews 15 Mar 2027", "Old FD7.1%, ended 15 Jul", "Open FD7.1%, no end date"]);
  fireEvent.click(button("1 archived account"));
  expect(rows("Archived")).toEqual(["Gone FDUntil May 2026, then renewed"]);
  fireEvent.click(button("Hide archived"));
  expect(screen.queryByRole("region", { name: "Archived" })).toBeNull();
});

it("has a line for each empty part", () => {
  seedMoney({ savings: { holdings: [] } });
  const { unmount } = openPage(<AccountsPage />);
  expect(rows("Money you spend from")).toEqual(["Your bank accountPick the one you spend from–", "CashCount it once, and cash payments come off it–"]);
  expect(screen.getByRole("link", { name: "Add a person" })).toBeTruthy();
  expect(card("Savings").getByText(/add each once/)).toBeTruthy();
  unmount();
  seedMoney({ savings: { holdings: [bank([["2026-12-02", 5000]])] } });
  openPage(<AccountsPage />);
  expect(rows("Money you spend from")[0]).toContain("Typed in on 2 Dec. Getting old");
});

describe("adding an account", () => {
  const open = () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Add an account" })[0]);
    return within(screen.getByRole("dialog", { name: "Add an account" }));
  };
  const set = (s: ReturnType<typeof open>, label: string, value: string) => fireEvent.change(s.getByLabelText(label), { target: { value } });
  const add = (s: ReturnType<typeof open>) => fireEvent.click(s.getByRole("button", { name: "Add" }));

  it("adds a fixed deposit, checking each box", () => {
    seedMoney();
    openPage(<AccountsPage />);
    const s = open();
    add(s);
    expect(s.getByRole("alert").textContent).toBe("Give the account a name.");
    set(s, "Name", "City FD");
    fireEvent.click(s.getByRole("button", { name: "Fixed deposit" }));
    const says = (words: RegExp) => { add(s); expect(s.getByRole("alert").textContent).toMatch(words); };
    says(/Type the deposit/);
    set(s, "Deposit", "1,00,000");
    says(/The rate is a number/);
    set(s, "Rate a year (%)", "7.1");
    set(s, "Months", "1.5");
    says(/Months is a whole number/);
    set(s, "Months", "12");
    set(s, "Started", "");
    says(/Pick the day/);
    set(s, "Started", "2026-12-01");
    set(s, "Bank", "City Bank");
    set(s, "Added up every", "yearly");
    fireEvent.click(s.getByRole("button", { name: "Paid monthly" }));
    fireEvent.click(s.getByRole("switch", { name: "Renews by itself" }));
    fireEvent.click(s.getByRole("switch", { name: "Tax-free" }));
    add(s);
    expect(savedSavings().holdings[1]).toMatchObject({ name: "City FD", bank: "City Bank", categoryId: "fd", taxFree: true, fd: { deposit: 100000, termMonths: 12, start: "2026-12-01", compounding: "yearly", payout: "monthly", autoRenew: false, rates: [{ rate: 7.1, confirmed: true }] } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rows("Fixed deposits")).toHaveLength(1);
  });

  it("adds a fund with what it's worth, and one you type the value of yourself", () => {
    seedMoney();
    openPage(<AccountsPage />);
    let s = open();
    set(s, "Name", "Index fund");
    fireEvent.click(s.getByRole("button", { name: "Mutual fund" }));
    set(s, "Rate a year (%)", "x");
    add(s);
    expect(s.getByRole("alert").textContent).toMatch(/The rate/);
    set(s, "Rate a year (%)", "");
    set(s, "Worth now", "x");
    add(s);
    expect(s.getByRole("alert").textContent).toMatch(/worth/);
    set(s, "Worth now", "50,000");
    add(s);
    expect(rows("Mutual funds")).toEqual(["Index fundRecorded this month₹50,000"]);
    s = open();
    set(s, "Name", "Odd FD");
    fireEvent.click(s.getByRole("button", { name: "Fixed deposit" }));
    fireEvent.click(s.getByRole("switch", { name: "Work out its value for me" }));
    set(s, "Rate a year (%)", "7");
    add(s);
    expect(savedSavings().holdings.at(-1)).toMatchObject({ name: "Odd FD", rate: 7 });
    expect(savedSavings().holdings.at(-1)!.fd).toBeUndefined();
  });

  it("adds the account you spend from, and a kind of your own", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<AccountsPage />);
    let s = open();
    set(s, "Name", "Salary bank");
    set(s, "Worth now", "70000");
    fireEvent.click(s.getByRole("switch", { name: "I spend from this account" }));
    add(s);
    expect(savedSavings().holdings).toMatchObject([{ spend: "bank", balances: [{ value: 70000 }] }]);
    s = open();
    set(s, "Name", "Gold bond");
    fireEvent.click(s.getByRole("button", { name: "New kind of my own" }));
    fireEvent.click(s.getByRole("button", { name: "Add kind" })); // empty: closes again
    fireEvent.click(s.getByRole("button", { name: "New kind of my own" }));
    set(s, "New kind", "Bonds");
    fireEvent.keyDown(s.getByLabelText("New kind"), { key: "Enter" });
    expect(s.getByRole("button", { name: "Bonds" }).getAttribute("aria-pressed")).toBe("true");
    add(s);
    expect(rows("Bonds")).toHaveLength(1);
    s = open();
    fireEvent.click(s.getByRole("button", { name: "New kind of my own" }));
    set(s, "New kind", "bonds");
    fireEvent.click(s.getByRole("button", { name: "Add kind" }));
    expect(savedSavings().categories.filter((c) => c.name.toLowerCase() === "bonds")).toHaveLength(1); // the same one again
  });

  it("takes the everyday part of a bank with a sweep-in FD", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<AccountsPage />);
    const s = open();
    set(s, "Name", "Salary bank");
    expect(s.queryByLabelText("Everyday part")).toBeNull();
    fireEvent.click(s.getByRole("switch", { name: "I spend from this account" }));
    set(s, "Worth now", "2,00,000");
    set(s, "Everyday part", "some");
    add(s);
    expect(s.getByRole("alert").textContent).toMatch(/everyday part, like 25,000/);
    set(s, "Everyday part", "25,000");
    add(s);
    expect(savedSavings().holdings).toMatchObject([{ spend: "bank", everyday: 25000 }]);
  });

  it("knows PPF and NPS are locked, until you say otherwise", () => {
    seedMoney();
    openPage(<AccountsPage />);
    let s = open();
    const locked = () => s.getByRole("switch", { name: "Locked until I’m older" });
    set(s, "Name", "Shares");
    fireEvent.click(s.getByRole("button", { name: "Shares" }));
    expect(locked().getAttribute("aria-checked")).toBe("false");
    set(s, "Name", "NPS Tier 2");
    expect(locked().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(locked());
    add(s);
    expect(savedSavings().holdings.at(-1)).toMatchObject({ name: "NPS Tier 2", locked: false });
    s = open();
    set(s, "Name", "PPF");
    fireEvent.click(s.getByRole("button", { name: "PF or PPF" }));
    add(s);
    expect(savedSavings().holdings.at(-1)).not.toHaveProperty("locked"); // nothing said, so the name and kind decide
  });
});

it("changes the kinds: rename, order, add, remove", () => {
  seedMoney({ savings: { holdings: [SALARY_BANK, { id: "gold", name: "Coins", categoryId: "gold", updatedAt: 1 }] } });
  openPage(<AccountsPage />);
  fireEvent.click(button("Change the kinds"));
  let s = within(screen.getByRole("dialog", { name: "Kinds of savings" }));
  const name = () => s.getByLabelText("Name of Gold") as HTMLInputElement;
  const rename = (v: string) => { fireEvent.change(name(), { target: { value: v } }); fireEvent.blur(name()); };
  rename(" ");
  rename("Gold");
  rename("shares");
  expect(s.getByRole("alert").textContent).toContain("already one");
  expect(name().value).toBe("Gold");
  fireEvent.change(name(), { target: { value: "Gold coins" } });
  fireEvent.keyDown(name(), { key: "Escape" });
  expect(savedSavings().categories.find((c) => c.id === "gold")!.name).toBe("Gold coins");
  fireEvent.click(button("Change the kinds")); // Escape closed it
  s = within(screen.getByRole("dialog", { name: "Kinds of savings" }));
  fireEvent.click(s.getByRole("button", { name: "Remove Gold coins" }));
  expect(s.getByRole("alert").textContent).toContain("still has 1 account");
  fireEvent.click(s.getByRole("button", { name: "Remove Shares" }));
  expect(s.getByRole("alert").textContent).toContain("came with the app");
  fireEvent.click(s.getByRole("button", { name: "Add" }));
  expect(s.getByRole("alert").textContent).toBe("Give it a name.");
  const type = (v: string) => { fireEvent.change(s.getByLabelText("New kind"), { target: { value: v } }); fireEvent.click(s.getByRole("button", { name: "Add" })); };
  type("Shares");
  expect(s.getByRole("alert").textContent).toContain("already one");
  type("Bonds");
  fireEvent.click(s.getByRole("button", { name: "Move Bonds up" }));
  fireEvent.click(s.getByRole("button", { name: "Move Fixed deposits down" }));
  expect(s.getAllByRole("listitem").map((li) => (within(li).getByRole("textbox") as HTMLInputElement).value)).toEqual(["Bank", "Fixed deposits", "Shares", "Mutual funds", "PF and PPF", "Gold coins", "Bonds", "Other"]);
  fireEvent.click(s.getByRole("button", { name: "Remove Bonds" }));
  expect(s.queryByLabelText("Name of Bonds")).toBeNull();
});
