import type { PlacedNudge } from "./goalWork";
import type { HabitDone } from "./plannerHabits";
import { fmtTime } from "./reminders";
import { DEFAULT_DURATION, leaveAt, shiftDate, sortTodos, toDateString, type DayLog, type OverdueTodo, type Todo } from "./todos";

// What the top of Today shows, decided from the day's tasks and the time (minutes after midnight):
// the block under way, the free time before the next one, a wrap-up once the last block is over,
// or "all done". Pure, so the card's rules are tested on their own.
export type TodayCard =
  | { kind: "block"; todo: Todo; end: number }
  | { kind: "free"; next: Todo | null; anytime: Todo[] }
  | { kind: "wrap"; open: number }
  | { kind: "done"; count: number }
  | null; // nothing planned

const endOf = (t: Todo) => t.start! + (t.duration ?? DEFAULT_DURATION);
export const ANYTIME_SHOWN = 3;

export function todayCard(todos: Todo[], now: number): TodayCard {
  if (!todos.length) return null;
  const open = sortTodos(todos).filter((t) => !t.completed);
  if (!open.length) return { kind: "done", count: todos.length };
  const blocks = todos.filter((t) => t.start !== undefined);
  const live = open.find((t) => t.start !== undefined && t.start <= now && now < endOf(t));
  if (live) return { kind: "block", todo: live, end: endOf(live) };
  if (blocks.length && now >= Math.max(...blocks.map(endOf))) return { kind: "wrap", open: open.length };
  const next = open.filter((t) => t.start !== undefined && t.start > now).sort((a, b) => a.start! - b.start!)[0] ?? null;
  return { kind: "free", next, anytime: open.filter((t) => t.start === undefined).slice(0, ANYTIME_SHOWN) };
}

// "3 of 9 done · 2h 15m of 5h planned": tasks, and the scheduled minutes among them.
export type DayProgress = { done: number; total: number; doneMinutes: number; plannedMinutes: number };

export function dayProgress(todos: Todo[]): DayProgress {
  const blocks = todos.filter((t) => t.start !== undefined);
  const minutes = (ts: Todo[]) => ts.reduce((n, t) => n + (t.duration ?? DEFAULT_DURATION), 0);
  return {
    done: todos.filter((t) => t.completed).length,
    total: todos.length,
    doneMinutes: minutes(blocks.filter((t) => t.completed)),
    plannedMinutes: minutes(blocks),
  };
}

// The schedule's Done column: wake and sleep, water (drinks within the same quarter hour together), and
// each habit, task and checklist item ticked off on this day, at the time it was ticked. Both planners draw it.
// `clock` is the time to show when it isn't where the mark sits (a bedtime after midnight sits at the day's end); `ms` is when a tick happened.
export type DayMark = { key: string; at: number; text: string; time?: string; tone: "emerald" | "amber" | "violet" | "sky"; title?: string; clock?: number; ms?: number };
const snapMark = (mins: number) => Math.round(mins / 15) * 15;

