"use client";

import { useEffect } from "react";
import { merge3 } from "@/lib/syncDocs";
import { SYNC_EVENT, markDirty, registerDocs, syncKeys, watchKeys } from "@/lib/sync";
import { DEFAULT_DURATION, backOn, dailyCopy, missingDailyTasks, repeatsOn, weekOf, withDone, type RepeatRule } from "@/lib/todos/reminders";
import { SETTINGS_DOC, loadTemplates, saveTemplate, type TemplateItem } from "@/lib/todos/plannerSettings";
import { copyMedia, deleteMedia, type MediaRef } from "@/lib/todos/media";
import type { CalEvent } from "@/lib/todos/calendarIcs";
import { MAX_WHYS, postponeCount, pushedFrom, type Why, type WhyId } from "@/lib/todos/postpone";

export { postponeCount } from "@/lib/todos/postpone";
export { DEFAULT_DURATION, backOn, dueReminders, leaveAt, repeatsOn, weekday, type RepeatRule } from "@/lib/todos/reminders";

export type Priority = "high" | "medium" | "low";

export type Subtask = { id: string; text: string; done: boolean; doneAt?: number }; // doneAt: when it was ticked (ms since epoch)

export type TagId = string; // a built-in tag or one the user added; see lib/todos/plannerSettings.ts

export type Todo = {
  id: string;
  text: string; // the task's title
  note?: string; // optional longer description
  completed: boolean;
  doneAt?: number; // when it was marked done (ms since epoch); the schedule marks that time
  createdAt: string; // ISO string
  priority?: Priority;
  carriedFrom?: string; // YYYY-MM-DD the task was moved from
  postponed?: number; // times it was pushed to a later day; see postponeCount()
  askWhy?: true; // it was just put off, and why hasn't been answered yet
  whys?: Why[]; // the reasons given, oldest first
  start?: number; // planner start, minutes since midnight
  duration?: number; // planner length in minutes
  travel?: number; // minutes to get there: the reminder and the free time before it count from when to leave
  later?: number; // "10 min later" on a notification moved it: no reminder before this minute, and a repeat's other days keep their time
  dailyId?: string; // set when this is one day's copy of a daily task
  subtasks?: Subtask[];
  tag?: TagId;
  spent?: number; // minutes recorded with the focus timer
  order?: number; // place in the list after the user dragged tasks into their own order
  due?: string; // YYYY-MM-DD the task must be done by; one-off tasks only, and moving the task keeps it
  hideUntil?: string; // YYYY-MM-DD: put out of sight until this day, which is the day it's on; its deadline stays quiet until then
  goalId?: string; // the goal this task works towards; see lib/todos/plannerSettings.ts
  goalStep?: string; // the goal's step (GoalWork) or stage this task was made from
  media?: MediaRef[]; // photos, voice notes and files on this day's copy only; never on a repeating task's template
  calendarId?: string; // the Google Calendar event this task was made from (CalEvent.id); see importCalendarEvents
};

// A task that repeats every day. Each day gets its own Todo copy, so completion is per day.
export type DailyTask = {
  id: string;
  text: string;
  note?: string;
  priority?: Priority;
  tag?: TagId;
  start?: number;
  duration?: number;
  startDate: string; // first day it appears
  days?: number[]; // weekdays it repeats on (0 = Sunday); unset means every day
  every?: number; // or every N days from startDate
  monthDay?: number; // or on this day of each month
  timesPerWeek?: number; // or any day, until done this many times that week
  after?: number; // or this many days after `lastDone`
  lastDone?: string; // with `after`: the day it was last done, and the time before that
  prevDone?: string;
  travel?: number;
  subtasks?: string[]; // checklist items each day's copy starts with, unticked
  skipDates?: string[]; // days the user removed it from
  doneDates?: string[]; // days whose finished copy was cleared, so streaks still count them
  goalId?: string; // each day's copy works towards this goal
};

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// Sorted, de-duplicated weekdays; no days or all seven means "every day" (undefined).
function normalizeDays(days?: number[]): number[] | undefined {
  const d = Array.from(new Set(days ?? [])).filter((n) => n >= 0 && n <= 6).sort((a, b) => a - b);
  return d.length === 0 || d.length === 7 ? undefined : d;
}

export type Schedule = { start: number; duration?: number };

export type DayTodos = {
  date: string; // YYYY-MM-DD
  todos: Todo[];
};

// ---------------- Storage ----------------
// Each month's todos are one synced doc ("planner-2026-10") and the daily tasks another
// ("planner-daily"). localStorage keeps the same docs under "reel-radar-<doc key>", and
// lib/sync.ts keeps them in step across devices. Items carry `updatedAt` so that when two
// devices changed the same todo, the later edit wins.

type MonthItem = { date: string; pos: number; todo: Todo; updatedAt: number };
type MonthDoc = { items: MonthItem[] };
type DailyItem = { task: DailyTask; updatedAt: number };
type DailyDoc = { items: DailyItem[] };
type LogItem = { date: string; log: DayLog; updatedAt: number };
// `date`: the day the task was on. `deletedAt`: ms since epoch.
export type BinItem = { todo: Todo; date: string; deletedAt: number; updatedAt: number };
type BinDoc = { items: BinItem[] };
type LogDoc = { items: LogItem[] };

// A day's log: when you woke and slept (HH:MM), the water you drank (millilitres, and when each drink was
// logged as minutes after midnight), a short review, and the log items (plannerSettings): `ticks` holds
// the ticked ones, with when they were ticked (minutes after midnight) if that was on the day itself,
// and `counts` the numbers (steps walked), with `countsAt` when each was last changed (minutes after midnight, on the day
// itself only). `calImported`: the calendar events already made tasks on this day, so a
// task deleted or moved away isn't made again.
export type DayLog = { wake?: string; sleep?: string; water?: number; drinks?: { at: number; ml: number }[]; weight?: number; well?: string; bad?: string; improve?: string; reviewedAt?: number; ticks?: Record<string, { at?: number }>; counts?: Record<string, number>; countsAt?: Record<string, number>; calImported?: string[] }; // reviewedAt: on a week's Sunday, when its weekly review was finished

const DAILY_DOC = "planner-daily";
const LOG_DOC = "planner-log";
const MONTH_DOC = /^planner-(\d{4}-\d{2})$/;
const BIN_DOC = "planner-bin"; // tasks the user deleted, kept BIN_DAYS so they can be put back
const STORAGE_PREFIX = "reel-radar-";
// The first month of the synced planner; the stats page pulls every month from here on.
export const PLANNER_EPOCH = "2026-10";

const monthOf = (date: string) => date.slice(0, 7);
const monthDocKey = (month: string) => `planner-${month}`;
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// The same items, in any order: a save that changes nothing shouldn't trigger a push.
const sorted = (items: unknown[]) => items.map((x) => JSON.stringify(x)).sort();
const sameItems = (a: unknown[], b: unknown[]) => a.length === b.length && sameJson(sorted(a), sorted(b));

