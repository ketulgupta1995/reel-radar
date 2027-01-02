// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { loadAllTxns } from "@/lib/money/money";
import { SALARY_BANK, TODAY, VALUES, button, card, endPage, openPage, savedSavings, savedValue, seedMoney } from "@/test/moneyPage";
import { at, bank, pay, upi, val } from "@/test/money";
import CheckInPage from "../check-in/page";
import MonthPage from "../month/page";
import NowPage from "../page";
import MoneySettingsPage from "./page";

const where = vi.hoisted(() => ({ path: "/money/settings" }));
vi.mock("next/navigation", () => ({ usePathname: () => where.path, useRouter: () => ({ push: vi.fn() }) }));
const names: string[] = [];
beforeEach(() => {
  names.length = 0;
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => {} }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
});
afterEach(() => {
  endPage();
  vi.restoreAllMocks();
});

const now = at(TODAY, "10:00");
const early = at("2026-12-10");
const old = [["2026-12-05", 40000], ["2026-12-20", 30000]] as [string, number][];
const txns = [
  pay("2026-11-05", "Old Shop", 900),
  pay("2026-12-15", "Old Cafe", 700),
  upi("2026-12-12", "Old Import", 800, { batch: `gpay:me:${early}`, updatedAt: now }), // changed today, imported before
  upi("2026-11-20", "New Import", 400, { batch: `gpay:me:${now}` }),
  pay("2026-12-23", "Typed Today", 250, { updatedAt: now }),
];
const values = [...VALUES, val("goal", 60000), val("budget:home", 40000), val("cover:gpay:me:2026-12", 12, { batch: `gpay:me:${early}`, updatedAt: now }), val("cover:gpay:me:2026-11", 30, { batch: `gpay:me:${now}`, updatedAt: now })];
const payees = () => loadAllTxns().map((t) => t.payee).sort();
const sheet = async () => {
  fireEvent.click(button("Start spending fresh"));
  await screen.findByText(/^Deletes payments added before today/);
  return within(screen.getByRole("dialog", { name: "Start spending fresh" }));
};