// With `lane`, a ticked task that has its own block is left out: the block shows its tick time itself.
export function dayMarks(log: DayLog, todos: Todo[], date: string, opts: { lane?: boolean; habits?: HabitDone[] } = {}): DayMark[] {
  const marks: DayMark[] = [];
  const clock = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
  if (log.wake) marks.push({ key: "wake", at: clock(log.wake), text: `🌅 Woke ${fmtTime(clock(log.wake))}`, tone: "amber" });
  // A bedtime before noon was after midnight, at the end of this day's night, so it goes at the bottom.
  if (log.sleep) {
    const at = clock(log.sleep);
    const late = at < 12 * 60;
    marks.push({ key: "sleep", at: late ? 24 * 60 - 15 : at, text: `😴 Sleep ${fmtTime(at)}${late ? " (after midnight)" : ""}`, tone: "violet", clock: at });
  }
  const slots = new Map<number, number>();
  for (const d of log.drinks ?? []) slots.set(snapMark(d.at), (slots.get(snapMark(d.at)) ?? 0) + d.ml);
  slots.forEach((ml, at) => marks.push({ key: `water-${at}`, at, text: `💧 ${ml} ml · ${fmtTime(at)}`, tone: "sky" }));
  for (const h of opts.habits ?? []) {
    const text = h.note ? `${h.label} · ${h.note}` : h.label;
    const time = fmtTime(h.at);
    marks.push({ key: `habit-${h.id}`, at: h.at, text: `✓ ${text}`, time, tone: "emerald", title: `${text} · done ${time}`, ms: new Date(`${date}T${hhmm(h.at)}`).getTime() });
  }
  // Tasks and checklist items ticked off on this day, at the time they were ticked.
  const doneToday = (ms?: number) => ms !== undefined && toDateString(new Date(ms)) === date;
  const minuteOf = (ms: number) => new Date(ms).getHours() * 60 + new Date(ms).getMinutes();
  for (const t of todos) {
    if (t.completed && doneToday(t.doneAt) && !(opts.lane && t.start !== undefined)) {
      const time = fmtTime(minuteOf(t.doneAt!));
      marks.push({ key: `done-${t.id}`, at: minuteOf(t.doneAt!), text: `✓ ${t.text}`, time, tone: "emerald", title: `${t.text} · done ${time}`, ms: t.doneAt });
    }
    for (const st of t.subtasks ?? [])
      if (st.done && doneToday(st.doneAt)) {
        const time = fmtTime(minuteOf(st.doneAt!));
        marks.push({ key: `done-${t.id}-${st.id}`, at: minuteOf(st.doneAt!), text: `✓ ${st.text}`, time, tone: "emerald", title: `${st.text} (${t.text}) · done ${time}`, ms: st.doneAt });
      }
  }
  return marks;
}

// ---------------- The Done lane ----------------

// The Done lane is the Done column drawn narrow beside the blocks: an icon and a short time per mark.
// Ticks within TICK_MERGE_MS of the one before merge into one mark with a count; marks are then pushed
// down so they never sit closer than one mark's height, while each keeps its real time.
export const TICK_MERGE_MS = 2 * 60 * 1000;
export type LaneMark = { key: string; at: number; y: number; icon: string; time: string; text: string; tone: DayMark["tone"]; count: number; items: { text: string; time: string }[]; title: string };

export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const within = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
};