function readDoc<T extends { items: unknown[] }>(docKey: string): T {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_PREFIX + docKey) || "null");
    return parsed && Array.isArray(parsed.items) ? parsed : ({ items: [] } as unknown as T);
  } catch {
    return { items: [] } as unknown as T;
  }
}

const writeDoc = (docKey: string, doc: { items: unknown[] }) =>
  localStorage.setItem(STORAGE_PREFIX + docKey, JSON.stringify(doc));

const readMonth = (month: string) => readDoc<MonthDoc>(monthDocKey(month));
const readDaily = () => readDoc<DailyDoc>(DAILY_DOC);

const newer = <T extends { updatedAt: number }>(local: T, server: T) => (server.updatedAt > local.updatedAt ? server : local);

registerDocs((key) => {
  if (key !== DAILY_DOC && key !== LOG_DOC && key !== BIN_DOC && !MONTH_DOC.test(key)) return undefined;
  const id =
    key === DAILY_DOC ? (i: DailyItem) => i.task.id : key === LOG_DOC ? (i: LogItem) => i.date : (i: MonthItem | BinItem) => i.todo.id;
  return {
    read: () => readDoc(key),
    write: (doc: { items: never[] }) => writeDoc(key, doc),
    merge: (local: { items: never[] }, server: { items: never[] }, base?: { items: never[] }) => ({
      items: merge3(local.items, server.items, base?.items, id as (i: never) => string, newer),
    }),
    empty: () => ({ items: [] }),
    flushDelay: 3000,
  };
});

// The planner before synced docs kept one key per day; it started over empty.
if (typeof window !== "undefined") {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && (k.startsWith("reel-radar-todos-") || k === "reel-radar-daily-tasks")) localStorage.removeItem(k);
  }
}

export const toDateString = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Local date, not UTC: toISOString() would roll over at 5:30 AM in IST.
export function getTodayDate(): string {
  return toDateString(new Date());
}

export function shiftDate(date: string, days: number): string {
  const d = new Date(date + "T00:00:00");
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

export function loadTodos(date?: string): Todo[] {
  if (typeof window === "undefined") return [];
  const targetDate = date || getTodayDate();
  return readMonth(monthOf(targetDate))
    .items.filter((i) => i.date === targetDate)
    .sort((a, b) => a.pos - b.pos)
    .map((i) => i.todo);
}

// Replace a day's list. Only todos that actually changed get a new `updatedAt`, and the month's
// doc is pushed to the server a few seconds after the last change. New todos in `untouched` are copies nobody has edited, so
// any edit of them made elsewhere wins, however early it was.
export function saveTodos(todos: Todo[], date?: string, untouched?: Set<string>): void {
  if (typeof window === "undefined") return;
  const targetDate = date || getTodayDate();
  const month = monthOf(targetDate);
  const doc = readMonth(month);
  const now = Date.now();
  const before = new Map(doc.items.map((i) => [i.todo.id, i]));
  const ids = new Set(todos.map((t) => t.id));
  const items = todos.map((todo, pos) => {
    const old = before.get(todo.id);
    return old && old.date === targetDate && old.pos === pos && sameJson(old.todo, todo)
      ? old
      : { date: targetDate, pos, todo, updatedAt: !old && untouched?.has(todo.id) ? 0 : now };
  });
  // Other days of the month stay; a todo moved here from one of them is taken off it.
  const next: MonthDoc = { items: [...doc.items.filter((i) => i.date !== targetDate && !ids.has(i.todo.id)), ...items] };
  if (sameItems(next.items, doc.items)) return;
  writeDoc(monthDocKey(month), next);
  markDirty(monthDocKey(month));
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

// The order tasks are listed in. Unfinished ones come first, then done ones. Among unfinished
// tasks, any the user has arranged by hand (`order`) lead, in that order. The rest follow with
// daily tasks first, then by priority, then oldest first.
export function sortTodos(todos: Todo[]): Todo[] {
  return [...todos].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if ((a.order !== undefined) !== (b.order !== undefined)) return a.order !== undefined ? -1 : 1;
    if (a.order !== undefined && b.order !== undefined && a.order !== b.order) return a.order - b.order;
    if (!a.dailyId !== !b.dailyId) return a.dailyId ? -1 : 1;
    const pa = a.priority ? PRIORITY_RANK[a.priority] : 3;
    const pb = b.priority ? PRIORITY_RANK[b.priority] : 3;
    if (pa !== pb) return pa - pb;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

// Move `id` to just before `beforeId` in the day's list (null = after the last unfinished task).
// Every task then keeps the place it has on screen, so the arrangement sticks. Done tasks always
// stay below unfinished ones, so they can't be moved or moved before.
export function reorderTodo(id: string, beforeId: string | null, date?: string): Todo[] {
  const todos = loadTodos(date);
  const list = sortTodos(todos);
  const moving = list.find((t) => t.id === id);
  const before = beforeId === null ? null : list.find((t) => t.id === beforeId);
  if (!moving || moving.completed || before === undefined || before?.completed || id === beforeId) return todos;
  const rest = list.filter((t) => t.id !== id);
  const at = before ? rest.indexOf(before) : rest.filter((t) => !t.completed).length;
  rest.splice(at, 0, moving);
  if (rest.every((t, i) => t.id === list[i].id)) return todos;
  const place = new Map(rest.map((t, i) => [t.id, i]));
  const updated = todos.map((t) => ({ ...t, order: place.get(t.id)! }));
  saveTodos(updated, date);
  return updated;
}

export function addTodo(
  text: string,
  date?: string,
  priority?: Priority,
  schedule?: Schedule,
  daily?: boolean | number[] | RepeatRule, // true = every day, the weekdays to repeat on, or any other rule
  note?: string,
  tag?: TagId,
  extra: { due?: string; goalId?: string; goalStep?: string; travel?: number } = {}
): Todo[] {
  const todos = loadTodos(date);
  const newTodo: Todo = {
    id: crypto.randomUUID(),
    text,
    completed: false,
    createdAt: new Date().toISOString(),
    ...(note?.trim() ? { note: note.trim() } : {}),
    ...(priority ? { priority } : {}),
    ...(tag ? { tag } : {}),
    ...(schedule ? { start: schedule.start, duration: schedule.duration ?? DEFAULT_DURATION } : {}),
    ...(schedule && extra.travel ? { travel: extra.travel } : {}),
    ...(extra.goalId ? { goalId: extra.goalId, ...(extra.goalStep ? { goalStep: extra.goalStep } : {}) } : {}),
    // A repeating task comes round again, so it has no one date to be done by.
    ...(extra.due && !daily ? { due: extra.due } : {}),
  };
  if (daily) {
    const rule = daily === true ? {} : Array.isArray(daily) ? { days: daily } : daily;
    const task = templateFrom(newTodo, date || getTodayDate(), rule);
    saveDailyTasks([...loadDailyTasks(), task]);
    // "Pay rent on the 1st", added on the 15th, has nothing to do today.
    if (rule.monthDay && !repeatsOn(task, date || getTodayDate())) return todos;
    newTodo.dailyId = task.id;
  }
  const updated = [...todos, newTodo];
  saveTodos(updated, date);
  return updated;
}

export function toggleTodo(id: string, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { doneAt: _d, ...rest } = t;
    return t.completed ? { ...rest, completed: false } : { ...rest, completed: true, doneAt: Date.now() };
  });
  saveTodos(updated, date);
  noteDone(updated.find((t) => t.id === id), date || getTodayDate());
  return updated;
}

// A task that comes back some days after it was done starts counting again. Its later copies, there while it waited, go.
function noteDone(todo: Todo | undefined, date: string): void {
  if (!todo?.dailyId) return;
  const task = loadDailyTasks().find((d) => d.id === todo.dailyId);
  if (!task?.after) return;
  const next = withDone(task, date, todo.completed);
  if (next === task) return;
  updateDailyTask(task.id, () => next);
  removeFutureCopies(task.id, date, (day) => repeatsOn(next, day));
}

export function setTodoTag(id: string, tag: TagId | undefined, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { tag: _old, ...rest } = t;
    return tag ? { ...rest, tag } : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

export function setTodoPriority(id: string, priority: Priority | undefined, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { priority: _old, ...rest } = t;
    return priority ? { ...rest, priority } : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

// Set or clear a one-off todo's deadline. Repeating tasks don't have one.
export function setTodoDue(id: string, due: string | undefined, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id || t.dailyId) return t;
    const { due: _old, ...rest } = t;
    return due ? { ...rest, due } : rest;
  });
  saveTodos(updated, date);
  return updated;
}