it("deletes what was added before today after a backup, and leaves the balances alone", async () => {
  seedMoney({ txns, values, savings: { holdings: [bank(old)] } });
  openPage(<MoneySettingsPage />);
  const s = await sheet();
  expect(s.getByText("3 payments")).toBeTruthy();
  expect(s.getByText("2 payments")).toBeTruthy();
  fireEvent.click(s.getByRole("button", { name: /^These stay/ }));
  expect(within(s.getByRole("region", { name: "These stay" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual([expect.stringContaining("Typed Today"), expect.stringContaining("New Import")]);
  // Either list can be put right.
  fireEvent.click(s.getByRole("button", { name: /^Delete Typed Today/ }));
  fireEvent.click(s.getByRole("button", { name: /^These go/ }));
  fireEvent.click(s.getByRole("button", { name: /^Keep Typed Today/ }));
  // The bank's number is needed: the worked-out one leans on what goes.
  const del = () => { fireEvent.click(s.getByRole("button", { name: "Delete 3 payments" })); fireEvent.click(s.getByRole("button", { name: "Delete them" })); };
  del();
  expect(s.getByText("Type the amount, like 80,300.")).toBeTruthy();
  expect([payees().length, names]).toEqual([5, []]);
  fireEvent.change(s.getByLabelText("What does Salary bank show now?"), { target: { value: "28,000" } });
  del();
  await screen.findByText("Deleted 3 payments. What you kept is December so far.");
  expect(names).toEqual(["money-backup-2026-12-24.json"]);
  expect(payees()).toEqual(["New Import", "Typed Today"]);
  expect(savedSavings().holdings[0].balances!.map((b) => b.value)).toEqual([40000, 30000, 28000]);
  expect([savedValue("spend:from"), savedValue("cover:gpay:me:2026-12"), savedValue("cover:gpay:me:2026-11"), savedValue("goal")]).toEqual([1, undefined, 30, 60000]);
});

it("asks for the cash too, and for nothing typed today", async () => {
  const cash = { ...bank([["2026-12-10", 2000]]), id: "cash-in-hand", name: "Cash", spend: "cash" as const };
  seedMoney({ txns, values, savings: { holdings: [SALARY_BANK, cash] } });
  openPage(<MoneySettingsPage />);
  const s = await sheet();
  expect(s.queryByLabelText(/show now/)).toBeNull();
  expect(s.getByLabelText("How much cash do you have now?")).toBeTruthy();
  fireEvent.click(s.getByRole("button", { name: "Close Start spending fresh" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(payees()).toHaveLength(5);
});

it("shows a long list in parts", async () => {
  seedMoney({ txns: Array.from({ length: 25 }, (_, i) => pay("2026-12-02", `Shop ${i}`, 10)), values });
  openPage(<MoneySettingsPage />);
  const s = await sheet();
  const head = s.getByRole("button", { name: /^These go/ });
  fireEvent.click(head);
  expect(s.getAllByRole("listitem")).toHaveLength(20);
  fireEvent.click(s.getByRole("button", { name: "Show more" }));
  expect(s.getAllByRole("listitem")).toHaveLength(25);
  fireEvent.click(head);
  expect(s.queryAllByRole("listitem")).toHaveLength(0);
});

it("changes nothing while offline", async () => {
  seedMoney({ txns, values });
  openPage(<MoneySettingsPage />);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  fireEvent.click(button("Start spending fresh"));
  await screen.findByText(/nothing was changed/);
  fireEvent.click(button("Try again"));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/nothing was changed/));
  expect(payees()).toHaveLength(5);
});

const fresh = (day: string) => [...values, val("spend:from", 1, { at: at(day, "00:00") })];

it("takes what was kept as the whole month so far, without counting the old balances twice", () => {
  where.path = "/money";
  // 30,000 left the bank between two old balances; the payments added today say what all of it was.
  const kept = [pay("2026-12-24", "All of it", 30000, { updatedAt: now })];
  const savings = { holdings: [bank([["2026-12-05", 100000], ["2026-12-20", 70000], ["2026-12-24", 69000]])] };
  seedMoney({ txns: kept, values, savings });
  const before = openPage(<NowPage />);
  expect(card("December").queryByText("₹30,000")).toBeNull(); // counted twice
  before.unmount();
  seedMoney({ txns: kept, values: fresh(TODAY), savings });
  openPage(<NowPage />);
  expect(card("December").getAllByText("₹30,000")).toHaveLength(2); // spent, and left of the plan
  expect(card("December").getByText("of ₹60,000")).toBeTruthy();
});

it("doesn't judge the months before it", () => {
  where.path = "/money/month";
  window.history.replaceState(null, "", "/money/month?month=2026-11");
  seedMoney({ txns: [upi("2026-11-20", "New Import", 400)], values: fresh(TODAY) });
  openPage(<MonthPage />);
  expect(screen.getByRole("region", { name: "Spent" })).toBeTruthy();
  expect(screen.queryByText(/left/i)).toBeNull();
  expect(screen.queryByText(/You kept/)).toBeNull();
  expect(screen.getByText(/so the average skips it/)).toBeTruthy();
});

it("says what a month saved only when it was recorded whole", () => {
  where.path = "/money/check-in";
  const parts = { txns: [pay("2026-12-22", "Cafe", 500)], savings: { holdings: [bank([["2026-12-24", 80000]]), { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 }] }, today: "2027-01-03" };
  const last = (day: string) => {
    seedMoney({ ...parts, values: fresh(day) });
    const { unmount } = openPage(<CheckInPage />);
    fireEvent.change(screen.getByLabelText(/main bank/), { target: { value: "79,000" } });
    const there = !!screen.queryByRole("region", { name: "Your December" });
    unmount();
    return there;
  };
  expect([last("2026-12-24"), last("2027-01-02")]).toEqual([true, false]);
});
