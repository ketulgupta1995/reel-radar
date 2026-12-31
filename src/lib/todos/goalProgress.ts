import { BOOKS_SOURCE, fmtAmount, isPaused, keepsEntries, PIANO_SOURCE, SAVINGS_SOURCE, SPENDING_SOURCE, TASKS_SOURCE, WEIGHT_SOURCE, type GoalPlan, type GoalStage } from "./goals";
import { dayStatus, valueOf } from "./plannerHabits";
import type { Goal, LogItemDef } from "./plannerSettings";
import { weekStart } from "./plannerStats";
import { shiftDate, toDateString, type DayLog } from "./todos";

// How a goal with a plan is going (pure). A plain goal (no `kind`) has no verdict; computeGoalProgress
// (plannerInsights) counts its tasks as before.

// soon: hasn't started. on, behind: against an even pace to the date. over: past this period's limit. paused: until a day.
export type GoalStatus = "soon" | "on" | "behind" | "over" | "reached" | "paused";
export type GoalVerdict = {
  fraction: number | null; // the bar, 0 to 1
  label: string; // "4 of 12 books"
  detail?: string; // what it takes from here, or how past weeks went
  status: GoalStatus | null; // null: nothing to judge by yet
  forecast?: string; // where the speed so far leads, or why that can't be said yet
  short?: string; // how far behind: "1 book behind", "1 of 5 so far"
  gap?: number; // how far behind an even pace, 0 to 1 of the whole goal
  reaches?: number; // the amount this speed gets to by the date
  reachedOn?: string; // the day this speed gets to the target
};

// What another app says about a goal linked to it (lib/todos/goalLinks.ts). `points`: the running total on some days, for
// savings. `amounts`: spending by day. `missing`: linked accounts that are gone. null = the app couldn't be read here.
export type Measured = { points?: { date: string; total: number }[]; amounts?: [string, number][]; missing?: string[] };
export type MeasuredGoals = Record<string, Measured | null | undefined>;

const SLACK = 0.85; // this much of the even pace still counts as on track
const GRACE = 7; // days before a pace is judged
const LOOK_BACK = 4; // finished weeks or months a habit is judged on

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const dayLabel = (date: string, today: string) => new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
// "1 book", "2 books", "₹500": units are typed in the plural.
export const fmtCount = (n: number, unit?: string) => fmtAmount(n, n === 1 && unit && /[^s]s$/.test(unit) ? unit.slice(0, -1) : unit);

export const goalStart = (g: Goal): string => g.startOn ?? toDateString(new Date(g.createdAt));
export const hasStarted = (g: Goal, today: string): boolean => goalStart(g) <= today;

// Should the planner ask for this goal's next step? Not before it starts or while it's paused, nor when a habit, a limit
// or the day log carries it, nor when it has steps of its own to offer or habits that help.
const ASKS = [BOOKS_SOURCE, PIANO_SOURCE, TASKS_SOURCE, SAVINGS_SOURCE];
export const wantsStep = (g: Goal, today: string): boolean =>
  hasStarted(g, today) && !isPaused(g, today) && g.kind !== "habit" && g.kind !== "limit" && (!g.source || ASKS.includes(g.source)) && !g.work?.length && !g.habits?.length;

export const lateStages = (g: GoalPlan, today: string): GoalStage[] => (g.stages ?? []).filter((s) => !s.doneAt && s.by && s.by < today);

const periodStart = (date: string, per: GoalPlan["per"]) => (per === "month" ? `${date.slice(0, 7)}-01` : weekStart(date));
function nextPeriod(start: string, per: GoalPlan["per"]): string {
  return per === "month" ? `${shiftDate(start, 31).slice(0, 7)}-01` : shiftDate(start, 7);
}

export type GoalInput = { logs: Record<string, DayLog>; items: LogItemDef[]; finished?: string[]; today: string; measured?: Measured | null }; // finished: days a linked task was done