export function setTodoGoal(id: string, goalId: string | undefined, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { goalId: _old, goalStep: _step, ...rest } = t;
    return goalId ? { ...rest, goalId } : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

// How long it takes to get to a task with a time; nothing, or zero, clears it.
export function setTodoTravel(id: string, minutes: number | undefined, date?: string): Todo[] {
  const updated = loadTodos(date).map((t) => {
    if (t.id !== id) return t;
    const { travel: _old, ...rest } = t;
    return minutes ? { ...rest, travel: minutes } : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

// Place a todo on the day's planner, or pass undefined to take it off.
export function scheduleTodo(id: string, schedule: Schedule | undefined, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { start: _s, duration: _d, later: _l, ...rest } = t;
    return schedule
      ? { ...rest, start: schedule.start, duration: schedule.duration ?? t.duration ?? DEFAULT_DURATION }
      : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

// Re-insert a deleted todo (undo), keeping its original position by creation time.
export function restoreTodo(todo: Todo, date?: string): Todo[] {
  const todos = loadTodos(date);
  if (todos.some((t) => t.id === todo.id)) return todos;
  const updated = [...todos, todo].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  saveTodos(updated, date);
  takeFromBin(todo.id);
  if (todo.dailyId) {
    const day = date || getTodayDate();
    updateDailyTask(todo.dailyId, (d) => ({ ...d, skipDates: d.skipDates?.filter((x) => x !== day) }));
  }
  return updated;
}

// ---------------- Postponing ----------------

export const SLIPPING_AFTER = 3; // postponed this many times, the planner asks "drop it or break it down?"

// Tells the page that tasks were put off, so it can ask why (WhyMoved). `todo` is the task as it was, to put it back.
export type Moved = { todo: Todo; from: string; to: string };
export const POSTPONED_EVENT = "planner-postponed";
const announce = (moved: Moved[]) => moved.length && window.dispatchEvent(new CustomEvent<Moved[]>(POSTPONED_EVENT, { detail: moved }));

// Every put-off task still waiting for its reason, on any day.
export const getAskWhy = (): OverdueTodo[] =>
  getAllStoredDates().flatMap((date) => loadTodos(date).filter((t) => t.askWhy && !t.completed).map((todo) => ({ date, todo })));

// Keep why a task was put off (or missed), and stop asking.
export function answerWhy(id: string, date: string, why: WhyId): void {
  saveTodos(
    loadTodos(date).map((t) => {
      if (t.id !== id) return t;
      const { askWhy: _a, ...rest } = t;
      return { ...rest, whys: [...(t.whys ?? []), { at: getTodayDate(), why }].slice(-MAX_WHYS) };
    }),
    date
  );
}

export type OverdueTodo = { date: string; todo: Todo };

// Unfinished one-off todos from every day before `before`, oldest first. Daily tasks are left out:
// each day gets its own copy of them, so a missed one isn't owed.
export function getOverdueTodos(before: string): OverdueTodo[] {
  return getAllStoredDates()
    .filter((date) => date < before)
    .reverse()
    .flatMap((date) => loadTodos(date).filter((t) => !t.completed && !t.dailyId).map((todo) => ({ date, todo })));
}

export const DUE_SOON_DAYS = 7;

// Unfinished one-off todos with a deadline already gone or within DUE_SOON_DAYS of `today`, soonest
// first, whichever day they're planned on. One hidden until later waits for that day, unless its deadline comes first.
export function getDueTodos(today: string): OverdueTodo[] {
  const until = shiftDate(today, DUE_SOON_DAYS);
  return getAllStoredDates()
    .flatMap((date) => loadTodos(date).filter((t) => !t.completed && !t.dailyId && t.due && t.due <= until && (!t.hideUntil || t.hideUntil <= today || t.due <= today)).map((todo) => ({ date, todo })))
    .sort((a, b) => a.todo.due!.localeCompare(b.todo.due!) || a.date.localeCompare(b.date));
}

// Move overdue todos onto `date`. Like carrying over from yesterday, they lose their time slot.
export function carryOverdueTo(date: string, items: OverdueTodo[]): Todo[] {
  const moved: Todo[] = [];
  const before: Moved[] = [];
  for (const from of Array.from(new Set(items.map((i) => i.date)))) {
    const ids = new Set(items.filter((i) => i.date === from).map((i) => i.todo.id));
    const source = loadTodos(from);
    for (const t of source) {
      if (!ids.has(t.id)) continue;
      const { start: _s, duration: _d, later: _l, order: _o, hideUntil: _h, ...rest } = t;
      moved.push(pushedFrom(rest, from));
      before.push({ todo: t, from, to: date });
    }
    saveTodos(source.filter((t) => !ids.has(t.id)), from);
  }
  const updated = [...loadTodos(date), ...moved];
  saveTodos(updated, date);
  announce(before);
  return updated;
}

// Unfinished one-off todos from the day before `date`. Daily tasks are left out:
// today already gets its own copy of them.
export function getUnfinishedFromYesterday(date: string): Todo[] {
  return loadTodos(shiftDate(date, -1)).filter((t) => !t.completed && !t.dailyId);
}

// Move unfinished todos from the previous day onto `date` (all of them, or just `ids`).
export function carryOverFromYesterday(date: string, ids?: string[]): Todo[] {
  const yesterday = shiftDate(date, -1);
  const wanted = ids ? new Set(ids) : null;
  const moving = getUnfinishedFromYesterday(date).filter((t) => !wanted || wanted.has(t.id));
  if (moving.length === 0) return loadTodos(date);
  // A carried task keeps no time slot: yesterday's 9 AM isn't today's 9 AM.
  return carryOverdueTo(date, moving.map((todo) => ({ date: yesterday, todo })));
}

// ---------------- Google Calendar events as tasks ----------------

// Make each timed calendar event on `date` a task in its time slot, once. The calendar itself is only read.
// Only today and later days: past days keep their grey blocks. An event already made a task on this day
// (listed in the day log's `calImported`) is never made again, so deleting or moving the task sticks.
// The task's id comes from the event, so two devices importing the same day agree on one task.
// Returns the day's todos when something was added, else null.
export function importCalendarEvents(date: string, events: CalEvent[], today: string): Todo[] | null {
  if (typeof window === "undefined" || date < today) return null;
  const done = new Set(loadDayLog(date).calImported ?? []);
  const day0 = new Date(`${date}T00:00:00`).getTime();
  const minute = (ms: number) => Math.max(0, Math.min(24 * 60, Math.round((ms - day0) / 60000)));
  const todos = loadTodos(date);
  const have = new Set(readMonth(monthOf(date)).items.map((i) => i.todo.id));
  const fresh: Todo[] = [];
  const ids: string[] = [];
  for (const e of events) {
    if (e.allDay || !e.id || done.has(e.id)) continue;
    ids.push(e.id);
    const id = `cal:${e.id}`;
    if (have.has(id)) continue;
    const start = Math.min(minute(e.start), 24 * 60 - 5);
    const duration = Math.max(5, minute(e.end) - start);
    fresh.push({ id, text: e.title, completed: false, createdAt: new Date(e.start).toISOString(), start, duration, calendarId: e.id, ...(e.tag ? { tag: e.tag } : {}) });
  }
  if (ids.length) updateDayLog(date, { calImported: [...Array.from(done), ...ids] });
  if (!fresh.length) return null;
  const updated = [...todos, ...fresh];
  saveTodos(updated, date);
  return updated;
}

// ---------------- Day log (wake, sleep, weight, water, review) ----------------

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const WATER_STEP = 250; // one glass

export function loadAllDayLogs(): Record<string, DayLog> {
  if (typeof window === "undefined") return {};
  return Object.fromEntries(readDoc<LogDoc>(LOG_DOC).items.map((i) => [i.date, i.log]));
}

export function loadDayLog(date: string): DayLog {
  if (typeof window === "undefined") return {};
  return readDoc<LogDoc>(LOG_DOC).items.find((i) => i.date === date)?.log ?? {};
}

// Change part of a day's log; `undefined` clears that field. A log left empty is removed.
export function updateDayLog(date: string, change: { [K in keyof DayLog]?: DayLog[K] | undefined }): DayLog {
  if (typeof window === "undefined") return {};
  const doc = readDoc<LogDoc>(LOG_DOC);
  const old = doc.items.find((i) => i.date === date)?.log ?? {};
  const log: DayLog = { ...old, ...change };
  if (log.wake !== undefined && !TIME_RE.test(log.wake)) delete log.wake;
  if (log.sleep !== undefined && !TIME_RE.test(log.sleep)) delete log.sleep;
  if (log.water !== undefined && !(log.water > 0)) delete log.water;
  if (log.drinks && !log.drinks.length) delete log.drinks;
  if (log.weight !== undefined && !(log.weight > 0 && log.weight < 1000)) delete log.weight;
  for (const k of ["well", "bad", "improve"] as const) if (!log[k]?.trim()) delete log[k];
  if (log.ticks) log.ticks = cleanTicks(log.ticks);
  if (log.counts) log.counts = cleanCounts(log.counts);
  if (log.countsAt) log.countsAt = cleanCountsAt(log.countsAt, log.counts);
  if (log.countsAt && !Object.keys(log.countsAt).length) delete log.countsAt;
  if (log.ticks && !Object.keys(log.ticks).length) delete log.ticks;
  if (log.counts && !Object.keys(log.counts).length) delete log.counts;
  if (log.calImported) log.calImported = cleanImported(log.calImported);
  if (log.calImported && !log.calImported.length) delete log.calImported;
  (Object.keys(log) as (keyof DayLog)[]).forEach((k) => log[k] === undefined && delete log[k]);
  if (sameJson(old, log)) return old;
  const rest = doc.items.filter((i) => i.date !== date);
  writeDoc(LOG_DOC, { items: Object.keys(log).length ? [...rest, { date, log, updatedAt: Date.now() }] : rest });
  markDirty(LOG_DOC);
  return log;
}

const isMinute = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 24 * 60;
const MAX_COUNT = 10_000_000;

// Calendar event ids from anywhere (a backup included): strings only, once each.
export function cleanImported(raw: unknown): string[] {
  return Array.isArray(raw) ? Array.from(new Set(raw.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 1024))) : [];
}

// Ticks and counts from anywhere (a backup included) keep only well-formed entries.
export function cleanTicks(raw: unknown): Record<string, { at?: number }> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).flatMap(([id, t]) =>
      t && typeof t === "object" ? [[id, isMinute((t as { at?: unknown }).at) ? { at: (t as { at: number }).at } : {}]] : []
    )
  );
}

export function cleanCounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0 && e[1] < MAX_COUNT)
  );
}