export function groupMarks(marks: DayMark[]): LaneMark[] {
  const sorted = [...marks].sort((a, b) => a.at - b.at || (a.ms ?? 0) - (b.ms ?? 0) || a.key.localeCompare(b.key));
  const out: LaneMark[] = [];
  let tickGroup: { marks: DayMark[]; last: number } | null = null;
  const flushTicks = () => {
    if (!tickGroup) return;
    const g = tickGroup.marks;
    const first = g[0];
    const time = hhmm(first.at);
    const items = g.map((m) => ({ text: m.text.replace(/^✓ /, ""), time: hhmm(m.at) }));
    const span = g.length > 1 ? ` · within ${within(g[g.length - 1].ms! - first.ms!)}` : "";
    out.push({
      key: g.length > 1 ? `ticks-${first.key}` : first.key,
      at: first.at,
      y: first.at,
      icon: g.length > 1 ? `✓${g.length}` : "✓",
      time,
      text: g.length > 1 ? `Ticked ${time}${span}` : first.text,
      tone: "emerald",
      count: g.length,
      items,
      title: g.length > 1 ? `Ticked ${time}${span}` : first.title ?? first.text,
    });
    tickGroup = null;
  };
  for (const m of sorted) {
    if (m.ms !== undefined) {
      if (tickGroup && m.ms - tickGroup.last <= TICK_MERGE_MS) {
        tickGroup.marks.push(m);
        tickGroup.last = m.ms;
      } else {
        flushTicks();
        tickGroup = { marks: [m], last: m.ms };
      }
      continue;
    }
    const icon = m.key === "wake" ? "🌅" : m.key === "sleep" ? "😴" : "💧";
    const clock = m.clock ?? m.at;
    out.push({ key: m.key, at: m.at, y: m.at, icon, time: hhmm(clock), text: m.text, tone: m.tone, count: 1, items: [], title: m.title ?? m.text });
  }
  flushTicks();
  return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

// Push each mark down until it is `minGap` minutes below the one above (marks sorted by `at`).
// `floor` is the earliest a mark may sit (a laptop's timeline starts after midnight; a mark from before that sits at its top).
export function stackMarks(marks: LaneMark[], minGap: number, floor = 0): LaneMark[] {
  let bottom = -Infinity;
  return marks.map((m) => {
    const y = Math.max(m.at, floor, bottom + minGap);
    bottom = y;
    return { ...m, y };
  });
}

// What the lane holds for a day, ready to draw. `minGap` is one mark's height in minutes.
export const laneMarks = (log: DayLog, todos: Todo[], date: string, minGap: number, floor = 0, habits: HabitDone[] = []): LaneMark[] => stackMarks(groupMarks(dayMarks(log, todos, date, { lane: true, habits })), minGap, floor);

// ---------------- Left from earlier ----------------

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type Leftover = { items: OverdueTodo[]; title: string };

// The one card for unfinished tasks from before. On today: the overdue ones in the order given (the caller has already taken
// out what's under Deadlines); "from yesterday" when they all are, else "from earlier".
// On another day: the unfinished tasks of the day before the one shown, titled by that day's weekday.
export function leftFromEarlier(date: string, today: string, overdue: OverdueTodo[], dayBefore: Todo[]): Leftover {
  if (date === today) {
    const yesterday = shiftDate(today, -1);
    const n = overdue.length;
    return { items: overdue, title: `${n} left from ${n > 0 && overdue.every((o) => o.date === yesterday) ? "yesterday" : "earlier"}` };
  }
  const before = shiftDate(date, -1);
  return { items: dayBefore.map((todo) => ({ date: before, todo })), title: `${dayBefore.length} left from ${WEEKDAYS[new Date(before + "T00:00:00").getDay()]}` };
}

// The card can be put away for the rest of today, on this device. It stays away until the day changes
// or a task that wasn't there lands in it.
export const LEFTOVER_HIDDEN_KEY = "reel-radar-planner-leftover-hidden";

export function hideLeftover(today: string, ids: string[]) {
  try {
    localStorage.setItem(LEFTOVER_HIDDEN_KEY, JSON.stringify({ date: today, ids }));
  } catch {
    // Storage refused: the card stays until the page closes.
  }
}

export function leftoverHidden(today: string, ids: string[]): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(LEFTOVER_HIDDEN_KEY) || "null") as { date?: string; ids?: string[] } | null;
    return !!saved && saved.date === today && Array.isArray(saved.ids) && ids.every((id) => saved.ids!.includes(id));
  } catch {
    return false;
  }
}

// Where the laptop's timeline starts: the hour of the earlier of the wake time and the first block, 06:00 if neither.
export function timelineFrom(wake: string | undefined, todos: Todo[]): number {
  const starts = todos.filter((t) => t.start !== undefined).map((t) => t.start!);
  if (wake && /^\d{2}:\d{2}$/.test(wake)) starts.push(Number(wake.slice(0, 2)) * 60 + Number(wake.slice(3)));
  return starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : 6 * 60;
}

// ---------------- The day as one line ----------------

// Today's timeline, top to bottom: what's done, tasks, habits and water (at the time of each), blocks that came and went, the time now with
// the block under way, then what's next with the free time between. Only the order and the times are decided here.
export type LineItem =
  | { kind: "done"; key: string; at: number | null; todo: Todo }
  | { kind: "habit"; key: string; at: number; label: string; note?: string }
  | { kind: "water"; key: string; at: number; until: number; ml: number; drinks: number }
  | { kind: "block"; key: string; at: number; end: number; todo: Todo }
  | { kind: "event"; key: string; at: number; end: number; title: string }
  | { kind: "now"; key: string; at: number; todo: Todo | null; end: number }
  | { kind: "goal"; key: string; at: number; end: number; offer: PlacedNudge }
  | { kind: "gap"; key: string; from: number; to: number; first: boolean };