// The goal's amounts by day, from its start to today (or its end): the day log's, or the ones typed in.
function amounts(g: Goal, { logs, items, finished, today, measured }: GoalInput): [string, number][] {
  const from = goalStart(g);
  const to = g.by && g.by < today ? g.by : today;
  const inside = (d: string) => d >= from && d <= to;
  if (!g.source || keepsEntries(g)) return (g.entries ?? []).filter((e) => inside(e.date) && !g.skip?.includes(e.id)).map((e) => [e.date, e.n]);
  if (g.source === TASKS_SOURCE) return (finished ?? []).filter(inside).map((d) => [d, 1]);
  if (g.source === SPENDING_SOURCE) return (measured?.amounts ?? []).filter(([d]) => inside(d));
  const item = items.find((i) => i.id === g.source);
  return Object.keys(logs)
    .filter(inside)
    .sort()
    .flatMap((d): [string, number][] => {
      const v = g.source === WEIGHT_SOURCE ? logs[d].weight : item && valueOf(logs[d], item);
      if (!v || (g.kind === "habit" && item && dayStatus(logs[d], item, d) !== "done")) return [];
      return [[d, v]];
    });
}

export function judgeGoal(g: Goal, input: GoalInput): GoalVerdict | null {
  if (!g.kind) return null;
  const { today } = input;
  const start = goalStart(g);
  const target = g.target ?? 0;
  const late = lateStages(g, today).length;
  const over = Boolean(g.by && g.by < today);
  const settle = (v: GoalVerdict): GoalVerdict =>
    start > today
      ? { ...v, status: "soon", forecast: undefined }
      : isPaused(g, today) && v.status !== "reached"
        ? { ...v, status: "paused", forecast: undefined }
        : v.status !== "reached" && v.status !== "over" && (late || over) ? { ...v, status: "behind" } : v;

  if (g.kind === "project") {
    const stages = g.stages ?? [];
    const done = stages.filter((s) => s.doneAt).length;
    if (!stages.length) return settle({ fraction: null, label: "No stages yet", status: null });
    const lateText = late ? `${plural(late, "stage")} late` : undefined;
    const speed = done ? days(start, today) / done : 0; // days a stage takes
    const eta = done && done < stages.length && days(start, today) >= GRACE ? shiftDate(today, Math.ceil(speed * (stages.length - done))) : undefined;
    return settle({ fraction: done / stages.length, label: `${done} of ${plural(stages.length, "stage")}`, detail: lateText, short: lateText, gap: late / stages.length, status: done === stages.length ? "reached" : "on", ...(eta ? { forecast: `At this speed: finished around ${dayLabel(eta, today)}`, reachedOn: eta } : {}) });
  }

  const linked = g.source === SAVINGS_SOURCE || g.source === SPENDING_SOURCE;
  if (linked && !input.measured) return settle({ fraction: null, label: `Aim ${g.unit === "₹" ? fmtAmount(target, "₹") : fmtAmount(target, g.unit)}`, detail: "Money can't be read on this device right now, so the amount isn't shown", status: null });
  // A month of savings nobody has filled in yet isn't held against the goal: it's judged on the last one that is.
  const point = input.measured?.points?.filter((p) => p.date <= today).at(-1);
  const seen = g.source === SAVINGS_SOURCE ? (point && point.date > start ? point.date : start) : today;
  const got = amounts(g, input);

  if (g.kind === "number" || g.kind === "level") {
    let fraction: number;
    let label: string;
    let left: number;
    let speed = 0; // a day
    let at = 0;
    let paced: number; // how much of what the goal set out to do is done, which is what an even pace is held against
    const gone = days(start, seen) + 1;
    if (g.kind === "number") {
      const total = g.source === SAVINGS_SOURCE ? (point?.total ?? 0) : got.reduce((n, [, v]) => n + v, 0);
      at = total;
      // A whole balance was there before the goal: only what came since is speed.
      const before = g.count === "balance" ? (input.measured?.points?.[0]?.total ?? 0) : 0;
      speed = (total - before) / gone;
      paced = target > before ? clamp((total - before) / (target - before)) : 1;
      fraction = clamp(total / target);
      left = target - total;
      label = `${fmtAmount(total)} of ${fmtAmount(target, g.unit)}`;
      if (g.unit === "₹") label = `${fmtAmount(total, "₹")} of ${fmtAmount(target, "₹")}`;
    } else {
      const from = g.from ?? got[0]?.[1];
      const now = got.length ? got.reduce((a, b) => (b[0] >= a[0] ? b : a))[1] : from;
      if (now === undefined || from === undefined) return settle({ fraction: 0, label: `No reading yet · aim ${fmtAmount(target, g.unit)}`, status: null });
      at = now;
      const read = got.length ? got.reduce((a, b) => (b[0] < a[0] ? b : a)) : null;
      const last = got.length ? got.reduce((a, b) => (b[0] >= a[0] ? b : a)) : null;
      speed = read && last && last[0] > read[0] ? (last[1] - read[1]) / days(read[0], last[0]) : 0;
      fraction = from === target ? 1 : clamp((now - from) / (target - from));
      paced = fraction;
      left = Math.abs(target - now);
      label = `Now ${fmtAmount(now, g.unit)} · aim ${fmtAmount(target, g.unit)}`;
    }
    if (fraction >= 1) return settle({ fraction: 1, label, status: "reached" });
    if (!g.by || start > g.by) return settle({ fraction, label, status: null });
    const whole = days(start, g.by) + 1;
    const weeksLeft = Math.max(1, (days(start > today ? start : today, g.by) + 1) / 7);
    // Small targets are easier to picture by the month: "1 book a month", not "0.2 a week".
    const weekly = left / weeksLeft;
    const pretty = (n: number) => fmtCount(g.unit === "₹" ? Math.ceil(n) : Math.ceil(n * 10) / 10, g.unit);
    const pace = weekly >= 1 || weeksLeft < 5 ? `${pretty(weekly)} a week` : `${pretty(left / (weeksLeft / 4.345))} a month`;
    const status = gone <= GRACE || paced >= SLACK * (gone / whole) ? "on" : "behind";
    const gap = Math.max(0, gone / whole - paced);
    const missing = g.kind === "number" ? target * gap : Math.abs(target - (g.from ?? got[0]?.[1] ?? target)) * gap;
    const short = `${fmtCount(g.unit === "₹" ? Math.round(missing) : missing >= 1 ? Math.round(missing) : g.kind === "level" ? Math.max(0.1, Math.round(missing * 10) / 10) : 1, g.unit)} behind`;
    return settle({ fraction, label, detail: over ? undefined : `${pace} gets you there`, status, gap, ...(status === "behind" ? { short } : {}), ...(over ? {} : outlook()) });

    // Where the speed so far leads by the date.
    function outlook(): Pick<GoalVerdict, "forecast" | "reaches" | "reachedOn"> {
      if (start > today) return {};
      if (g.kind === "level" && new Set(got.map(([d]) => d)).size < 2) return { forecast: `No forecast until there are 2 ${g.source === WEIGHT_SOURCE ? "weights" : "readings"}` };
      if (days(start, today) + 1 <= GRACE) return { forecast: `Too early to say. First forecast on ${dayLabel(shiftDate(start, GRACE), today)}` };
      if (g.source === SAVINGS_SOURCE && seen === start) return { forecast: "First forecast once this month is filled in, in Money" };
      const towards = g.kind === "number" || target >= at ? speed : -speed;
      const reaches = at + speed * days(seen, g.by!);
      if (towards > 0) {
        const daysTo = Math.ceil(left / towards);
        const reachedOn = daysTo < 3650 ? shiftDate(seen, daysTo) : undefined;
        if (reachedOn && reachedOn <= g.by!) return { forecast: `At this speed: reached around ${dayLabel(reachedOn, today)}`, reaches, reachedOn };
        const shown = g.unit === "₹" ? Math.round(reaches / 100) * 100 : g.kind === "level" ? Math.round(reaches * 10) / 10 : Math.floor(reaches);
        return { forecast: `At this speed: ${fmtCount(Math.min(shown, g.kind === "number" ? target : Infinity), g.unit)} by ${dayLabel(g.by!, today)}`, reaches, ...(reachedOn ? { reachedOn } : {}) };
      }
      return { forecast: g.kind === "level" && speed ? "Moving away from the target at the moment" : `Nothing has moved yet, so ${dayLabel(g.by!, today)} is slipping`, reaches: at };
    }
  }

  // Habit and limit: each week or month is judged alone, and only whole ones since the start are held against you.
  const per = g.per ?? "week";
  const byPeriod = new Map<string, number>();
  const count = (date: string, n: number) => byPeriod.set(periodStart(date, per), (byPeriod.get(periodStart(date, per)) ?? 0) + n);
  if (g.kind === "habit") {
    const linked = (input.finished ?? []).filter((d) => d >= start && d <= today && !(g.by && d > g.by));
    for (const d of new Set([...got.map(([d]) => d), ...linked])) count(d, 1);
  } else for (const [d, n] of got) count(d, n);
  const current = periodStart(today, per);
  const past: number[] = [];
  let p = periodStart(start, per);
  if (p < start) p = nextPeriod(p, per);
  for (; p < current && !(g.by && shiftDate(nextPeriod(p, per), -1) > g.by); p = nextPeriod(p, per)) past.push(byPeriod.get(p) ?? 0);
  const now = byPeriod.get(current) ?? 0;
  const kept = past.filter((n) => (g.kind === "habit" ? n >= target : n <= target)).length;
  const history = past.length ? `${kept} of ${plural(past.length, per)} kept` : undefined;
  if (g.kind === "limit") {
    const label = g.unit === "₹" ? `${fmtAmount(now, "₹")} of ${fmtAmount(target, "₹")} this ${per}` : `${fmtAmount(now)} of ${fmtAmount(target, g.unit)} this ${per}`;
    const length = days(current, nextPeriod(current, per));
    const elapsed = days(current, today) + 1;
    const where = per === "month" ? new Date(`${current}T00:00:00`).toLocaleDateString("en-US", { month: "long" }) : "the week";
    const heading = (now / elapsed) * length;
    const forecast =
      now > target
        ? `${fmtAmount(now - target, g.unit)} over, with ${plural(length - elapsed, "day")} left in ${where}`
        : now > 0 && elapsed >= length / 4
          ? `At this speed: ${fmtAmount(g.unit === "₹" ? Math.round(heading / 10) * 10 : Math.round(heading * 10) / 10, g.unit)} this ${per}`
          : undefined;
    return settle({ fraction: clamp(now / target), label, detail: got.length ? history : undefined, forecast, status: now > target ? "over" : got.length || linked ? "on" : null });
  }
  const recent = past.slice(-LOOK_BACK);
  const share = recent.length ? recent.reduce((n, x) => n + Math.min(x, target), 0) / (recent.length * target) : 1;
  const usual = recent.length ? recent.reduce((n, x) => n + x, 0) / recent.length : 0;
  const forecast = !recent.length ? undefined : usual >= target ? `At this speed: you keep it` : `At this speed: about ${fmtAmount(Math.round(usual * 10) / 10)} of ${plural(target, "day")} a ${per}`;
  return settle({ fraction: clamp(now / target), label: `${now} of ${plural(target, "day")} this ${per}`, detail: history, forecast, short: `${now} of ${target} so far`, gap: 1 - share, reaches: usual, status: share >= SLACK ? "on" : "behind" });
}