// The times of the counts: only well-formed ones, for counts that are there.
export function cleanCountsAt(raw: unknown, counts: Record<string, number> = {}): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => isMinute(e[1]) && e[0] in counts));
}

// Tick a log item, or untick it. `at` (minutes after midnight) is when, for a tick made on the day itself.
export function setLogTick(date: string, id: string, ticked: boolean, at?: number): DayLog {
  const { [id]: _old, ...rest } = loadDayLog(date).ticks ?? {};
  return updateDayLog(date, { ticks: ticked ? { ...rest, [id]: at !== undefined ? { at } : {} } : rest });
}

// Set a counted item (steps walked); nothing, or zero, clears it. A change made on the day itself keeps when it was made,
// whoever makes it (typed, or filled in by Piano or Books); saving the same number again leaves the time as it was.
export function setLogCount(date: string, id: string, n: number | undefined): DayLog {
  const log = loadDayLog(date);
  const { [id]: old, ...rest } = log.counts ?? {};
  const value = n && n > 0 ? Math.round(n) : undefined;
  if (value === old) return log;
  const { [id]: _at, ...times } = log.countsAt ?? {};
  const d = new Date();
  return updateDayLog(date, {
    counts: value ? { ...rest, [id]: value } : rest,
    countsAt: value && date === toDateString(d) ? { ...times, [id]: d.getHours() * 60 + d.getMinutes() } : times,
  });
}

// Add (or, with a negative amount, remove) water; never below zero. `at` (minutes after midnight) records
// when the drink happened so the schedule can mark it; removing water drops the latest recorded drink.
export function addWater(date: string, ml: number, at?: number): DayLog {
  const old = loadDayLog(date);
  const water = Math.max(0, (old.water ?? 0) + ml);
  let drinks = old.drinks;
  if (ml > 0 && at !== undefined) drinks = [...(drinks ?? []), { at, ml }];
  else if (ml < 0 && drinks) drinks = drinks.slice(0, -1);
  return updateDayLog(date, { water, drinks: water > 0 ? drinks : undefined });
}