export type LineEvent = { title: string; start: number; end: number };

export const DAY_END = 24 * 60;
const MIN_GAP = 15; // shorter breaks aren't worth a line
const LAST_GAP = 23 * 60; // nor is what's left of the day after this

// Drinks with nothing else between them are one line, at the first one's time.
function joinWater(items: LineItem[]): LineItem[] {
  const out: LineItem[] = [];
  for (const i of items) {
    const last = out[out.length - 1];
    if (i.kind === "water" && last?.kind === "water") out[out.length - 1] = { ...last, until: i.until, ml: last.ml + i.ml, drinks: last.drinks + i.drinks };
    else out.push(i);
  }
  return out;
}

// `now` is null on any day but today; `past` leaves out the free time (it's gone). A task being focused on (`focusId`)
// takes the place at now, whenever it was planned for. `gaps: false` while a filter hides some of the blocks.
export function dayLine(todos: Todo[], opts: { date: string; now: number | null; past?: boolean; events?: LineEvent[]; focusId?: string; gaps?: boolean; habits?: HabitDone[]; drinks?: DayLog["drinks"] }): LineItem[] {
  const { date, now, past, events = [], focusId, gaps = true, habits = [], drinks = [] } = opts;
  const open = todos.filter((t) => !t.completed);
  const focused = now === null || !focusId ? undefined : open.find((t) => t.id === focusId);
  const blocks = open.filter((t) => t.start !== undefined && t.id !== focused?.id);
  const live = now === null || focusId ? undefined : blocks.filter((t) => t.start! <= now && now < endOf(t)).sort((a, b) => a.start! - b.start!)[0];
  const doneAt = (t: Todo) => {
    if (t.doneAt === undefined || toDateString(new Date(t.doneAt)) !== date) return t.start ?? null;
    const d = new Date(t.doneAt);
    return d.getHours() * 60 + d.getMinutes();
  };
  const done = [
    ...todos.filter((t) => t.completed).map((todo): LineItem & { kind: "done" } => ({ kind: "done", key: todo.id, at: doneAt(todo), todo })),
    ...habits.map((h): LineItem & { kind: "habit" } => ({ kind: "habit", key: `habit-${h.id}`, at: h.at, label: h.label, note: h.note })),
    ...drinks.map((d, i): LineItem & { kind: "water" } => ({ kind: "water", key: `water-${i}`, at: d.at, until: d.at, ml: d.ml, drinks: 1 })),
  ].sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
  const timed = [
    ...blocks.filter((t) => t !== live).map((todo): LineItem & { kind: "block" } => ({ kind: "block", key: todo.id, at: todo.start!, end: endOf(todo), todo })),
    ...events.map((e, i): LineItem & { kind: "event" } => ({ kind: "event", key: `event-${i}`, at: e.start, end: e.end, title: e.title })),
  ].sort((a, b) => a.at - b.at);

  const place = (i: LineItem) => (i.kind === "gap" ? i.from : (i.at ?? -1));
  const merge = (a: LineItem[], b: LineItem[]) => [...a, ...b].sort((x, y) => place(x) - place(y));
  const withGaps = (items: typeof timed, from: number | null): LineItem[] => {
    const out: LineItem[] = [];
    let cursor = from;
    const gap = (to: number) => {
      if (gaps && !past && cursor !== null && to - cursor >= MIN_GAP) out.push({ kind: "gap", key: `gap-${cursor}`, from: cursor, to, first: cursor === now && !live });
    };
    for (const i of items) {
      gap(i.kind === "block" ? leaveAt(i.todo) : i.at); // the way there isn't free
      out.push(i);
      cursor = Math.max(cursor ?? 0, i.end);
    }
    if (cursor !== null && cursor < LAST_GAP) gap(DAY_END);
    return out;
  };

  if (now === null) return joinWater(merge(done, withGaps(timed, null)));
  const over = timed.filter((i) => i.end <= now);
  const ahead = timed.filter((i) => i.end > now);
  const end = live ? endOf(live) : now;
  return [...joinWater(merge(done, over)), { kind: "now", key: "now", at: now, todo: focused ?? live ?? null, end }, ...withGaps(ahead, end)];
}

