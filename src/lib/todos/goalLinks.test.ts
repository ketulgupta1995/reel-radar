// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { requests, routeFetch } from "@/test/pages";
import { addEntry, setFinished, type BookEntry } from "@/lib/books/booksDoc";
import { finishedBooks, isLinkedEntry, LINKS_EVENT, masteredSongs, measuredGoals, refreshGoalLinks } from "./goalLinks";
import { addTxn, monthKey } from "@/lib/money/money";
import { accountChoices, measureMoney, spendingChoices, syncMoneyGoals } from "./moneyGoals";
import { addGoal, loadGoals } from "./plannerSettings";
import type { Holding, SavingsDoc } from "@/lib/money/savings";

const T = "2026-11-11";
let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  fetchMock = routeFetch();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 11, 9));
});
afterEach(() => vi.useRealTimers());

const book = (id: string, extra: Partial<BookEntry> = {}): BookEntry => ({ id, title: id, author: "", source: "upload", hash: id, addedAt: 1, ...extra });
const finish = (id: string, extra: Partial<BookEntry> = {}) => {
  addEntry(book(id, extra));
  setFinished(id, true);
};
const holding = (id: string, extra: Partial<Holding> = {}): Holding => ({ id, name: `Account ${id}`, categoryId: "savings", updatedAt: 1, ...extra });
const savings = (holdings: Holding[], values: [string, string, number][]) => {
  const doc: SavingsDoc = { categories: [], holdings, snapshots: values.map(([holdingId, month, value]) => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 })), expenses: [], recurring: [], ticks: [] };
  localStorage.setItem("reel-radar-money-savings", JSON.stringify(doc));
};
const goal = { source: "app:savings", accounts: ["a"], start: "2026-09-10" };

it("asks for nothing when no goal is linked", async () => {
  addGoal("Plain");
  await refreshGoalLinks();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(measuredGoals()).toEqual({});
});

it("copies each finished book once, from the goal's start, and no articles", async () => {
  vi.setSystemTime(new Date(2026, 9, 1, 9));
  finish("Old");
  vi.setSystemTime(new Date(2026, 10, 11, 9));
  finish("Emma");
  finish("Post", { source: "article" });
  addEntry(book("Unread"));
  expect((await finishedBooks("2026-11-01")).map((b) => b.name)).toEqual(["Emma"]);
  addGoal("Read", "2026-12-31", { kind: "number", target: 12, unit: "books", source: "app:books", startOn: "2026-11-01" });
  const told = vi.fn();
  window.addEventListener(LINKS_EVENT, told);
  await refreshGoalLinks();
  await refreshGoalLinks();
  window.removeEventListener(LINKS_EVENT, told);
  expect(loadGoals()[0].entries).toEqual([{ id: "book:Emma", date: T, n: 1, name: "Emma" }]);
  expect(isLinkedEntry(loadGoals()[0].entries![0])).toBe(true);
  expect(told).toHaveBeenCalledTimes(2);
  // Money isn't read for a goal about books.
  expect(requests(fetchMock, "/api/sync").some((r) => r.url.searchParams.get("keys")?.includes("money"))).toBe(false);
});

it("keeps Money's numbers out of the goal: only the account id is stored", async () => {
  savings([holding("a")], [["a", "2026-08", 1000], ["a", "2026-10", 91234]]);
  addGoal("Fund", "2026-12-31", { kind: "number", target: 100000, unit: "₹", source: "app:savings", accounts: ["a"], startOn: "2026-09-10" });
  await refreshGoalLinks();
  expect(measuredGoals()[loadGoals()[0].id]!.points!.at(-1)).toEqual({ date: "2026-10-31", total: 90234 });
  const saved = JSON.stringify({ ...localStorage, "reel-radar-money-savings": undefined });
  expect(saved).not.toMatch(/91234|90234|Account a/);
  const sent = requests(fetchMock, "/api/sync").map((r) => String(r.init?.body ?? "") + r.url.search).join();
  expect(sent).not.toMatch(/91234|90234/);
});

it("counts what was added since the start, or the whole balance", () => {
  savings([holding("a"), holding("b")], [["a", "2026-08", 1000], ["a", "2026-09", 1500], ["a", "2026-11", 2500], ["b", "2026-09", 9]]);
  expect(measureMoney(goal, T)!.points!.map((p) => [p.date, p.total])).toEqual([["2026-08-31", 0], ["2026-09-30", 500], ["2026-10-31", 500], [T, 1500]]);
  expect(measureMoney({ ...goal, count: "balance" }, T)!.points!.at(-1)!.total).toBe(2500);
});

it("follows a deposit into the one that renewed it, and names accounts that are gone", () => {
  savings([holding("a", { archivedMonth: "2026-09", renewedTo: "b" }), holding("b")], [["a", "2026-08", 1000], ["a", "2026-09", 1000], ["b", "2026-10", 1700]]);
  const m = measureMoney({ ...goal, accounts: ["a", "gone"] }, T)!;
  expect(m.points!.at(-1)!.total).toBe(700);
  expect(m.missing).toEqual(["gone"]);
});