// ---------------- Daily tasks ----------------

export function loadDailyTasks(): DailyTask[] {
  if (typeof window === "undefined") return [];
  return readDaily().items.map((i) => i.task);
}

export function saveDailyTasks(tasks: DailyTask[]): void {
  if (typeof window === "undefined") return;
  const doc = readDaily();
  const now = Date.now();
  const before = new Map(doc.items.map((i) => [i.task.id, i]));
  const next: DailyDoc = {
    items: tasks.map((task) => {
      const old = before.get(task.id);
      return old && sameJson(old.task, task) ? old : { task, updatedAt: now };
    }),
  };
  if (sameItems(next.items, doc.items)) return;
  writeDoc(DAILY_DOC, next);
  markDirty(DAILY_DOC);
}

function updateDailyTask(id: string, change: (task: DailyTask) => DailyTask): void {
  const tasks = loadDailyTasks();
  if (!tasks.some((t) => t.id === id)) return;
  saveDailyTasks(tasks.map((t) => (t.id === id ? change(t) : t)));
}

// At most one kind of repeat, with sane numbers; every day is the empty rule.
export function normalizeRepeat(rule: RepeatRule = {}): RepeatRule {
  const whole = (n: number | undefined, max: number) => (Number.isInteger(n) && n! >= 1 && n! <= max ? n : undefined);
  const after = whole(rule.after, 365);
  if (after) return { after };
  const monthDay = whole(rule.monthDay, 31);
  if (monthDay) return { monthDay };
  const every = whole(rule.every, 365);
  if (every && every > 1) return { every };
  const timesPerWeek = whole(rule.timesPerWeek, 6);
  if (timesPerWeek) return { timesPerWeek };
  const days = normalizeDays(rule.days);
  return days ? { days } : {};
}

function templateFrom(todo: Todo, startDate: string, rule?: RepeatRule): DailyTask {
  return {
    id: crypto.randomUUID(),
    text: todo.text,
    startDate,
    ...normalizeRepeat(rule),
    ...(todo.note ? { note: todo.note } : {}),
    ...(todo.subtasks?.length ? { subtasks: todo.subtasks.map((st) => st.text) } : {}),
    ...(todo.priority ? { priority: todo.priority } : {}),
    ...(todo.tag ? { tag: todo.tag } : {}),
    ...(todo.goalId ? { goalId: todo.goalId } : {}),
    ...(todo.start !== undefined ? { start: todo.start, duration: todo.duration ?? DEFAULT_DURATION } : {}),
    ...(todo.travel ? { travel: todo.travel } : {}),
  };
}

// Edits to a daily task's copy (text, note, checklist, priority, tag, goal, time slot) carry over to future days.
function syncDailyFrom(todo: Todo | undefined): void {
  if (!todo?.dailyId) return;
  updateDailyTask(todo.dailyId, (d) => {
    const { note: _n, subtasks: _st, priority: _p, tag: _t, start: _s, duration: _d, goalId: _g, travel: _tr, ...rest } = d;
    // A time moved from a notification was for that day only.
    const time = todo.later === undefined ? todo : d;
    return {
      ...rest,
      text: todo.text,
      ...(todo.note ? { note: todo.note } : {}),
      ...(todo.subtasks?.length ? { subtasks: todo.subtasks.map((st) => st.text) } : {}),
      ...(todo.priority ? { priority: todo.priority } : {}),
      ...(todo.tag ? { tag: todo.tag } : {}),
      ...(todo.goalId ? { goalId: todo.goalId } : {}),
      ...(time.start !== undefined ? { start: time.start, duration: time.duration ?? DEFAULT_DURATION } : {}),
      ...(todo.travel ? { travel: todo.travel } : {}),
    };
  });
}

// Load a day's todos, adding that day's copy of every daily task it is missing.
export function loadTodosWithDaily(date: string): Todo[] {
  const todos = loadTodos(date);
  const updated = withDailyCopies(todos, date);
  if (updated === todos) return todos;
  // Opening the day makes these before it has synced; one ticked from a notification by then must stay ticked.
  saveTodos(updated, date, new Set(updated.slice(todos.length).map((t) => t.id)));
  return updated;
}

// The same list, but the repeats' missing copies are only worked out, never saved. For screens that look at days other
// than the one being edited (the week calendar's load bars), so looking never writes or syncs anything.
export function previewTodosWithDaily(date: string): Todo[] {
  return withDailyCopies(loadTodos(date), date);
}

function withDailyCopies(todos: Todo[], date: string): Todo[] {
  // One that waits to be done is on every day until then, but on the days ahead only the day it's due.
  const ahead = date > getTodayDate();
  const missing = missingDailyTasks(loadDailyTasks(), todos, date, (d) => timesDone(d, date, date)).filter((d) => !d.after || !ahead || date === backOn(d));
  if (missing.length === 0) return todos;
  return [
    ...todos,
    ...missing.map((d) => dailyCopy(d, date)),
  ];
}

const doneOn = (task: DailyTask, day: string) =>
  task.doneDates?.includes(day) || loadTodos(day).some((t) => t.dailyId === task.id && t.completed);

// How many days of the week containing `date` a task was done, not counting `except`.
export function timesDone(task: DailyTask, date: string, except?: string): number {
  return weekOf(date).filter((day) => day !== except && doneOn(task, day)).length;
}

// Turn an existing todo into a daily task, starting on `date` (every day, or by a rule).
export function makeTodoDaily(id: string, date: string, repeat?: number[] | RepeatRule): Todo[] {
  const todos = loadTodos(date);
  const todo = todos.find((t) => t.id === id);
  if (!todo || todo.dailyId) return todos;
  const task = templateFrom(todo, date, Array.isArray(repeat) ? { days: repeat } : repeat);
  saveDailyTasks([...loadDailyTasks(), task]);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { due: _due, ...rest } = t;
    return { ...rest, dailyId: task.id };
  });
  saveTodos(updated, date);
  return updated;
}

// Stop a daily task from repeating. This day's copy stays as a normal task;
// unfinished copies already created for later days are removed.
export function stopTodoDaily(id: string, date: string): Todo[] {
  const todos = loadTodos(date);
  const dailyId = todos.find((t) => t.id === id)?.dailyId;
  if (!dailyId) return todos;
  saveDailyTasks(loadDailyTasks().filter((d) => d.id !== dailyId));
  removeFutureCopies(dailyId, date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { dailyId: _d, ...rest } = t;
    return rest;
  });
  saveTodos(updated, date);
  return updated;
}

// Change which weekdays a daily task repeats on (undefined or all seven = every day).
// Unfinished copies already created after `date` on days it no longer repeats on are removed.
export function setTodoRepeatDays(id: string, days: number[] | undefined, date: string): Todo[] {
  return setTodoRepeat(id, { days }, date);
}

// The last day up to `date` a repeating task was done, among the days this device has.
const lastDoneBy = (task: DailyTask, date: string): string | undefined =>
  [...getAllStoredDates(), ...(task.doneDates ?? [])].filter((d) => d <= date).sort().reverse().find((d) => doneOn(task, d));

