"use client";

// Piano's practice minutes as a Planner habit. Linking turns a chosen habit into "min" with a daily target
// (plannerSettings.linkLogItem marks it `from: "piano"`, which syncs, so every device sends) and fills in
// every past day Piano has minutes for. After that, each record saved or deleted in Piano puts its day's
// total into that habit. The Planner keeps all days' logs in one doc, so before writing this pulls the
// latest log (and the day's Piano month, so another device's practice counts); when the server can't be
// reached nothing is written, so a stale copy never replaces a log made on another device.
import { loadMonth, loadSettings, monthDocKey, syncPianoHistory } from "./pianoData";
import { dayKey, minutesOf, msByDay } from "./pianoLog";
import { LogItemDef, SETTINGS_DOC as PLANNER_SETTINGS, activeLogItems, linkLogItem, unlinkLogItem } from "@/lib/todos/plannerSettings";
import { syncKeys } from "@/lib/sync";
import { loadDayLog, setLogCount } from "@/lib/todos/todos";

const LOG_DOC = "planner-log";
const OFFLINE = "Couldn't reach the Planner. Check your connection and try again.";
const DELAY = 1500; // a burst of saves (a drill's rounds) sends once

/** The Planner habit Piano fills in, from this device's copy of the Planner settings. */
export const pianoHabit = (): LogItemDef | null => activeLogItems().find((i) => i.from === "piano") ?? null;

/** Pull the Planner's habits (skipped when pulled in the last couple of minutes). False when offline. */
export const syncPlannerHabits = async () => (await syncKeys([PLANNER_SETTINGS])) !== null;

const dayStart = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};

// The minutes practised on each day, over every month this device has.
function minutesByDay(months: string[]): Record<string, number> {
  const records = months.flatMap((doc) => Object.values(loadMonth(doc).items));
  return Object.fromEntries(Object.entries(msByDay(records)).map(([d, ms]) => [d, minutesOf(ms)]));
}

// Every month doc: those the settings list, and any this device holds (in case the list is behind).
function pianoMonths(): string[] {
  const docs = new Set(loadSettings().months.map((m) => `piano-${m}`));
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)?.match(/^reel-radar-(piano-\d{4}-\d{2})$/);
    if (k) docs.add(k[1]);
  }
  return [...docs];
}

const put = (day: string, id: string, minutes: number) => {
  if ((loadDayLog(day).counts?.[id] ?? 0) !== minutes) setLogCount(day, id, minutes);
};

/** Link a Planner habit and fill in the past. Returns why it couldn't, or null. */
export async function linkPianoHabit(id: string, perDay: number): Promise<string | null> {
  if ((await syncKeys([PLANNER_SETTINGS, LOG_DOC], { force: true })) === null) return OFFLINE;
  await syncPianoHistory();
  const problem = linkLogItem(id, "piano", perDay);
  if (problem) return problem;
  const minutes = minutesByDay(pianoMonths());
  for (const [day, n] of Object.entries(minutes)) if (n > 0) put(day, id, n);
  return null;
}

/** Stop filling in the habit; what's already in the Planner stays. */
export async function unlinkPianoHabit(): Promise<string | null> {
  if ((await syncKeys([PLANNER_SETTINGS], { force: true })) === null) return OFFLINE;
  const habit = pianoHabit();
  if (habit) unlinkLogItem(habit.id);
  return null;
}

/** Put one day's Piano minutes into the linked habit. Nothing happens when no habit is linked. */
export async function sendPianoDay(day: string): Promise<void> {
  if (!(await syncPlannerHabits())) return;
  const habit = pianoHabit();
  if (!habit) return;
  const month = monthDocKey(dayStart(day));
  if ((await syncKeys([LOG_DOC, month], { force: true })) === null) return;
  put(day, habit.id, minutesByDay([month])[day] ?? 0);
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** For onSessionChange: send the record's day a moment later, once per burst. */
export function queuePianoDay(startedAt: number): void {
  const day = dayKey(new Date(startedAt));
  clearTimeout(timers.get(day));
  timers.set(
    day,
    setTimeout(() => {
      timers.delete(day);
      void sendPianoDay(day);
    }, DELAY)
  );
}
