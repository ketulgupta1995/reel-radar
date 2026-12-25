import { ConflictError, readDoc, writeDoc } from "@/lib/docStore";
import { pushedFrom } from "@/lib/todos/postpone";
import { localClock, validTimeZone } from "@/lib/todos/pushReminders";
import { DEFAULT_DURATION, LATER, dailyCopy, missingDailyTasks, withDone, type ReminderAct, type ReminderOn } from "@/lib/todos/reminders";
import type { LogItemDef } from "@/lib/todos/plannerSettings";
import type { DailyTask, DayLog, Todo } from "@/lib/todos/todos";

// The server side of a notification's buttons: public/sw.js calls /api/push/act, which changes the synced planner docs
// the way the planner would. Every change gets a fresh `updatedAt`, so devices merge it like an edit made elsewhere.

export type ActRequest = ReminderOn & { act: ReminderAct; timeZone: string };
type MonthItem = { date: string; pos: number; todo: Todo; updatedAt: number };
type LogItem = { date: string; log: DayLog; updatedAt: number };

const DAY_END = 24 * 60;

// Checked, or null if anything about it is off.
export function parseAct(body: unknown): ActRequest | null {
  const { act, date, id, start, habit, timeZone } = (body ?? {}) as Record<string, unknown>;
  if (act !== "done" && act !== "later" && act !== "tomorrow") return null;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return null;
  if (typeof id !== "string" || !id || id.length > 1100 || !validTimeZone(timeZone)) return null;
  if (start !== undefined && !(Number.isInteger(start) && (start as number) >= 0 && (start as number) < DAY_END)) return null;
  if (habit && act !== "done") return null;
  return { act, date, id, timeZone, ...(start !== undefined ? { start: start as number } : {}), ...(habit ? { habit: true } : {}) };
}

// Change a doc's items, on the latest copy, trying again if a device wrote first. `change` returns null when what it
// was asked about isn't there any more; then nothing is written and this is false. The same list back costs no write.
async function changeItems<T>(key: string, change: (items: T[]) => T[] | null | Promise<T[] | null>): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    const doc = await readDoc(key);
    const data = doc && "data" in doc ? (doc.data as { items?: T[] }) : {};
    const items = data.items ?? [];
    const next = await change(items);
    if (!next) return false;
    if (next === items) return true;
    try {
      await writeDoc(key, { ...data, items: next }, doc?.etag ?? null);
      return true;
    } catch (err) {
      if (!(err instanceof ConflictError) || attempt === 3) throw err;
    }
  }
}

const monthKey = (date: string) => `planner-${date.slice(0, 7)}`;
const nextDay = (date: string) => new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
const nextPos = (items: MonthItem[], date: string) => Math.max(-1, ...items.filter((i) => i.date === date).map((i) => i.pos)) + 1;

// The task on its day. A repeating task has no copy until the planner is opened that day, so one is made here.
async function findTask(items: MonthItem[], { date, id }: ReminderOn): Promise<MonthItem | null> {
  const there = items.find((i) => i.date === date && i.todo.id === id);
  if (there) return there;
  const doc = await readDoc("planner-daily");
  const daily = doc && "data" in doc ? ((doc.data as { items?: { task: DailyTask }[] }).items ?? []).map((i) => i.task) : [];
  const task = missingDailyTasks(daily, items.filter((i) => i.date === date).map((i) => i.todo), date).find((d) => `${d.id}:${date}` === id);
  return task ? { date, pos: nextPos(items, date), todo: dailyCopy(task, date), updatedAt: 0 } : null;
}

async function tickHabit({ date, id }: ReminderOn, clock: { date: string; minutes: number }, now: number): Promise<boolean> {
  const settings = await readDoc("planner-settings");
  const items = settings && "data" in settings ? ((settings.data as { logItems?: { value: LogItemDef }[] }).logItems ?? []) : [];
  if (!items.some(({ value: v }) => v.id === id && v.kind === "tick" && !v.removed)) return false;
  return changeItems<LogItem>("planner-log", (logs) => {
    const old = logs.find((l) => l.date === date)?.log ?? {};
    if (old.ticks?.[id]) return logs;
    // When it was done is only kept for a tick made on the day itself.
    const log: DayLog = { ...old, ticks: { ...old.ticks, [id]: clock.date === date ? { at: clock.minutes } : {} } };
    return [...logs.filter((l) => l.date !== date), { date, log, updatedAt: now }];
  });
}

// Do what the button says. False when the task or habit isn't there as the notification knew it.
export async function applyAct(req: ActRequest, now = Date.now()): Promise<boolean> {
  const clock = localClock(req.timeZone, now);
  if (req.habit) return tickHabit(req, clock, now);

  const { act, date, id } = req;
  const replace = (items: MonthItem[], item: MonthItem, todo: Todo) => [...items.filter((i) => i.todo.id !== id), { ...item, todo, updatedAt: now }];

  if (act === "tomorrow") {
    // Tapped after midnight, the day after the reminder's is already today.
    const to = nextDay(date) > clock.date ? nextDay(date) : clock.date;
    const move = (item: MonthItem, items: MonthItem[]): MonthItem => {
      const { start: _s, later: _l, order: _o, ...rest } = item.todo;
      return { date: to, pos: nextPos(items, to), todo: pushedFrom(rest, date), updatedAt: now };
    };
    const movable = (item: MonthItem | undefined) => (item && !item.todo.completed && !item.todo.dailyId ? item : null);
    const at = (items: MonthItem[]) => movable(items.find((i) => i.date === date && i.todo.id === id));
    const without = (items: MonthItem[]) => items.filter((i) => i.todo.id !== id);
    if (monthKey(to) === monthKey(date)) {
      return changeItems<MonthItem>(monthKey(date), (items) => {
        const item = at(items);
        return item && [...without(items), move(item, items)];
      });
    }
    // Into the next month's doc first: if the second write fails the task is in both, never in neither, and trying again
    // puts it right.
    const doc = await readDoc(monthKey(date));
    const item = at(doc && "data" in doc ? ((doc.data as { items?: MonthItem[] }).items ?? []) : []);
    if (!item) return false;
    await changeItems<MonthItem>(monthKey(to), (items) => [...without(items), move(item, items)]);
    await changeItems<MonthItem>(monthKey(date), without);
    return true;
  }

  let dailyId: string | undefined;
  const changed = await changeItems<MonthItem>(monthKey(date), async (items) => {
    const item = await findTask(items, req);
    if (!item) return null;
    const { todo } = item;
    dailyId = todo.dailyId;
    if (act === "done") return todo.completed ? items : replace(items, item, { ...todo, completed: true, doneAt: now });
    // Later: only the block the reminder was about, still at that time, on the same day.
    if (todo.completed || todo.start === undefined || todo.start !== req.start || clock.date !== date) return null;
    const start = Math.min(Math.max(todo.start, clock.minutes) + LATER, DAY_END - 5);
    const duration = Math.min(todo.duration ?? DEFAULT_DURATION, DAY_END - start);
    return replace(items, item, { ...todo, start, duration, later: Math.min(clock.minutes + LATER, start) });
  });
  // One that comes back some days after it was done starts counting again.
  if (changed && act === "done" && dailyId)
    await changeItems<{ task: DailyTask; updatedAt: number }>("planner-daily", (items) => {
      const old = items.find((i) => i.task.id === dailyId);
      const task = old && withDone(old.task, date, true);
      return old && task !== old.task ? items.map((i) => (i === old ? { task: task!, updatedAt: now } : i)) : items;
    });
  return changed;
}