// Change how a daily task repeats. "Every N days" starts counting from `date`. Unfinished copies
// already created after `date` on days it no longer falls on are removed.
export function setTodoRepeat(id: string, rule: RepeatRule, date: string): Todo[] {
  const todos = loadTodos(date);
  const dailyId = todos.find((t) => t.id === id)?.dailyId;
  if (!dailyId) return todos;
  const next = normalizeRepeat(rule);
  let updated: DailyTask | undefined;
  updateDailyTask(dailyId, (d) => {
    const { days: _d, every: _e, monthDay: _m, timesPerWeek: _t, after: _a, lastDone, prevDone, ...rest } = d;
    const done = next.after ? (lastDone ?? lastDoneBy(d, date)) : undefined;
    updated = { ...rest, ...next, ...(next.every ? { startDate: date } : {}), ...(done ? { lastDone: done } : {}), ...(done && prevDone ? { prevDone } : {}) };
    return updated;
  });
  if (updated) removeFutureCopies(dailyId, date, (day) => repeatsOn(updated!, day));
  return todos;
}

function removeFutureCopies(dailyId: string, date: string, keepOn: (day: string) => boolean = () => false): void {
  for (const d of getAllStoredDates().filter((d) => d > date && !keepOn(d))) {
    const day = loadTodos(d);
    const kept = day.filter((t) => t.dailyId !== dailyId || t.completed);
    if (kept.length !== day.length) saveTodos(kept, d);
  }
}

// Days in a row a daily task was done, counting back from `date`. Days it doesn't repeat on,
// or that the user removed it from, don't break the streak; nor does an unfinished `date`,
// since that day isn't over yet.
export function getDailyStreak(dailyId: string, date: string): number {
  const task = loadDailyTasks().find((d) => d.id === dailyId);
  if (!task || task.after) return 0; // done when it's due, not day after day
  let streak = 0;
  if (task.timesPerWeek) {
    // Weeks in a row that met the target. This week can still get there, so it doesn't break it.
    for (let day = date; weekOf(day)[6] >= task.startDate; day = shiftDate(day, -7)) {
      if (timesDone(task, day) >= task.timesPerWeek) streak++;
      else if (day !== date) break;
    }
    return streak;
  }
  for (let day = date; day >= task.startDate; day = shiftDate(day, -1)) {
    if (!repeatsOn(task, day)) continue;
    const done = doneOn(task, day);
    if (done) streak++;
    else if (task.skipDates?.includes(day) || day === date) continue;
    else break;
  }
  return streak;
}

// ---------------- Subtasks ----------------

function updateSubtasks(id: string, date: string | undefined, change: (subtasks: Subtask[]) => Subtask[]): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const { subtasks: _s, ...rest } = t;
    const subtasks = change(t.subtasks ?? []);
    return subtasks.length ? { ...rest, subtasks } : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

export function addSubtask(id: string, text: string, date?: string): Todo[] {
  if (!text.trim()) return loadTodos(date);
  return updateSubtasks(id, date, (s) => [...s, { id: crypto.randomUUID(), text: text.trim(), done: false }]);
}

export function toggleSubtask(id: string, subtaskId: string, date?: string): Todo[] {
  return updateSubtasks(id, date, (s) =>
    s.map((st) => {
      if (st.id !== subtaskId) return st;
      const { doneAt: _d, ...rest } = st;
      return st.done ? { ...rest, done: false } : { ...rest, done: true, doneAt: Date.now() };
    })
  );
}

export function deleteSubtask(id: string, subtaskId: string, date?: string): Todo[] {
  return updateSubtasks(id, date, (s) => s.filter((st) => st.id !== subtaskId));
}

// ---------------- Moving between days ----------------

// Move a one-off todo to another day, optionally into a time slot there (undefined = unscheduled).
// Returns the target day's todos, or null for a daily task's copy: each day has its own copy.
export function moveTodoToDate(id: string, from: string, to: string, schedule?: Schedule): Todo[] | null {
  const source = loadTodos(from);
  const todo = source.find((t) => t.id === id);
  if (!todo) return loadTodos(to);
  if (from === to) return scheduleTodo(id, schedule, to);
  if (todo.dailyId) return null;
  const { start: _s, duration: _d, later: _l, order: _o, hideUntil: _h, ...rest } = todo;
  // Pushing an unfinished task off today or a past day is postponing it. Rearranging future plans isn't.
  const postponing = !todo.completed && to > from && from <= getTodayDate();
  const base = postponing ? pushedFrom(rest, from) : rest;
  const moved: Todo = schedule
    ? { ...base, start: schedule.start, duration: schedule.duration ?? todo.duration ?? DEFAULT_DURATION }
    : { ...base, ...(todo.duration !== undefined ? { duration: todo.duration } : {}) };
  saveTodos(source.filter((t) => t.id !== id), from);
  const updated = [...loadTodos(to), moved];
  saveTodos(updated, to);
  if (postponing) announce([{ todo, from, to }]);
  return updated;
}

// Put a one-off todo out of sight until `until`, a later day, where it comes back without a time. Choosing when it matters
// isn't postponing it, unless it has slid before: then hiding it counts, and is asked about, like any other move.
// Returns the day it left, or null when it can't be hidden (a repeating task's copy, a finished one, a day not ahead).
export function hideTodoUntil(id: string, from: string, until: string): Todo[] | null {
  const source = loadTodos(from);
  const todo = source.find((t) => t.id === id);
  if (!todo || todo.dailyId || todo.completed || until <= from || until <= getTodayDate()) return null;
  const { start: _s, later: _l, order: _o, hideUntil: _h, ...rest } = todo;
  const slid = postponeCount(todo) > 0 && from <= getTodayDate();
  const left = source.filter((t) => t.id !== id);
  saveTodos(left, from);
  saveTodos([...loadTodos(until), { ...(slid ? pushedFrom(rest, from) : rest), hideUntil: until }], until);
  if (slid) announce([{ todo, from, to: until }]);
  return left;
}

// Copy a todo to another day (or the same one), optionally into a time slot there.
// The copy starts fresh: not done, checklist unticked, no focus time or deadline, and it is always
// a one-off, even when copied from a daily task's copy. Returns the target day's todos.
export function copyTodoToDate(id: string, from: string, to: string, schedule?: Schedule): Todo[] {
  const todo = loadTodos(from).find((t) => t.id === id);
  if (!todo) return loadTodos(to);
  const { start: _s, duration: _d, later: _l, dailyId: _id, carriedFrom: _c, askWhy: _aw, whys: _w, spent: _sp, order: _o, doneAt: _da, due: _due, hideUntil: _h, subtasks, media, ...rest } = todo;
  const copy: Todo = {
    ...rest,
    id: crypto.randomUUID(),
    completed: false,
    createdAt: new Date().toISOString(),
    ...(subtasks?.length
      ? { subtasks: subtasks.map((st) => ({ id: crypto.randomUUID(), text: st.text, done: false })) }
      : {}),
    ...(schedule
      ? { start: schedule.start, duration: schedule.duration ?? todo.duration ?? DEFAULT_DURATION }
      : todo.duration !== undefined
      ? { duration: todo.duration }
      : {}),
  };
  const updated = [...loadTodos(to), copy];
  saveTodos(updated, to);
  if (media?.length) void copyMediaTo(copy.id, to, media);
  return updated;
}

