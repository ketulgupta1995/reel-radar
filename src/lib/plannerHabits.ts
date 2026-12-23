// Habits: how a day-log item is going against its target (pure). An item without a target counts a day
// as done when it's ticked or has a count, as before targets existed. See LogTarget in plannerSettings.
import { WATER_ID, type LogItemDef } from "./plannerSettings";
import { weekStart } from "./plannerStats";
import { shiftDate, weekday, type DayLog } from "./todos";

// done: target met. partial: some, short of a daily number. missed: not met (or over an at-most limit).
// off: a weekday the target doesn't cover. none: not judged on its own (a weekly habit's untouched day,
// or an at-most habit's day with nothing in the log at all).
export type DayStatus = "done" | "partial" | "missed" | "off" | "none";
export type Streak = { n: number; unit: "day" | "week" };

const MAX_DAYS = 366;
const MAX_WEEKS = 104;

// Water as a habit: its own tile, its amount in DayLog.water, and its goal from waterGoal().
export const waterItem = (goal: number): LogItemDef => ({ id: WATER_ID, label: "Water", kind: "number", unit: "ml", order: -1, target: { kind: "daily", n: goal } });

// The day's amount for a number item (water included), or 1 for a tick; undefined when nothing's logged.
export function valueOf(log: DayLog | undefined, item: LogItemDef): number | undefined {
  if (item.id === WATER_ID) return log?.water || undefined;
  if (item.kind === "number") return log?.counts?.[item.id] || undefined;
  return log?.ticks?.[item.id] ? 1 : undefined;
}

export function dayStatus(log: DayLog | undefined, item: LogItemDef, date: string): DayStatus {
  const t = item.target;
  if (t && t.kind !== "week" && t.days && !t.days.includes(weekday(date))) return "off";
  const v = valueOf(log, item);
  if (t?.kind === "week") return v ? "done" : "none";
  if (t?.kind === "atMost") return !log ? "none" : (v ?? 0) <= t.n ? "done" : "missed";
  if (item.kind === "number" && t?.n) return !v ? "missed" : v >= t.n ? "done" : "partial";
  return v ? "done" : "missed";
}

// The habits done on a day, with when (minutes after midnight), for the timeline: a tick, or a number that has met its
// target (`note` is its amount). One without a time (filled in on a later day) isn't placed.
export type HabitDone = { id: string; label: string; at: number; note?: string };
export function habitsDone(log: DayLog, items: LogItemDef[], date: string): HabitDone[] {
  return items.flatMap((item): HabitDone[] => {
    if (item.kind === "tick") {
      const at = log.ticks?.[item.id]?.at;
      return at === undefined ? [] : [{ id: item.id, label: item.label, at }];
    }
    const at = log.countsAt?.[item.id];
    const value = valueOf(log, item);
    const status = dayStatus(log, item, date);
    if (at === undefined || !value || status === "partial" || status === "missed") return [];
    return [{ id: item.id, label: item.label, at, note: `${value.toLocaleString("en-IN")}${item.unit ? ` ${item.unit}` : ""}` }];
  });
}

// Ticks in the Monday-to-Sunday week holding `date`.
export function weekCount(logs: Record<string, DayLog>, item: LogItemDef, date: string): number {
  const start = weekStart(date);
  let n = 0;
  for (let i = 0; i < 7; i++) if (valueOf(logs[shiftDate(start, i)], item)) n++;
  return n;
}

// The run ending on `date`, in days, or in weeks for a weekly habit. The day (or week) holding `date` is
// still open, so not having met the target yet doesn't break the run. Days the target doesn't cover are
// skipped over.
export function habitStreak(logs: Record<string, DayLog>, item: LogItemDef, date: string): Streak {
  const t = item.target;
  if (t?.kind === "week") {
    let week = weekStart(date);
    if (weekCount(logs, item, week) < t.n) week = shiftDate(week, -7);
    let n = 0;
    while (n < MAX_WEEKS && weekCount(logs, item, week) >= t.n) {
      n++;
      week = shiftDate(week, -7);
    }
    return { n, unit: "week" };
  }
  let d = date;
  if (dayStatus(logs[d], item, d) !== "done") d = shiftDate(d, -1);
  let n = 0;
  for (let i = 0; i < MAX_DAYS; i++, d = shiftDate(d, -1)) {
    const s = dayStatus(logs[d], item, d);
    if (s === "off") continue;
    if (s !== "done") break;
    n++;
  }
  return { n, unit: "day" };
}

