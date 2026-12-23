import { fmtAmount, WEIGHT_SOURCE, type GoalPlan, type GoalStage } from "./goals";
import { dayStatus, valueOf } from "./plannerHabits";
import type { Goal, LogItemDef } from "./plannerSettings";
import { weekStart } from "./plannerStats";
import { shiftDate, toDateString, type DayLog } from "./todos";

// How a goal with a plan is going (pure). A plain goal (no `kind`) has no verdict; computeGoalProgress
// (plannerInsights) counts its tasks as before.

// soon: hasn't started. on, behind: against an even pace to the date. over: past this period's limit.
export type GoalStatus = "soon" | "on" | "behind" | "over" | "reached";
export type GoalVerdict = {
  fraction: number | null; // the bar, 0 to 1
  label: string; // "4 of 12 books"
  detail?: string; // what it takes from here, or how past weeks went
  status: GoalStatus | null; // null: nothing to judge by yet
};

const SLACK = 0.85; // this much of the even pace still counts as on track
const GRACE = 7; // days before a pace is judged
const LOOK_BACK = 4; // finished weeks or months a habit is judged on

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export const goalStart = (g: Goal): string => g.startOn ?? toDateString(new Date(g.createdAt));
export const hasStarted = (g: Goal, today: string): boolean => goalStart(g) <= today;

// Should the planner ask for this goal's next step? Not before it starts, nor when a habit, a limit or the day
// log carries it.
export const wantsStep = (g: Goal, today: string): boolean => hasStarted(g, today) && g.kind !== "habit" && g.kind !== "limit" && !g.source;

export const lateStages = (g: GoalPlan, today: string): GoalStage[] => (g.stages ?? []).filter((s) => !s.doneAt && s.by && s.by < today);

const periodStart = (date: string, per: GoalPlan["per"]) => (per === "month" ? `${date.slice(0, 7)}-01` : weekStart(date));
function nextPeriod(start: string, per: GoalPlan["per"]): string {
  return per === "month" ? `${shiftDate(start, 31).slice(0, 7)}-01` : shiftDate(start, 7);
}

type Input = { logs: Record<string, DayLog>; items: LogItemDef[]; finished?: string[]; today: string }; // finished: days a linked task was done

// The goal's amounts by day, from its start to today (or its end): the day log's, or the ones typed in.
function amounts(g: Goal, { logs, items, today }: Input): [string, number][] {
  const from = goalStart(g);
  const to = g.by && g.by < today ? g.by : today;
  const inside = (d: string) => d >= from && d <= to;
  if (!g.source) return (g.entries ?? []).filter((e) => inside(e.date)).map((e) => [e.date, e.n]);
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

export function judgeGoal(g: Goal, input: Input): GoalVerdict | null {
  if (!g.kind) return null;
  const { today } = input;
  const start = goalStart(g);
  const target = g.target ?? 0;
  const late = lateStages(g, today).length;
  const over = Boolean(g.by && g.by < today);
  const settle = (v: GoalVerdict): GoalVerdict => (start > today ? { ...v, status: "soon" } : v.status !== "reached" && v.status !== "over" && (late || over) ? { ...v, status: "behind" } : v);

  if (g.kind === "project") {
    const stages = g.stages ?? [];
    const done = stages.filter((s) => s.doneAt).length;
    if (!stages.length) return settle({ fraction: null, label: "No stages yet", status: null });
    return settle({ fraction: done / stages.length, label: `${done} of ${plural(stages.length, "stage")}`, detail: late ? `${plural(late, "stage")} late` : undefined, status: done === stages.length ? "reached" : "on" });
  }

  const got = amounts(g, input);

  if (g.kind === "number" || g.kind === "level") {
    let fraction: number;
    let label: string;
    let left: number;
    if (g.kind === "number") {
      const total = got.reduce((n, [, v]) => n + v, 0);
      fraction = clamp(total / target);
      left = target - total;
      label = `${fmtAmount(total)} of ${fmtAmount(target, g.unit)}`;
      if (g.unit === "₹") label = `${fmtAmount(total, "₹")} of ${fmtAmount(target, "₹")}`;
    } else {
      const from = g.from ?? got[0]?.[1];
      const now = got.length ? got.reduce((a, b) => (b[0] >= a[0] ? b : a))[1] : from;
      if (now === undefined || from === undefined) return settle({ fraction: 0, label: `No reading yet · aim ${fmtAmount(target, g.unit)}`, status: null });
      fraction = from === target ? 1 : clamp((now - from) / (target - from));
      left = Math.abs(target - now);
      label = `Now ${fmtAmount(now, g.unit)} · aim ${fmtAmount(target, g.unit)}`;
    }
    if (fraction >= 1) return settle({ fraction: 1, label, status: "reached" });
    if (!g.by || start > g.by) return settle({ fraction, label, status: null });
    const whole = days(start, g.by) + 1;
    const gone = days(start, today) + 1;
    const weeksLeft = Math.max(1, (days(start > today ? start : today, g.by) + 1) / 7);
    // Small targets are easier to picture by the month: "1 book a month", not "0.2 a week".
    const weekly = left / weeksLeft;
    const pace = weekly >= 1 || weeksLeft < 5 ? `${fmtAmount(Math.ceil(weekly * 10) / 10, g.unit)} a week` : `${fmtAmount(Math.ceil((left / (weeksLeft / 4.345)) * 10) / 10, g.unit)} a month`;
    const status = gone <= GRACE || fraction >= SLACK * (gone / whole) ? "on" : "behind";
    return settle({ fraction, label, detail: over ? undefined : `${pace} gets you there`, status });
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
    return settle({ fraction: clamp(now / target), label, detail: got.length ? history : undefined, status: now > target ? "over" : got.length ? "on" : null });
  }
  const recent = past.slice(-LOOK_BACK);
  const share = recent.length ? recent.reduce((n, x) => n + Math.min(x, target), 0) / (recent.length * target) : 1;
  return settle({ fraction: clamp(now / target), label: `${now} of ${plural(target, "day")} this ${per}`, detail: history, status: share >= SLACK ? "on" : "behind" });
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
