import { suggestSteps, spreadStages, weeklyMinutes } from "./goalCoach";
import { goalStart, hasStarted, judgeGoal, lateStages, weeksBehind, type GoalVerdict, type MeasuredGoals } from "./goalProgress";
import { fmtAmount, fromMoney, isPaused, type GoalStage, type GoalWork } from "./goals";
import { computeGoalProgress } from "./plannerInsights";
import { postponeCount, whyOf, type WhyId } from "./postpone";
import { doneInWeek, weekDays } from "./plannerHabits";
import type { Goal, LogItemDef } from "./plannerSettings";
import { DEFAULT_DURATION, leaveAt, repeatsOn, WATER_ID, weekday, weekOf } from "./reminders";
import type { DailyTask, DayLog, Todo } from "./todos";

// What goals ask of a week and a day (pure): which steps are still to do, where they fit in free time, whether the goals
// together are too much, and what can be done about one that stays behind. lib/todos/goalSteps.ts reads the planner for it.

export type GoalContext = { today: string; days: Record<string, Todo[]>; daily: DailyTask[]; logs: Record<string, DayLog>; items: LogItemDef[]; measured: MeasuredGoals };
export type Span = { from: number; to: number }; // minutes after midnight

const SNAP = 15;
const STAGE_MINUTES = 60;
const TILE_MINUTES = 20; // a habit ticked in the day log: what a day of it is taken to need
const DAY = 86400000;
const between = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const plus = (date: string, n: number) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const endOf = (t: Todo) => t.start! + (t.duration ?? DEFAULT_DURATION);
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const verdictOf = (g: Goal, ctx: GoalContext): GoalVerdict | null =>
  judgeGoal(g, { logs: ctx.logs, items: ctx.items, today: ctx.today, finished: finishedDays(g, ctx), measured: ctx.measured[g.id] });
const finishedDays = (g: Goal, ctx: GoalContext) => computeGoalProgress(g.id, ctx.days, ctx.daily, ctx.today, ctx.today).finished;

const live = (g: Goal, date: string) => !g.doneAt && !g.archivedAt && hasStarted(g, date) && !isPaused(g, date) && !(g.by && g.by < date);
export const nextStage = (g: Goal): GoalStage | undefined => (g.stages ?? []).filter((s) => !s.doneAt).sort((a, b) => (a.by ?? "9999").localeCompare(b.by ?? "9999"))[0];

// The steps a goal offers: its own, and a project's next stage. A number or habit goal without any gets the first idea
// the app has for it, unless habits carry it. A habit ticked in the day log, a limit, a level and a savings goal offer only their own.
export function workOf(g: Goal, today: string): GoalWork[] {
  const own = g.work ?? [];
  const stage = nextStage(g);
  if (stage) return [...own, { id: stage.id, text: stage.text, minutes: STAGE_MINUTES, times: 0 }];
  if (own.length || g.habits?.length || fromMoney(g) || !(g.kind === "number" || (g.kind === "habit" && !g.source))) return own;
  const { why: _w, pick: _p, ...idea } = suggestSteps(g, today)[0];
  return [{ id: "idea", ...idea }];
}

// ---------------- Habits that help ----------------

export type HabitWeek = { item: LogItemDef; done: number; of?: number }; // of: days a week it asks for; unset without a target
const helpers = (g: Goal, ctx: GoalContext) => (g.habits ?? []).flatMap((id) => ctx.items.find((i) => i.id === id && (!i.removed || i.id === WATER_ID)) ?? []);
// This week's count for each habit of the goal, from the day log.
export const habitsThisWeek = (g: Goal, ctx: GoalContext): HabitWeek[] => helpers(g, ctx).map((item) => ({ item, done: doneInWeek(ctx.logs, item, ctx.today), of: weekDays(item) }));

const HABIT_WEEKS = 3;
const KEPT = 0.8; // this much of what a habit asks for counts as keeping it
// Were the habits kept over the last 3 whole weeks? `missed`: the one furthest from what it asks, with its usual week.
// Null when none of them has a target, or the goal hasn't run for a whole week.
export function habitsKept(g: Goal, ctx: GoalContext): { missed: HabitWeek | null } | null {
  const monday = weekOf(ctx.today)[0];
  const ends = Array.from({ length: HABIT_WEEKS }, (_, i) => plus(monday, -7 * i - 1)).filter((end) => plus(end, -6) >= goalStart(g));
  const rows = helpers(g, ctx).flatMap((item): (HabitWeek & { of: number })[] => {
    const of = weekDays(item);
    return of && ends.length ? [{ item, of, done: ends.reduce((n, end) => n + Math.min(of, doneInWeek(ctx.logs, item, end)), 0) / ends.length }] : [];
  });
  if (!rows.length) return null;
  const worst = rows.reduce((a, b) => (b.done / b.of < a.done / a.of ? b : a));
  return { missed: worst.done / worst.of < KEPT ? { ...worst, done: Math.round(worst.done) } : null };
}

