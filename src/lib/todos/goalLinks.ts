"use client";

// Goals whose number comes from another app. Books finished in Books are copied into the goal as entries, one per book,
// so one that is listened to again or removed from the library later still counts once; songs mastered in Piano the same
// way. Money's numbers are never
// copied: they are worked out from Money's own copy in this browser and held in memory here (lib/todos/moneyGoals.ts).
import { goalStart, type MeasuredGoals } from "./goalProgress";
import { BOOKS_SOURCE, fromMoney, keepsEntries, type GoalEntry } from "./goals";
import { activeGoals, addGoalEntries, loadGoals, SETTINGS_DOC, type Goal } from "./plannerSettings";
import { syncKeys } from "@/lib/sync";
import { getTodayDate, toDateString } from "./todos";

export const LINKS_EVENT = "planner-goal-links";
let measured: MeasuredGoals = {};
export const measuredGoals = (): MeasuredGoals => measured;

const bookEntry = (id: string) => `book:${id}`;
const songEntry = (id: string) => `song:${id}`;
// Came from Books or Piano, so it is left out of the count rather than removed (it would only come back).
export const isLinkedEntry = (e: GoalEntry) => /^(book|song):/.test(e.id);

// Books finished from `from` on, on this device's copy of the library, last finished first. Articles don't count.
export async function finishedBooks(from: string, sync = false): Promise<GoalEntry[]> {
  const { loadShelf, syncBooks } = await import("@/lib/books/booksDoc");
  if (sync) await syncBooks();
  return loadShelf()
    .finished.filter((b) => b.entry.source !== "article")
    .map((b) => ({ id: bookEntry(b.entry.id), date: toDateString(new Date(b.finishedAt!)), n: 1, name: b.entry.title }))
    .filter((e) => e.date >= from);
}

// Songs mastered in Piano from `from` on, on this device's copy, last first. One mastered before Piano kept the day has no
// day to count on, so it's left out.
export async function masteredSongs(from: string, sync = false): Promise<GoalEntry[]> {
  const [{ loadSettings, SETTINGS_DOC: PIANO_SETTINGS }, { SONGS }] = await Promise.all([import("@/lib/piano/pianoData"), import("@/lib/piano/pianoSongLibrary")]);
  if (sync) await syncKeys([PIANO_SETTINGS]);
  const { songs, importedSongs } = loadSettings();
  const titles = new Map(SONGS.map((s) => [s.id, s.title]));
  return Object.entries(songs)
    .flatMap(([id, p]) => (p.masteredAt ? [{ id: songEntry(id), date: toDateString(new Date(p.masteredAt)), n: 1, name: titles.get(id) ?? importedSongs[id]?.title ?? "A song" }] : []))
    .filter((e) => e.date >= from)
    .sort((a, b) => b.date.localeCompare(a.date));
}

const linkedGoals = () => activeGoals(loadGoals()).filter((g) => !g.doneAt && (keepsEntries(g) || fromMoney(g)));
export const moneyGoal = (g: Goal) => ({ ...g, start: goalStart(g) });

// Read the linked apps again and tell the screens (LINKS_EVENT). Only the apps a goal is linked to are loaded or
// synced, and `syncKeys` skips what was pulled in the last couple of minutes.
export async function refreshGoalLinks(): Promise<void> {
  const goals = linkedGoals();
  if (!goals.length) {
    measured = {};
    return;
  }
  const today = getTodayDate();
  const kept = goals.filter(keepsEntries);
  for (const source of new Set(kept.map((g) => g.source))) {
    const own = kept.filter((g) => g.source === source);
    const found = await (source === BOOKS_SOURCE ? finishedBooks : masteredSongs)(own.map(goalStart).sort()[0], true);
    // Written only onto the latest goals, so a stale copy here can't replace a change made on another device.
    if (found.length && (await syncKeys([SETTINGS_DOC])) !== null)
      for (const g of own) addGoalEntries(g.id, found.filter((e) => e.date >= goalStart(g) && !(g.by && e.date > g.by)));
  }
  const money = goals.filter(fromMoney).map(moneyGoal);
  const next: MeasuredGoals = {};
  if (money.length) {
    const { measureMoney, syncMoneyGoals } = await import("./moneyGoals");
    await syncMoneyGoals(money, today);
    for (const g of money) next[g.id] = measureMoney(g, today);
  }
  measured = next;
  window.dispatchEvent(new Event(LINKS_EVENT));
}
