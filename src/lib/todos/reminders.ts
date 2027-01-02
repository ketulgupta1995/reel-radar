import type { LogItemDef } from "@/lib/todos/plannerSettings";
import type { DailyTask, DayLog, Todo } from "@/lib/todos/todos";

// Rules shared by the planner page and the server that sends reminders. lib/todos/todos.ts is client-only,
// so anything the server also needs lives here and is re-exported from there.

export const DEFAULT_DURATION = 60;
export const REMINDER_LEADS = [0, 5, 10, 15]; // minutes before a block starts

export const weekday = (date: string): number => new Date(date + "T00:00:00").getDay();

// How a task repeats. At most one field is set (see normalizeRepeat in lib/todos/todos.ts); none means every day.
export type RepeatRule = {
  days?: number[]; // on these weekdays (0 = Sunday)
  every?: number; // every N days, counted from the task's startDate
  monthDay?: number; // on this day of each month; shorter months use their last day
  timesPerWeek?: number; // any day, until it's been done this many times that week (Monday to Sunday)
  after?: number; // this many days after it was last done; once it's back it shows every day until it's done again
};

const dayNumber = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

const addDays = (date: string, n: number) => new Date((dayNumber(date) + n) * 86400000).toISOString().slice(0, 10);

// The day an `after` task comes back: counted from when it was last done, or its first day while it never has been.
export const backOn = (task: DailyTask): string => (task.lastDone && task.after ? addDays(task.lastDone, task.after) : task.startDate);

// An `after` task once its copy on `date` was ticked or unticked. `prevDone` lets a tick made by mistake be taken back.
// The same task back means nothing changed.
export function withDone(task: DailyTask, date: string, done: boolean): DailyTask {
  if (!task.after) return task;
  const { lastDone, prevDone, ...rest } = task;
  if (done) return lastDone && lastDone >= date ? task : { ...rest, lastDone: date, ...(lastDone ? { prevDone: lastDone } : {}) };
  return lastDone === date ? { ...rest, ...(prevDone ? { lastDone: prevDone } : {}) } : task;
}

export function repeatsOn(task: DailyTask, date: string): boolean {
  if (task.after) return date >= backOn(task);
  if (task.monthDay) {
    const [y, m, d] = date.split("-").map(Number);
    return d === Math.min(task.monthDay, new Date(y, m, 0).getDate());
  }
  if (task.every) return (dayNumber(date) - dayNumber(task.startDate)) % task.every === 0;
  return !task.days || task.days.includes(weekday(date));
}

// The Monday to Sunday containing `date`.
export function weekOf(date: string): string[] {
  const [y, m, d] = date.split("-").map(Number);
  const back = (weekday(date) + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(y, m - 1, d - back + i);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  });
}

// Daily tasks that belong on `date` but have no copy in `todos` yet. `doneInWeek` says how many
// other days of `date`'s week a task was done, which ends a "times a week" task once it's met.
export function missingDailyTasks(tasks: DailyTask[], todos: Todo[], date: string, doneInWeek: (task: DailyTask) => number = () => 0): DailyTask[] {
  const present = new Set(todos.map((t) => t.dailyId).filter(Boolean));
  return tasks.filter(
    (d) =>
      d.startDate <= date &&
      repeatsOn(d, date) &&
      !present.has(d.id) &&
      !d.skipDates?.includes(date) &&
      !(d.timesPerWeek && doneInWeek(d) >= d.timesPerWeek)
  );
}

// A repeating task's copy for one day. The id is fixed per task and day, so two devices (or the server) making the same
// day's copy agree on one todo.
export const dailyCopy = (d: DailyTask, date: string): Todo => ({
  id: `${d.id}:${date}`,
  text: d.text,
  completed: false,
  createdAt: new Date(date + "T00:00:00").toISOString(),
  dailyId: d.id,
  ...(d.note ? { note: d.note } : {}),
  ...(d.subtasks?.length ? { subtasks: d.subtasks.map((text) => ({ id: crypto.randomUUID(), text, done: false })) } : {}),
  ...(d.priority ? { priority: d.priority } : {}),
  ...(d.tag ? { tag: d.tag } : {}),
  ...(d.goalId ? { goalId: d.goalId } : {}),
  ...(d.start !== undefined ? { start: d.start, duration: d.duration ?? DEFAULT_DURATION } : {}),
  ...(d.travel ? { travel: d.travel } : {}),
});