const isFor = (w: GoalWork, t: Todo) => (t.goalStep ? t.goalStep === w.id : sameText(t.text, w.text));
const tasksOf = (g: Goal, ctx: GoalContext, dates: string[]) => dates.flatMap((date) => (ctx.days[date] ?? []).filter((t) => t.goalId === g.id).map((todo) => ({ date, todo })));

// How many more times a week the steps are needed than planned, when a goal has fallen behind: up to twice.
function catchUp(g: Goal, v: GoalVerdict | null, today: string, most = 2): number {
  if (v?.status !== "behind" || !g.by || v.fraction === null || g.kind === "habit") return 1;
  const left = (between(today, g.by) + 1) / (between(goalStart(g), g.by) + 1);
  return left <= 0 ? most : Math.min(most, Math.max(1, (1 - v.fraction) / left));
}

const monthDates = (date: string) => {
  const [y, m] = date.split("-").map(Number);
  return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${date.slice(0, 8)}${String(i + 1).padStart(2, "0")}`);
};

// The copies of the goal's repeating tasks still to come in these days, which aren't in `days` until a day is opened.
function repeatsToCome(g: Goal, ctx: GoalContext, dates: string[]): number {
  const ahead = dates.filter((d) => d >= ctx.today);
  return ctx.daily
    .filter((d) => d.goalId === g.id)
    .reduce((n, d) => {
      const have = dates.filter((x) => (ctx.days[x] ?? []).some((t) => t.dailyId === d.id && (t.completed || x >= ctx.today))).length;
      if (d.timesPerWeek) return n + Math.max(0, d.timesPerWeek - have);
      if (d.after) return n + (have || !ahead.some((x) => x >= d.startDate && repeatsOn(d, x)) ? 0 : 1); // once, whichever day it's done
      return n + ahead.filter((x) => x >= d.startDate && repeatsOn(d, x) && !(ctx.days[x] ?? []).some((t) => t.dailyId === d.id)).length;
    }, 0);
}

export type Session = { key: string; goal: Goal; work: GoalWork; minutes: number };

// What a goal still needs in the week holding `date`: its steps, less what's done or already planned there. A missed one
// isn't counted as planned, so it is offered again.
export function sessionsLeft(g: Goal, ctx: GoalContext, date: string): Session[] {
  if (!live(g, date)) return [];
  const v = verdictOf(g, ctx);
  if (v?.status === "reached") return [];
  const factor = catchUp(g, v, ctx.today);
  const work = workOf(g, ctx.today);
  const week = weekOf(date);
  const counts = (x: { date: string; todo: Todo }) => x.todo.completed || x.date >= ctx.today;
  const inWeek = tasksOf(g, ctx, week).filter(counts);
  const out: Session[] = [];
  work.forEach((w) => {
    let n: number;
    if (w.times === 0) n = Object.keys(ctx.days).some((d) => ctx.days[d].some((t) => t.goalId === g.id && isFor(w, t))) ? 0 : 1;
    else if (w.per === "month") n = tasksOf(g, ctx, monthDates(date)).filter((x) => counts(x) && isFor(w, x.todo)).length < w.times ? 1 : 0;
    else n = Math.min(7, Math.ceil(w.times * factor)) - inWeek.filter((x) => isFor(w, x.todo)).length;
    for (let i = 0; i < n; i++) out.push({ key: `${g.id}:${w.id}:${i}`, goal: g, work: w, minutes: w.minutes });
  });
  // The goal's other tasks and repeats in the week do the same job, so each takes one weekly step's place.
  let others = inWeek.filter((x) => !work.some((w) => isFor(w, x.todo))).length + repeatsToCome(g, ctx, week);
  const left = out.filter((s) => s.work.times === 0 || s.work.per === "month" || others-- <= 0);
  if (g.kind !== "habit" || g.per === "month" || !g.target) return left;
  // A habit needs days, not tasks: never more than are still missing.
  const missing = Math.max(0, g.target - habitDays(g, ctx, week).size);
  let kept = 0;
  return left.filter((s) => s.work.times === 0 || kept++ < missing);
}

// The days of the week a habit was done or is planned on.
function habitDays(g: Goal, ctx: GoalContext, week: string[]): Set<string> {
  const planned = tasksOf(g, ctx, week).filter((x) => !x.todo.completed && x.date >= ctx.today).map((x) => x.date);
  const done = [...finishedDays(g, ctx), ...(g.source ? [] : (g.entries ?? []).map((e) => e.date))].filter((d) => week.includes(d));
  return new Set([...done, ...planned]);
}

// ---------------- A day ----------------

export type Nudge = { goal: Goal; work: GoalWork; minutes: number; why: string };
const SOON = 14; // days before a stage's date that it is offered

// The goals to offer time to on `date`: behind their pace (or a stage due soon), with something left to do this week
// and nothing on this day yet. The one furthest behind for the time it has left comes first. Goals on track aren't here.
export function nudgesFor(goals: Goal[], ctx: GoalContext, date: string): Nudge[] {
  if (date < ctx.today) return [];
  const found = goals.flatMap((goal): (Nudge & { weight: number })[] => {
    if (!live(goal, date) || tasksOf(goal, ctx, [date]).length || ctx.daily.some((d) => d.goalId === goal.id && !d.timesPerWeek && d.startDate <= date && repeatsOn(d, date))) return [];
    const v = verdictOf(goal, ctx);
    const stage = nextStage(goal);
    const soon = stage?.by && between(date, stage.by) <= SOON ? stage.by : undefined;
    let why = v?.status === "behind" ? v.short : undefined;
    let gap = v?.gap ?? 0;
    if (goal.kind === "habit" && goal.target && goal.per !== "month") {
      const week = weekOf(date);
      const have = habitDays(goal, ctx, week).size;
      const pace = Math.floor((goal.target * (((weekday(date) + 6) % 7) + 1)) / 7);
      if (have >= pace && v?.status !== "behind") return [];
      why = `${have} of ${goal.target} days so far`;
      gap = Math.max(gap, (pace - have) / goal.target);
    } else if (!why && soon) why = `due ${new Date(`${soon}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
    if (!why) return [];
    const next = sessionsLeft(goal, ctx, date)[0];
    if (!next) return [];
    const whole = goal.by ? between(goalStart(goal), goal.by) + 1 : 365;
    const left = goal.by ? Math.max(1, between(date, goal.by) + 1) : 365;
    return [{ goal, work: next.work, minutes: next.minutes, why, weight: (gap + 0.01) / (left / whole) }];
  });
  return found.sort((a, b) => b.weight - a.weight).map(({ weight: _w, ...n }) => n);
}

// The first time `minutes` fit between `busy`, at a quarter hour from `from` on, ending by `to`. Null when there is none.
export function firstFree(busy: Span[], minutes: number, from: number, to: number): number | null {
  let start = Math.ceil(from / SNAP) * SNAP;
  for (const b of [...busy].sort((x, y) => x.from - y.from)) {
    if (start + minutes <= b.from) break;
    if (b.to > start) start = Math.ceil(b.to / SNAP) * SNAP;
  }
  return start + minutes <= to ? start : null;
}

export type PlacedNudge = Nudge & { start: number | null }; // null: no free time left on the day

// Each offer in its own free time, the first one in the earliest.
export function placeNudges(nudges: Nudge[], busy: Span[], from: number, to: number): PlacedNudge[] {
  const taken = [...busy];
  return nudges.map((n) => {
    const start = firstFree(taken, n.minutes, from, to);
    if (start !== null) taken.push({ from: start, to: start + n.minutes });
    return { ...n, start };
  });
}

export const busyOf = (todos: Todo[]): Span[] => todos.filter((t) => t.start !== undefined).map((t) => ({ from: leaveAt(t), to: endOf(t) }));

// ---------------- A week ----------------

// A day as the week's plan sees it. `untimed`: minutes its tasks without a time will take.
export type PlanDay = { date: string; from: number; to: number; busy: Span[]; untimed: number };
export type PlacedSession = Session & { date: string; start: number };
const EVENING = 18 * 60;
const WEEKEND = 10 * 60;

const freeMinutes = (d: PlanDay, taken: Span[]) => {
  let n = 0;
  let at = d.from;
  for (const b of [...d.busy, ...taken].sort((x, y) => x.from - y.from)) {
    n += Math.max(0, Math.min(b.from, d.to) - at);
    at = Math.max(at, b.to);
  }
  return n + Math.max(0, d.to - at);
};

// Puts the sessions into the days' free time: goals take turns, one goal's sessions spread over the week, at most one of
// a step a day, at the goal's usual time (`usual`), else in the evening (from 10 at the weekend), else wherever they fit.
export function planWeek(sessions: Session[], days: PlanDay[], usual: Record<string, number> = {}): { placed: PlacedSession[]; unplaced: Session[] } {
  const taken = new Map<string, Span[]>(days.map((d) => [d.date, []]));
  const placed: PlacedSession[] = [];
  const unplaced: Session[] = [];
  const turn = new Map<Session, number>();
  const group = (s: Session) => `${s.goal.id}:${s.work.id}`;
  const sizes = new Map<string, number>();
  for (const s of sessions) {
    turn.set(s, sizes.get(group(s)) ?? 0);
    sizes.set(group(s), turn.get(s)! + 1);
  }
  for (const s of [...sessions].sort((a, b) => turn.get(a)! - turn.get(b)!)) {
    const ideal = ((turn.get(s)! + 0.5) * days.length) / sizes.get(group(s))! - 0.5;
    const order = days.map((d, i) => ({ d, far: Math.abs(i - ideal) })).sort((a, b) => a.far - b.far);
    let done = false;
    for (const { d } of order) {
      if (placed.some((p) => p.date === d.date && group(p) === group(s))) continue;
      const mine = taken.get(d.date)!;
      if (freeMinutes(d, mine) - d.untimed < s.minutes) continue;
      const busy = [...d.busy, ...mine];
      const prefer = Math.max(d.from, usual[s.goal.id] ?? ([0, 6].includes(weekday(d.date)) ? WEEKEND : EVENING));
      const start = firstFree(busy, s.minutes, prefer, d.to) ?? firstFree(busy, s.minutes, d.from, d.to);
      if (start === null) continue;
      mine.push({ from: start, to: start + s.minutes });
      placed.push({ ...s, date: d.date, start });
      done = true;
      break;
    }
    if (!done) unplaced.push(s);
  }
  return { placed: placed.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start), unplaced };
}

// The time a goal's tasks usually start: the middle of the last ones that were done.
export function usualStart(g: Goal, ctx: GoalContext): number | undefined {
  const starts = Object.keys(ctx.days)
    .sort()
    .flatMap((d) => ctx.days[d].filter((t) => t.goalId === g.id && t.completed && t.start !== undefined).map((t) => t.start!))
    .slice(-5)
    .sort((a, b) => a - b);
  return starts.length < 2 ? undefined : starts[Math.floor((starts.length - 1) / 2)];
}

// ---------------- Too many goals ----------------

// Minutes a week a goal takes when it goes to plan. Its habits are done anyway, so they add nothing.
export function weeklyNeed(g: Goal, today: string): number {
  if (g.work?.length) return weeklyMinutes(g.work) + (nextStage(g) && !weeklyMinutes(g.work) ? STAGE_MINUTES : 0);
  if (g.kind === "project") return STAGE_MINUTES;
  if (g.habits?.length) return 0;
  if (g.kind === "habit" && g.source) return Math.round(((g.target ?? 0) * TILE_MINUTES) / (g.per === "month" ? 4.345 : 1));
  if ((g.kind === "number" && !fromMoney(g)) || g.kind === "habit") return weeklyMinutes([suggestSteps(g, today)[0]]);
  return 0;
}

const WEEKS = 8;
const ENOUGH = 3; // weeks with something done, or "usually" is a guess
const FRESH_LIMIT = 7 * 60; // an hour a day, used until there is enough to go by

// Minutes a week that went into goals over the last 8 whole weeks, or null when too few of them had any.
export function usualWeek(goals: Goal[], ctx: GoalContext): number | null {
  const monday = weekOf(ctx.today)[0];
  const weeks = Array.from({ length: WEEKS }, (_, i) => {
    let n = 0;
    for (const date of weekOf(plus(monday, -7 * (i + 1)))) {
      for (const t of ctx.days[date] ?? []) if (t.completed && t.goalId) n += t.spent || t.duration || DEFAULT_DURATION;
      for (const g of goals) {
        const item = g.kind === "habit" && g.source ? ctx.items.find((x) => x.id === g.source) : undefined;
        const log = ctx.logs[date];
        if (item && (item.kind === "tick" ? log?.ticks?.[item.id] : log?.counts?.[item.id])) n += TILE_MINUTES;
      }
    }
    return n;
  });
  const used = weeks.filter(Boolean);
  return used.length < ENOUGH ? null : Math.round(used.reduce((a, b) => a + b, 0) / used.length);
}

export type Load = { rows: { goal: Goal; minutes: number }[]; total: number; usual: number | null; tooMuch: boolean };

// All goals running on the day `added` starts, with it, against what's usual.
export function loadWith(added: Goal, goals: Goal[], ctx: GoalContext): Load {
  const from = goalStart(added) > ctx.today ? goalStart(added) : ctx.today;
  const rows = [...goals.filter((g) => g.id !== added.id && live(g, from)), added].map((goal) => ({ goal, minutes: weeklyNeed(goal, ctx.today) })).filter((r) => r.minutes > 0);
  const total = rows.reduce((n, r) => n + r.minutes, 0);
  const usual = usualWeek(goals, ctx);
  return { rows, total, usual, tooMuch: rows.length > 1 && weeklyNeed(added, ctx.today) > 0 && total > (usual === null ? FRESH_LIMIT : usual * 1.15) };
}

// The same goal asking for about half as much: a habit's days, and every step's times.
export function smaller(g: Goal): Goal {
  const half = (n: number) => Math.max(1, Math.floor(n / 2));
  return { ...g, ...(g.kind === "habit" && g.target ? { target: half(g.target) } : g.kind === "number" && g.target ? { target: half(g.target) } : {}), ...(g.work ? { work: g.work.map((w) => (w.times ? { ...w, times: half(w.times) } : w)) } : {}) };
}

// ---------------- One that stays behind ----------------

const ASK_WEEKS = 3;
export type Stuck = {
  weeks: number;
  verdict: GoalVerdict;
  smaller?: number; // a target the speed so far reaches
  longer?: string; // the day the speed so far reaches the target
  minutes: number; // a week, to keep the target and the date
  restage?: GoalStage[]; // a project's open stages, dated again from today
  putOff: number; // times its steps were moved on
  why?: WhyId; // the reason given most
  habits?: { missed: HabitWeek | null }; // whether the habits that help were kept, when it has any to judge
};

// A goal that has been behind for 3 weeks and what could be done about it. Null when there's nothing to ask, unless `ask` is off.
export function stayingBehind(g: Goal, ctx: GoalContext, ask = true): Stuck | null {
  if (!live(g, ctx.today) || (ask && g.askAfter && g.askAfter > ctx.today)) return null;
  const input = { logs: ctx.logs, items: ctx.items, today: ctx.today, finished: finishedDays(g, ctx), measured: ctx.measured[g.id] };
  const weeks = weeksBehind(g, input);
  if (weeks < ASK_WEEKS) return null;
  const verdict = judgeGoal(g, input)!;
  const target = g.target ?? 0;
  const reaches = verdict.reaches ?? 0;
  let less: number | undefined;
  if (g.kind === "level") less = Math.round(reaches * 10) / 10;
  else if (g.unit === "₹") less = Math.floor(reaches / 1000) * 1000;
  else if (g.kind === "number") less = Math.floor(reaches);
  else if (g.kind === "habit") less = Math.max(1, Math.floor(reaches)); // one that is never done starts again at 1
  if (less !== undefined && (g.kind === "level" ? g.from === undefined || !(Math.min(g.from, target) < less && less < Math.max(g.from, target)) : less <= 0 || less >= target)) less = undefined;
  const longer = verdict.reachedOn && g.by && verdict.reachedOn > g.by && between(g.by, verdict.reachedOn) <= 1100 ? verdict.reachedOn : g.by && g.kind !== "habit" ? plus(g.by, 91) : undefined;
  const mine = Object.values(ctx.days).flat().filter((t) => t.goalId === g.id);
  const reasons = new Map<WhyId, number>();
  for (const w of mine.flatMap((t) => t.whys ?? [])) if (whyOf(w.why)) reasons.set(w.why, (reasons.get(w.why) ?? 0) + 1);
  return {
    weeks,
    verdict,
    smaller: less,
    longer,
    minutes: Math.round((weeklyNeed(g, ctx.today) * catchUp(g, verdict, ctx.today, 5)) / 5) * 5,
    restage: g.kind === "project" && g.by && lateStages(g, ctx.today).length ? spreadStages(g.stages!.map((s) => (s.doneAt ? s : { ...s, by: undefined })), ctx.today, g.by) : undefined,
    putOff: mine.reduce((n, t) => n + postponeCount(t), 0),
    why: [...reasons].sort((a, b) => b[1] - a[1])[0]?.[0],
    habits: habitsKept(g, ctx) ?? undefined,
  };
}

export const targetLabel = (g: Goal, target: number) => (g.kind === "habit" ? `${target} ${target === 1 ? "day" : "days"} a ${g.per ?? "week"}` : fmtAmount(target, g.unit));