it("starts from the last known worth when nothing is filled in since, or from nothing at all", () => {
  savings([holding("a")], [["a", "2026-05", 700]]);
  expect(measureMoney(goal, T)!.points).toEqual([{ date: "2026-08-31", total: 0 }]);
  expect(measureMoney({ ...goal, count: "balance" }, T)!.points).toEqual([{ date: "2026-08-31", total: 700 }]);
  savings([holding("a")], []);
  expect(measureMoney(goal, T)).toEqual({ points: [], missing: [] });
  expect(measureMoney({ ...goal, accounts: undefined }, T)!.missing).toEqual([]);
});

it("lists the accounts, largest first, without the closed ones", () => {
  expect(accountChoices(T)).toBeNull();
  expect(measureMoney(goal, T)).toBeNull();
  savings([holding("a"), holding("b"), holding("c", { archivedMonth: "2026-01" })], [["a", "2026-10", 5], ["b", "2026-10", 9]]);
  expect(accountChoices(T)!.map((c) => [c.id, c.value])).toEqual([["b", 9], ["a", 5]]);
});

it("adds up one kind of spending", () => {
  const spend = { source: "app:spending", category: "food", start: "2026-10-05" };
  expect(measureMoney(spend, T)).toBeNull();
  const kind = spendingChoices()[0].id;
  const txn = { date: "2026-11-02", payee: "Cafe", kind: "spend" as const, by: "me" };
  addTxn({ ...txn, amount: 200, category: kind } as unknown as Parameters<typeof addTxn>[0]);
  addTxn({ ...txn, amount: 50, kind: "refund", category: kind } as unknown as Parameters<typeof addTxn>[0]);
  addTxn({ ...txn, amount: 900, category: spendingChoices()[1].id } as unknown as Parameters<typeof addTxn>[0]);
  const amounts = measureMoney({ ...spend, category: kind }, T)!.amounts!;
  expect(amounts.reduce((n, [, v]) => n + v, 0)).toBe(150);
  expect(measureMoney({ ...spend, start: "2026-12-01" }, T)).toEqual({ amounts: [] });
});

it("pulls only the docs its goals need", async () => {
  localStorage.setItem(`reel-radar-${monthKey("2026-08")}`, "[]");
  await syncMoneyGoals([{ source: "app:spending", category: "food", start: "2026-08-05" }], T);
  const keys = requests(fetchMock, "/api/sync").flatMap((r) => (r.url.searchParams.get("keys") ?? "").split(","));
  expect(keys.filter(Boolean).sort()).toEqual(["money-2026-09", "money-2026-10", "money-2026-11"]);
  fetchMock.mockClear();
  await syncMoneyGoals([], T);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("leaves growth out when only what was put in counts, and says so to nobody else", async () => {
  savings([holding("bank", { categoryId: "bank" }), holding("fund", { categoryId: "mutual-funds" })], [["bank", "2026-08", 1000], ["bank", "2026-10", 1500], ["fund", "2026-08", 2000], ["fund", "2026-10", 2900]]);
  localStorage.setItem("reel-radar-money-settings", JSON.stringify({ people: [], rules: [], months: [], values: [{ key: "moved:fund:2026-10", value: 600, updatedAt: 1 }] }));
  const both = { ...goal, accounts: ["bank", "fund"] };
  expect(measureMoney(both, T)!.points!.at(-1)!.total).toBe(1400);
  // The bank kept 500 more; the fund rose 900, of which 600 was put in.
  expect(measureMoney({ ...both, count: "saved" }, T)!.points!.map((p) => p.total)).toEqual([0, 0, 1100]);
  await syncMoneyGoals([{ ...both, count: "saved" }], T);
  expect(requests(fetchMock, "/api/sync").map((r) => r.url.searchParams.get("keys")).join()).toContain("money-settings");
});

it("copies each song mastered in Piano once, by the day it was mastered", async () => {
  const at = (day: number) => new Date(2026, 10, day, 9).getTime();
  const p = { step: 3, tempo: 90, best: 95, at: at(11) };
  localStorage.setItem("reel-radar-piano-settings", JSON.stringify({ songs: { abcdefabcdef: { ...p, mastered: true, masteredAt: at(5) }, early: { ...p, mastered: true, masteredAt: new Date(2026, 9, 1).getTime() }, undated: { ...p, mastered: true }, learning: p }, importedSongs: { abcdefabcdef: { title: "My song", at: 1 } } }));
  expect(await masteredSongs("2026-11-01")).toEqual([{ id: "song:abcdefabcdef", date: "2026-11-05", n: 1, name: "My song" }]);
  addGoal("Songs", "2026-12-31", { kind: "number", target: 12, unit: "songs", source: "app:piano", startOn: "2026-11-01" });
  await refreshGoalLinks();
  await refreshGoalLinks();
  expect(loadGoals()[0].entries!.map((e) => e.name)).toEqual(["My song"]);
  expect(isLinkedEntry(loadGoals()[0].entries![0])).toBe(true);
});