// How many whole weeks in a row a goal has been behind, up to `most`: judged as it stood a week ago, two weeks ago...
export function weeksBehind(g: Goal, input: GoalInput, most = 8): number {
  if (judgeGoal(g, input)?.status !== "behind") return 0;
  const { today } = input;
  if (g.kind === "project") {
    const since = lateStages(g, today).map((s) => s.by!).sort()[0] ?? g.by ?? today;
    return Math.min(most, Math.max(0, Math.floor(days(since, today) / 7)));
  }
  let n = 0;
  while (n < most && judgeGoal(g, { ...input, today: shiftDate(today, -7 * (n + 1)) })?.status === "behind") n++;
  return n;
}

// The stages to look at now: anything late, and those due by the end of the first quarter that has any.
export function stagesAhead(goals: Goal[], today: string, quarterEnd: (d: string) => string): { by: string; stages: { goal: Goal; stage: GoalStage }[] } | null {
  const open = goals.flatMap((goal) => (goal.stages ?? []).filter((s) => !s.doneAt && s.by).map((stage) => ({ goal, stage })));
  if (!open.length) return null;
  open.sort((a, b) => a.stage.by!.localeCompare(b.stage.by!));
  const next = open.find((s) => s.stage.by! >= today) ?? null;
  const by = quarterEnd(next?.stage.by ?? today);
  return { by, stages: open.filter((s) => s.stage.by! <= by) };
}