// The run from `from` to `to` that lasted longest, in the same unit as habitStreak. The week (or day)
// holding `to` counts once it's met.
export function bestStreak(logs: Record<string, DayLog>, item: LogItemDef, from: string, to: string): Streak {
  const t = item.target;
  let best = 0;
  let run = 0;
  if (t?.kind === "week") {
    for (let w = weekStart(from); w <= to; w = shiftDate(w, 7)) {
      run = weekCount(logs, item, w) >= t.n ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return { n: best, unit: "week" };
  }
  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    const s = dayStatus(logs[d], item, d);
    if (s === "off") continue;
    run = s === "done" ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { n: best, unit: "day" };
}

// The share (0-100) of days from `from` to `to` that met the target, leaving out days off and days not
// judged; for a weekly habit, the share of its weeks that did. The day or week holding `to` only counts
// once it's met, as it isn't over yet. null when nothing in the range is judged.
export function habitRate(logs: Record<string, DayLog>, item: LogItemDef, from: string, to: string): number | null {
  const t = item.target;
  let met = 0;
  let judged = 0;
  if (t?.kind === "week") {
    const current = weekStart(to);
    for (let w = weekStart(from); w <= to; w = shiftDate(w, 7)) {
      const ok = weekCount(logs, item, w) >= t.n;
      if (w === current && !ok) continue;
      judged++;
      if (ok) met++;
    }
  } else {
    for (let d = from; d <= to; d = shiftDate(d, 1)) {
      const s = dayStatus(logs[d], item, d);
      if (s === "off" || s === "none" || (d === to && s !== "done")) continue;
      judged++;
      if (s === "done") met++;
    }
  }
  return judged ? Math.round((met / judged) * 100) : null;
}

// One cell per day from `from` to `to`: how the day went, its amount (1 for a tick) and a tick's time.
export type HabitCell = { date: string; status: DayStatus; value?: number; at?: number };
export function habitCells(logs: Record<string, DayLog>, item: LogItemDef, from: string, to: string): HabitCell[] {
  const out: HabitCell[] = [];
  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    const value = valueOf(logs[d], item);
    const at = item.kind === "tick" ? logs[d]?.ticks?.[item.id]?.at : undefined;
    out.push({ date: d, status: dayStatus(logs[d], item, d), ...(value !== undefined ? { value } : {}), ...(at !== undefined ? { at } : {}) });
  }
  return out;
}

// What a tile shows against the target: the day's amount, or this week's ticks, out of the target.
export type HabitProgress = { value: number; of: number; per: "day" | "week"; over: boolean } | null;

export function habitProgress(logs: Record<string, DayLog>, item: LogItemDef, date: string): HabitProgress {
  const t = item.target;
  if (t?.kind === "week") return { value: weekCount(logs, item, date), of: t.n, per: "week", over: false };
  if (item.kind !== "number" || !t || (t.kind === "daily" && !t.n)) return null;
  const value = valueOf(logs[date], item) ?? 0;
  return { value, of: t.n ?? 0, per: "day", over: t.kind === "atMost" && value > t.n };
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Monday first, as the week runs.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const dayList = (days: number[]) => WEEK_ORDER.filter((d) => days.includes(d)).map((d) => DAY_SHORT[d]).join(" ");

// "Mon Wed Fri", "5× a week", "10,000 steps a day", "at most 2 a day · Mon Tue"; "" without a target.
export function targetLabel(item: LogItemDef): string {
  const t = item.target;
  if (!t) return "";
  if (t.kind === "week") return `${t.n}× a week`;
  const days = t.days ? dayList(t.days) : "";
  if (item.kind === "tick") return days;
  const amount = `${t.n!.toLocaleString("en-IN")}${item.unit ? ` ${item.unit}` : ""}`;
  return [t.kind === "atMost" ? `at most ${amount} a day` : `${amount} a day`, days].filter(Boolean).join(" · ");
}

// The Habits section's summary tiles, over the habits that have a target (water included when passed).
export type HabitSummary = {
  rate: number | null; // the average of each habit's habitRate
  perfect: number; // days on which every habit judged that day was met
  longest: { item: LogItemDef; streak: Streak } | null; // the longest current run
  weakest: { item: LogItemDef; rate: number } | null; // the lowest rate, when two or more habits have one
};
export function habitSummary(logs: Record<string, DayLog>, items: LogItemDef[], from: string, to: string): HabitSummary {
  const habits = items.filter((i) => i.target);
  const rates = habits.flatMap((item) => {
    const rate = habitRate(logs, item, from, to);
    return rate === null ? [] : [{ item, rate }];
  });
  let perfect = 0;
  for (let d = from; d <= to; d = shiftDate(d, 1)) {
    const judged = habits.map((item) => dayStatus(logs[d], item, d)).filter((s) => s !== "off" && s !== "none");
    if (judged.length && judged.every((s) => s === "done")) perfect++;
  }
  let longest: HabitSummary["longest"] = null;
  for (const item of habits) {
    const streak = habitStreak(logs, item, to);
    if (streak.n > 0 && (!longest || streak.n > longest.streak.n)) longest = { item, streak };
  }
  return {
    rate: rates.length ? Math.round(rates.reduce((n, r) => n + r.rate, 0) / rates.length) : null,
    perfect,
    longest,
    weakest: rates.length > 1 ? rates.reduce((w, r) => (r.rate < w.rate ? r : w)) : null,
  };
}