// Puts goals' offers into the line at their times, each taking its part out of the free time it stands in.
export function withOffers(items: LineItem[], offers: PlacedNudge[]): LineItem[] {
  const out = [...items];
  for (const offer of offers) {
    const at = offer.start;
    if (at === null) continue;
    const row: LineItem = { kind: "goal", key: `goal-${offer.goal.id}`, at, end: at + offer.minutes, offer };
    const gap = out.findIndex((i) => i.kind === "gap" && i.from <= at && at + offer.minutes <= i.to);
    if (gap >= 0) {
      const g = out[gap] as LineItem & { kind: "gap" };
      const rest: LineItem[] = [row];
      if (at - g.from >= MIN_GAP) rest.unshift({ ...g, to: at });
      if (g.to - row.end >= MIN_GAP && row.end < LAST_GAP) rest.push({ ...g, key: `gap-${row.end}`, from: row.end, first: false });
      out.splice(gap, 1, ...rest);
      continue;
    }
    const now = out.findIndex((i) => i.kind === "now");
    const next = out.findIndex((i, n) => n > now && (i.kind === "gap" ? i.from : (i.at ?? -1)) > at);
    out.splice(next < 0 ? out.length : next, 0, row);
  }
  return out;
}

// Where a task goes when it's added to a gap: its first quarter hour, or its start when the gap is too short for that.
export function gapStart(from: number, to: number): number {
  const next = Math.ceil(from / 15) * 15;
  return next < to ? next : from;
}

// The times offered in a gap while a task is being dragged: every half hour of a short one, every hour of a long one.
export function gapSlots(from: number, to: number): number[] {
  const first = gapStart(from, to);
  const step = to - first <= 120 ? 30 : 60;
  const out = [first];
  for (let t = Math.floor(first / step) * step + step; t < to; t += step) out.push(t);
  return out;
}

// ---------------- The check-in ----------------

const NIGHT_FROM = 18 * 60; // from 6 PM the bedtime asked for is tonight's

// The day whose `sleep` the check-in's bedtime reads and writes. A bedtime belongs to the day its night began on, so during
// today it's last night's, on yesterday's log, unless one after midnight was put on today's already; from 6 PM it's tonight's.
// On any other day it is that day's own.
export function bedtimeDay(logs: Record<string, DayLog>, date: string, today: string, now: number): string {
  if (date !== today || now >= NIGHT_FROM) return date;
  const own = logs[date]?.sleep;
  const before = shiftDate(date, -1);
  return own && own < "12:00" && !logs[before]?.sleep ? date : before;
}

// What the check-in still waits for: the wake time, last night's bedtime (on the day before, or after midnight on this one)
// and the weight. Water has no end to wait for.
export function checkInLeft(logs: Record<string, DayLog>, date: string): number {
  const log = logs[date] ?? {};
  const bed = logs[shiftDate(date, -1)]?.sleep || (log.sleep && log.sleep < "12:00");
  return [log.wake, bed, log.weight].filter((v) => v === undefined || v === "" || v === false).length;
}

// Whether today's unfilled check-in stands open at the time now: until the first block starts, or noon on a day without blocks.
export function checkInOpen(left: number, todos: Todo[], now: number): boolean {
  const starts = todos.filter((t) => t.start !== undefined).map((t) => t.start!);
  return left > 0 && now < (starts.length ? Math.min(...starts) : 12 * 60);
}