export const fmtTime = (mins: number): string => {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "AM" : "PM"}`;
};

// When to leave for a task with a time: its start, less the time it takes to get there.
export const leaveAt = (t: Todo): number => Math.max(0, t.start! - (t.travel ?? 0));

// Unfinished scheduled todos starting (or, with travel time, to leave for) within the next `lead` minutes of `now` (minutes since midnight),
// or that started up to `late` minutes ago. One put off with "10 min later" stays quiet until then.
export function dueReminders(todos: Todo[], now: number, lead: number, late = 0): Todo[] {
  return todos.filter((t) => !t.completed && t.start !== undefined && now >= Math.max(leaveAt(t) - lead, t.later ?? 0) && now <= t.start + late);
}

// Identifies one reminder. The page and the server use it as the notification's tag, so when both
// fire, the second replaces the first; a task moved to a new time gets a new reminder.
export const reminderKey = (date: string, t: Todo) => `${date}:${t.id}:${t.start}`;

export function reminderBody(t: Todo, now: number): string {
  const mins = t.start! - now;
  const leave = leaveAt(t) - now;
  const lead = t.travel && mins > 0 ? (leave > 0 ? `Leave in ${leave} min` : "Time to leave") : mins > 0 ? `In ${mins} min` : mins < 0 ? `Started ${-mins} min ago` : "Starting now";
  const when = `${lead} · ${fmtTime(t.start!)}–${fmtTime(t.start! + (t.duration ?? DEFAULT_DURATION))}`;
  return t.note ? `${when}\n${t.note}` : when;
}

// ---------------- Buttons on a notification ----------------

export type ReminderAct = "done" | "later" | "tomorrow";
export type ReminderButton = { action: ReminderAct; title: string };
// What the buttons act on: a task on a day (`start`: its time when the reminder went out), or a habit to tick.
export type ReminderOn = { date: string; id: string; start?: number; habit?: true };
export type WithButtons = { actions?: ReminderButton[]; on?: ReminderOn };

export const LATER = 10; // minutes "10 min later" moves a block
const DONE: ReminderButton = { action: "done", title: "Done" };
const TOMORROW: ReminderButton = { action: "tomorrow", title: "Tomorrow" };

// Most useful first: Chrome shows only the first two. A calendar event isn't something to tick or move, and a repeating
// task has its own copy tomorrow.
export function taskButtons(date: string, t: Todo, ended = false): WithButtons {
  if (t.calendarId) return {};
  const actions = [DONE, ...(ended ? [] : [{ action: "later" as const, title: `${LATER} min later` }]), ...(t.dailyId ? [] : [TOMORROW])];
  return { actions, on: { date, id: t.id, start: t.start } };
}

// ---------------- Habits ----------------
// How a day-log item did on a day. plannerHabits.ts builds on these and re-exports them.

export const WATER_ID = "water"; // see plannerSettings

// done: target met. partial: some, short of a daily number. missed: not met (or over an at-most limit).
// off: a weekday the target doesn't cover. none: not judged on its own (a weekly habit's untouched day,
// or an at-most habit's day with nothing in the log at all).
export type DayStatus = "done" | "partial" | "missed" | "off" | "none";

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

// The habits whose own time (`remindAt`) is now, or up to `late` minutes ago, and that still need doing: not on a day
// off, not once the target (or the week's) is met. An at-most habit has nothing to do, so it never reminds. An item
// marked removed is skipped, apart from water, which is always stored that way.
export type HabitReminder = { key: string; title: string; body: string } & WithButtons;
export function dueHabits(date: string, items: LogItemDef[], logs: Record<string, DayLog>, now: number, late = 0): HabitReminder[] {
  return habitsAt(items, now, late).flatMap((item) => {
    const t = item.target;
    const log = logs[date];
    const status = dayStatus(log, item, date);
    if (status === "done" || status === "off") return [];
    if (t?.kind === "week" && weekOf(date).filter((d) => valueOf(logs[d], item)).length >= t.n) return [];
    const value = valueOf(log, item);
    const body = value && t?.n ? `${value.toLocaleString("en-IN")} of ${t.n.toLocaleString("en-IN")}${item.unit ? ` ${item.unit}` : ""} so far` : "Not done yet today";
    return [{ key: `${date}:habit:${item.id}:${item.remindAt}`, title: item.label, body, ...(item.kind === "tick" ? { actions: [DONE], on: { date, id: item.id, habit: true as const } } : {}) }];
  });
}

// The items whose time has come, done or not: the server reads the day log only when there are any.
export const habitsAt = (items: LogItemDef[], now: number, late = 0): LogItemDef[] =>
  items.filter((i) => i.remindAt !== undefined && (!i.removed || i.id === WATER_ID) && i.target?.kind !== "atMost" && now >= i.remindAt && now <= i.remindAt + late);

// ---------------- Checks: the planner steps in ----------------

// A few moments a day when the planner asks something, on top of the reminder before each block: plan the day, a block
// that ended unticked, falling behind, and what's left at night. Minutes since midnight on the device's clock.
export type Checks = { morning: number; night: number };
export const DEFAULT_CHECKS: Checks = { morning: 8 * 60 + 30, night: 21 * 60 + 30 };
export const validChecks = (c: unknown): c is Checks => {
  const { morning, night } = (c ?? {}) as Partial<Checks>;
  return Number.isInteger(morning) && Number.isInteger(night) && morning! >= 0 && night! < 24 * 60 && morning! < night!;
};

export type CheckAct = "plan" | "ended" | "replan" | "night"; // what tapping it opens
export const CHECK_ACTS: readonly CheckAct[] = ["plan", "ended", "replan", "night"];
export type Check = { key: string; title: string; body: string; act: CheckAct } & WithButtons;

const endOf = (t: Todo) => t.start! + (t.duration ?? DEFAULT_DURATION);
const MAX_ENDED = 3; // a day, so that with the morning, the night and two re-plans it stays near 6
const MAX_BEHIND = 2;
const AFTER_END = 2; // minutes to tick a block before being asked

// Blocks that ended without being ticked. A calendar event isn't something to tick, so it's never missed.
export const missedBlocks = (todos: Todo[], now: number): Todo[] => todos.filter((t) => !t.completed && !t.calendarId && t.start !== undefined && endOf(t) <= now);

// The checks to send now. `sent` holds the keys already sent; `late` is how long after its moment one still goes out.
export function dueChecks(date: string, todos: Todo[], now: number, checks: Checks, sent: Iterable<string>, late: number): Check[] {
  const had = [...sent];
  const count = (prefix: string) => had.filter((k) => k.startsWith(`${date}:${prefix}:`)).length;
  const fresh = (at: number) => now >= at && now <= at + late;
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const open = todos.filter((t) => !t.completed);
  const out: Check[] = [];
  if (fresh(checks.morning)) {
    const loose = open.filter((t) => t.start === undefined).length;
    const body = !open.length ? "Nothing planned yet. Take 2 minutes to choose what matters." : loose ? `${plural(loose, "task")} without a time. See a plan that fits your day.` : `${plural(open.length, "task")} planned. Have a quick look.`;
    out.push({ key: `${date}:plan`, title: "Plan today", body, act: "plan" });
  }
  // Repeating tasks aren't owed: tomorrow has its own copy.
  const left = open.filter((t) => !t.dailyId && !t.calendarId).length;
  if (fresh(checks.night) && left) out.push({ key: `${date}:night`, title: `${left} left today`, body: "Where should they go? Then plan tomorrow.", act: "night" });

  const busy = todos.some((t) => t.calendarId && t.start !== undefined && t.start <= now && now < endOf(t));
  if (now > checks.morning && now < checks.night && !busy) {
    const missed = missedBlocks(todos, now);
    const just = missed.find((t) => fresh(endOf(t) + AFTER_END));
    if (just && missed.length > 1) {
      if (count("behind") < MAX_BEHIND) out.push({ key: `${date}:behind:${just.id}:${endOf(just)}`, title: `${missed.length} blocks not done`, body: "What got in the way? Re-plan the rest of the day.", act: "replan" });
    } else if (just && count("end") < MAX_ENDED) {
      out.push({ key: `${date}:end:${just.id}:${endOf(just)}`, title: `Did you finish “${just.text}”?`, body: "Tick it, give it more time, or move it.", act: "ended", ...taskButtons(date, just, true) });
    }
  }
  return out.filter((c) => !had.includes(c.key));
}

// ---------------- Money's reminders ----------------
// Picked per device in Money's Settings and sent with its subscription. They say no amount, no name and no bill.

export type MoneyAsks = { statements: boolean; balance: boolean; bills: boolean };
export const NO_MONEY_ASKS: MoneyAsks = { statements: false, balance: false, bills: false };
export const MONEY_AT = 9 * 60; // when they come, on the device's clock
const MONEY_FOR = 60; // minutes they still go out after that, for a late or missed run

export const validMoneyAsks = (v: unknown): v is MoneyAsks =>
  !!v && typeof v === "object" && (["statements", "balance", "bills"] as const).every((k) => typeof (v as MoneyAsks)[k] === "boolean");

export const moneyTime = (minutes: number) => minutes >= MONEY_AT && minutes < MONEY_AT + MONEY_FOR;

// The ones that only need the calendar: the bank statement on the 1st and 15th, and what FDs and funds are worth (`balance`, the
// name devices already send) on the 1st.
export function dueMoneyAsks(date: string, minutes: number, asks: MoneyAsks): { key: string; title: string; body: string }[] {
  if (!moneyTime(minutes)) return [];
  return [
    ...(asks.statements && /-(01|15)$/.test(date) ? [{ key: `${date}:money-statements`, title: "Import your bank statement", body: "Then your spending is complete." }] : []),
    ...(asks.balance && date.endsWith("-01") ? [{ key: `${date}:money-balance`, title: "Record your funds and other accounts", body: "Once a month, about two minutes." }] : []),
  ];
}