// Upload a second copy of `media` and add it to the task `id` on `date`, so a copied task owns its own
// attachments. They arrive once uploaded; any that fail are left out.
export async function copyMediaTo(id: string, date: string, media: MediaRef[]): Promise<void> {
  const copies = await copyMedia(media);
  const todo = loadTodos(date).find((t) => t.id === id);
  if (todo && copies.length) setTodoMedia(id, [...(todo.media ?? []), ...copies], date);
}

// Replace a task's attachments; an empty list removes the field.
export function setTodoMedia(id: string, media: MediaRef[], date?: string): Todo[] {
  const updated = loadTodos(date).map((t) => {
    if (t.id !== id) return t;
    const { media: _m, ...rest } = t;
    return media.length ? { ...rest, media } : rest;
  });
  saveTodos(updated, date);
  return updated;
}

// ---------------- Focus timer ----------------

// `minutes` and `step`: a start with help ("Help me start"), a short time on one small piece of the task.
export type FocusSession = { todoId: string; date: string; text: string; startedAt: number; minutes?: number; step?: string };
export const HELP_MINUTES = 10;

const FOCUS_STORAGE_KEY = "reel-radar-focus";

export function getFocusSession(): FocusSession | null {
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(localStorage.getItem(FOCUS_STORAGE_KEY) || "null");
    return parsed && typeof parsed.startedAt === "number" ? parsed : null;
  } catch {
    return null;
  }
}

// Start timing a todo. A session already running for another todo is stopped and recorded first.
export function startFocus(todo: Todo, date: string, now = Date.now(), help?: { minutes: number; step?: string }): FocusSession {
  if (getFocusSession()) stopFocus(now);
  const session: FocusSession = { todoId: todo.id, date, text: todo.text, startedAt: now, ...help };
  localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(session));
  return session;
}

// Help with starting a task: a session of HELP_MINUTES on one small step. A new step joins the task's checklist, except on a
// repeating task, where it would show on every later day too.
export function startWithHelp(todo: Todo, date: string, step: string, now = Date.now()): FocusSession {
  if (step && !todo.dailyId && !todo.subtasks?.some((s) => s.text === step)) addSubtask(todo.id, step, date);
  return startFocus(todo, date, now, { minutes: HELP_MINUTES, ...(step ? { step } : {}) });
}

// Past the short time: the same session goes on as an ordinary one, its minutes kept.
export function keepFocusing(): FocusSession | null {
  const session = getFocusSession();
  if (!session) return null;
  const { minutes: _m, ...rest } = session;
  localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(rest));
  return rest;
}

// End the running session and add its length (rounded to whole minutes) to the todo's time spent.
// Returns that day's todos, or null when nothing was running.
export function stopFocus(now = Date.now()): Todo[] | null {
  const session = getFocusSession();
  if (!session) return null;
  localStorage.removeItem(FOCUS_STORAGE_KEY);
  return addSpentTime(session.todoId, Math.round((now - session.startedAt) / 60000), session.date);
}

export function addSpentTime(id: string, minutes: number, date?: string): Todo[] {
  const todos = loadTodos(date);
  if (minutes <= 0) return todos;
  const updated = todos.map((t) => (t.id === id ? { ...t, spent: (t.spent ?? 0) + minutes } : t));
  saveTodos(updated, date);
  return updated;
}

export function deleteTodo(id: string, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.filter((t) => t.id !== id);
  saveTodos(updated, date);
  // Deleting a daily task's copy skips it for this day only, so it isn't re-added on reload.
  const dailyId = todos.find((t) => t.id === id)?.dailyId;
  if (dailyId) {
    const day = date || getTodayDate();
    updateDailyTask(dailyId, (d) => ({ ...d, skipDates: [...(d.skipDates ?? []), day] }));
  }
  return updated;
}

export function updateTodoText(id: string, text: string, date?: string): Todo[] {
  return updateTodo(id, { text }, date);
}

// Change a todo's title and/or note. An empty note removes it.
export function updateTodo(id: string, changes: { text?: string; note?: string }, date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.map((t) => {
    if (t.id !== id) return t;
    const next = { ...t, ...(changes.text !== undefined ? { text: changes.text } : {}) };
    if (changes.note === undefined) return next;
    const { note: _n, ...rest } = next;
    return changes.note.trim() ? { ...rest, note: changes.note.trim() } : rest;
  });
  saveTodos(updated, date);
  syncDailyFrom(updated.find((t) => t.id === id));
  return updated;
}

export function clearCompletedTodos(date?: string): Todo[] {
  const todos = loadTodos(date);
  const updated = todos.filter((t) => !t.completed);
  saveTodos(updated, date);
  const day = date || getTodayDate();
  putInBin(todos.filter((t) => t.completed), day);
  for (const t of todos) {
    if (t.completed && t.dailyId)
      updateDailyTask(t.dailyId, (d) => ({
        ...d,
        skipDates: [...(d.skipDates ?? []), day],
        doneDates: [...(d.doneDates ?? []), day],
      }));
  }
  return updated;
}

// ---------------- Bin ----------------
// Tasks the user deletes wait in a synced doc for BIN_DAYS, so they can be put back on any device.
// deleteTodo itself doesn't use the bin: moves call it too. restoreTodo takes a task back out.

export const BIN_DAYS = 7;
const BIN_MS = BIN_DAYS * 24 * 60 * 60 * 1000;

const readBin = () => readDoc<BinDoc>(BIN_DOC);

function writeBin(items: BinItem[]): void {
  writeDoc(BIN_DOC, { items });
  markDirty(BIN_DOC);
}

// What's in the bin, newest first. Anything older than BIN_DAYS is left out.
export function loadBin(now = Date.now()): BinItem[] {
  return readBin()
    .items.filter((i) => now - i.deletedAt < BIN_MS)
    .sort((a, b) => b.deletedAt - a.deletedAt);
}

// Expired entries are dropped whenever the bin is written, and their attachments deleted. This device's
// bin may be older than another's (it syncs when the Bin opens), so a file a task here still points to
// (the task was restored elsewhere) is kept.
function putInBin(todos: Todo[], date: string, now = Date.now()): void {
  if (typeof window === "undefined" || !todos.length) return;
  const ids = new Set(todos.map((t) => t.id));
  const items = readBin().items;
  const kept = items.filter((i) => now - i.deletedAt < BIN_MS && !ids.has(i.todo.id));
  const expired = items.filter((i) => now - i.deletedAt >= BIN_MS).flatMap((i) => i.todo.media ?? []);
  writeBin([...kept, ...todos.map((todo) => ({ todo, date, deletedAt: now, updatedAt: now }))]);
  if (expired.length) {
    const used = new Set(Object.values(loadAllTodos()).flat().flatMap((t) => (t.media ?? []).map((m) => m.id)));
    const gone = expired.map((m) => m.id).filter((id) => !used.has(id));
    if (gone.length) void deleteMedia(gone);
  }
}

