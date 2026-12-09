import { fmtTime } from "./reminders";
import { DEFAULT_DURATION, shiftDate, sortTodos, toDateString, type DayLog, type OverdueTodo, type Todo } from "./todos";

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
// each task and checklist item ticked off on this day, at the time it was ticked. Both planners draw it.
// `clock` is the time to show when it isn't where the mark sits (a bedtime after midnight sits at the day's end); `ms` is when a tick happened.
export type DayMark = { key: string; at: number; text: string; time?: string; tone: "emerald" | "amber" | "violet" | "sky"; title?: string; clock?: number; ms?: number };
const snapMark = (mins: number) => Math.round(mins / 15) * 15;

// With `lane`, a ticked task that has its own block is left out: the block shows its tick time itself.
export function dayMarks(log: DayLog, todos: Todo[], date: string, opts: { lane?: boolean } = {}): DayMark[] {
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
export const laneMarks = (log: DayLog, todos: Todo[], date: string, minGap: number, floor = 0): LaneMark[] => stackMarks(groupMarks(dayMarks(log, todos, date, { lane: true })), minGap, floor);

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