// Take attachments out of the bin's tasks (after they were deleted for good from Stats → App).
export function removeMediaFromBin(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  const items = readBin().items;
  if (!items.some((i) => i.todo.media?.some((m) => ids.has(m.id)))) return;
  const now = Date.now();
  writeBin(
    items.map((i) => {
      if (!i.todo.media?.some((m) => ids.has(m.id))) return i;
      const media = i.todo.media.filter((m) => !ids.has(m.id));
      const { media: _m, ...todo } = i.todo;
      return { ...i, todo: media.length ? { ...todo, media } : todo, updatedAt: now };
    })
  );
}

function takeFromBin(id: string): void {
  if (typeof window === "undefined") return;
  const items = readBin().items;
  if (items.some((i) => i.todo.id === id)) writeBin(items.filter((i) => i.todo.id !== id));
}

// Delete a task the user chose to delete, keeping it in the bin.
export function binTodo(id: string, date?: string): Todo[] {
  const day = date || getTodayDate();
  const todo = loadTodos(day).find((t) => t.id === id);
  const updated = deleteTodo(id, day);
  if (todo) putInBin([todo], day);
  return updated;
}

// Put a binned task back on its day. The day's month is pulled first, so it lands in the latest copy.
export async function restoreFromBin(id: string): Promise<BinItem | null> {
  const item = readBin().items.find((i) => i.todo.id === id);
  if (!item) return null;
  await syncPlanner([item.date]);
  restoreTodo(item.todo, item.date);
  return item;
}

// The bin isn't part of every planner sync: it's pulled when the Bin screen opens. A push from a
// device that never pulled it merges on the server's 409, so nothing is lost.
export async function syncBin(): Promise<boolean | null> {
  const changed = await syncKeys([BIN_DOC]);
  return changed && changed.length > 0;
}

// Days that have todos, most recent first.
export function getAllStoredDates(): string[] {
  if (typeof window === "undefined") return [];
  const dates = new Set<string>();
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    const m = key?.startsWith(STORAGE_PREFIX) ? MONTH_DOC.exec(key.slice(STORAGE_PREFIX.length)) : null;
    if (m) readMonth(m[1]).items.forEach((item) => dates.add(item.date));
  }
  return Array.from(dates).sort().reverse();
}

export function loadAllTodos(): Record<string, Todo[]> {
  return Object.fromEntries(getAllStoredDates().map((date) => [date, loadTodos(date)]));
}

// ---------------- Day templates ----------------

// Save a day's one-off tasks as a named layout. Repeating tasks are left out: they arrive on their
// own. Resolves to how many tasks were saved; nothing is saved for a day with none.
export function saveDayAsTemplate(name: string, date: string): number {
  const items: TemplateItem[] = loadTodos(date)
    .filter((t) => !t.dailyId)
    .map((t) => ({
      text: t.text,
      ...(t.note ? { note: t.note } : {}),
      ...(t.priority ? { priority: t.priority } : {}),
      ...(t.tag ? { tag: t.tag } : {}),
      ...(t.start !== undefined ? { start: t.start, duration: t.duration ?? DEFAULT_DURATION } : {}),
      ...(t.subtasks?.length ? { subtasks: t.subtasks.map((s) => s.text) } : {}),
    }));
  if (items.length) saveTemplate(name, items);
  return items.length;
}

// Add a template's tasks to a day as new, unfinished tasks. One already there at the same time is
// skipped, so applying twice doesn't double up.
export function applyTemplate(id: string, date: string): { todos: Todo[]; added: number } {
  const todos = loadTodos(date);
  const items = loadTemplates().find((t) => t.id === id)?.items ?? [];
  const fresh = items
    .filter((i) => !todos.some((t) => t.text === i.text && t.start === i.start))
    .map((i): Todo => ({
      id: crypto.randomUUID(),
      text: i.text,
      completed: false,
      createdAt: new Date().toISOString(),
      ...(i.note ? { note: i.note } : {}),
      ...(i.priority ? { priority: i.priority } : {}),
      ...(i.tag ? { tag: i.tag } : {}),
      ...(i.start !== undefined ? { start: i.start, duration: i.duration ?? DEFAULT_DURATION } : {}),
      ...(i.subtasks?.length ? { subtasks: i.subtasks.map((text) => ({ id: crypto.randomUUID(), text, done: false })) } : {}),
    }));
  const updated = [...todos, ...fresh];
  if (fresh.length) saveTodos(updated, date);
  return { todos: updated, added: fresh.length };
}

// ---------------- Sync ----------------

const plannerKeys = (months: string[]) => [DAILY_DOC, LOG_DOC, SETTINGS_DOC, ...Array.from(new Set(months)).map(monthDocKey)];

// Months from PLANNER_EPOCH through a few months ahead, for views that need every day.
function allMonths(): string[] {
  const months: string[] = [];
  const end = new Date();
  end.setMonth(end.getMonth() + 3);
  const last = monthOf(toDateString(end));
  for (let d = new Date(PLANNER_EPOCH + "-01T00:00:00"); monthOf(toDateString(d)) <= last; d.setMonth(d.getMonth() + 1)) {
    months.push(monthOf(toDateString(d)));
  }
  return months;
}

// Pull the months holding `dates`, and the daily tasks, from the server. Recently synced docs are
// skipped unless `force`. Resolves to whether anything changed here, or null when offline.
export async function syncPlanner(dates: string[], force = false): Promise<boolean | null> {
  const changed = await syncKeys(plannerKeys(dates.map(monthOf)), { force });
  return changed && changed.length > 0;
}

// Every month up to the next one, for the overdue and due-soon trays. Next month is there because a
// task due soon may be planned just past the month's end.
export async function syncTrayPlanner(): Promise<boolean | null> {
  const today = new Date();
  const nextMonth = monthOf(toDateString(new Date(today.getFullYear(), today.getMonth() + 1, 1)));
  const changed = await syncKeys(plannerKeys(allMonths().filter((m) => m <= nextMonth)));
  return changed && changed.length > 0;
}

export async function syncAllPlanner(force = false): Promise<boolean | null> {
  const changed = await syncKeys(plannerKeys(allMonths()), { force });
  return changed && changed.length > 0;
}

// While a view shows `dates`, re-sync them when the tab comes back into view, and call
// `onChange` when another device's edits arrive.
export function usePlannerSync(dates: string[], onChange: () => void): void {
  const keys = plannerKeys(dates.map(monthOf)).join(",");
  useEffect(() => {
    const list = keys.split(",");
    const stop = watchKeys(list);
    const onSync = (e: Event) => {
      if ((e as CustomEvent<{ keys: string[] }>).detail.keys.some((k) => list.includes(k))) onChange();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      stop();
      window.removeEventListener(SYNC_EVENT, onSync);
    };
    // onChange reloads from localStorage; re-subscribe only when the months change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
}
