import { measuredGoals } from "./goalLinks";
import { hasStarted } from "./goalProgress";
import { isPaused } from "./goals";
import { nudgesFor, sessionsLeft, stayingBehind, verdictOf, type GoalContext, type Nudge, type Session, type Stuck } from "./goalWork";
import { computeGoalProgress, type GoalStep } from "./plannerInsights";
import { waterItem } from "./plannerHabits";
import { activeGoals, allLogItems, setGoalStage, waterGoal, type Goal } from "./plannerSettings";
import { weekOf } from "./reminders";
import { addTodo, deleteTodo, getTodayDate, loadAllDayLogs, loadAllTodos, loadDailyTasks, type Todo } from "./todos";

// Goals and the planner's stored days, put together: what goalWork's rules need, read from this browser.
export const goalContext = (today = getTodayDate(), days = loadAllTodos()): GoalContext => ({ today, days, daily: loadDailyTasks(), logs: loadAllDayLogs(), items: [...allLogItems(), waterItem(waterGoal())], measured: measuredGoals() });

const openGoals = () => activeGoals().filter((g) => !g.doneAt);

// ---------------- What Today offers ----------------

export type GoalAsks = {
  nudges: Nudge[]; // goals that need time on the day shown
  week: number; // steps the week's plan would offer, counted on today only
  stuck: { goal: Goal; stuck: Stuck }[]; // goals behind for 3 weeks, on today only
};
export const NO_GOAL_ASKS: GoalAsks = { nudges: [], week: 0, stuck: [] };

export function goalAsks(date: string, today: string): GoalAsks {
  const goals = openGoals();
  if (!goals.length || date < today) return NO_GOAL_ASKS;
  const ctx = goalContext(today);
  return {
    nudges: nudgesFor(goals, ctx, date),
    week: date === today ? weekSessions(ctx, today).length : 0,
    stuck: date === today ? stuckBehind(goals, ctx) : [],
  };
}

export const stuckBehind = (goals: Goal[], ctx: GoalContext): { goal: Goal; stuck: Stuck }[] =>
  goals.flatMap((goal) => {
    const stuck = stayingBehind(goal, ctx);
    return stuck ? [{ goal, stuck }] : [];
  });

// Everything the goals still need in the week holding `date`, the goals behind the most first.
export function weekSessions(ctx: GoalContext, date: string): Session[] {
  return openGoals()
    .map((g) => ({ g, gap: verdictOf(g, ctx)?.gap ?? 0 }))
    .sort((a, b) => b.gap - a.gap)
    .flatMap(({ g }) => sessionsLeft(g, ctx, date));
}

// Put a goal's step on a day, with a time when it has one. Returns the new task's id.
export function addGoalTask(date: string, goal: Goal, work: { id: string; text: string }, minutes: number, start?: number | null): string {
  const all = addTodo(work.text, date, undefined, start === undefined || start === null ? undefined : { start, duration: minutes }, false, undefined, undefined, { goalId: goal.id, goalStep: work.id });
  return all[all.length - 1].id;
}
export const removeGoalTasks = (added: { id: string; date: string }[]) => added.forEach((a) => deleteTodo(a.id, a.date));

// ---------------- Stages that tick themselves ----------------

// A stage is done once a task made from it is, wherever it was ticked (a notification too), and open again when that
// task is unticked. One unticked by hand stays open. Returns the stages just ticked.
export function settleStages(days: Record<string, Todo[]> = loadAllTodos()): { goal: Goal; stageId: string; text: string }[] {
  const ticked: { goal: Goal; stageId: string; text: string }[] = [];
  for (const goal of openGoals()) {
    if (!goal.stages?.length) continue;
    const mine = Object.values(days).flat().filter((t) => t.goalId === goal.id && t.goalStep);
    for (const s of goal.stages) {
      if (s.doneAt) {
        const by = s.doneBy && mine.find((t) => t.id === s.doneBy);
        if (by && !by.completed) setGoalStage(goal.id, s.id, false);
        continue;
      }
      const done = mine.find((t) => t.goalStep === s.id && t.completed && (t.doneAt ?? 0) > (s.reopenedAt ?? 0));
      if (!done) continue;
      setGoalStage(goal.id, s.id, true, done.id);
      ticked.push({ goal, stageId: s.id, text: s.text });
    }
  }
  return ticked;
}

// ---------------- Steps a day's plan offers ----------------

// What a goal could put on a day: its next planned step, or for a habit still short this week or month, a go at it.
export type GoalOffer = { goal: Goal; text: string; step?: GoalStep };
const MAX_OFFERS = 3;

// Offers from goals that have nothing on `date` yet, the ones that are behind first. `skip`: goals already in the plan.
export function goalSteps(date: string, days: Record<string, Todo[]>, skip: Set<string> = new Set()): GoalOffer[] {
  const goals = openGoals().filter((g) => !skip.has(g.id) && hasStarted(g, date) && !isPaused(g, date) && !(days[date] ?? []).some((t) => t.goalId === g.id));
  if (!goals.length) return [];
  const ctx = goalContext(date, days);
  return goals
    .flatMap((goal): (GoalOffer & { late: boolean })[] => {
      const p = computeGoalProgress(goal.id, days, ctx.daily, date, date);
      const v = verdictOf(goal, ctx);
      const late = v?.status === "behind";
      const step = p.open[0];
      if (step) return [{ goal, text: step.todo.text, step, late }];
      // A habit the day log counts has its own tile to tick.
      if (goal.kind === "habit" && !goal.source && !p.repeats.length && (v?.fraction ?? 1) < 1) return [{ goal, text: goal.name, late }];
      return [];
    })
    .sort((a, b) => Number(b.late) - Number(a.late))
    .slice(0, MAX_OFFERS)
    .map(({ late: _l, ...o }) => o);
}

// ---------------- What was put away, on this device ----------------

const DAY_KEY = "reel-radar-planner-goals-day";
const WEEK_KEY = "reel-radar-planner-goals-week";
const read = (key: string) => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: it just comes back.
  }
};
// "away": Not today was picked. "added": one was added, so the rest stay one small line.
export const goalRowState = (date: string): "away" | "added" | null => {
  const saved = read(DAY_KEY);
  return saved?.date === date && (saved.state === "away" || saved.state === "added") ? saved.state : null;
};
export const setGoalRowState = (date: string, state: "away" | "added" | null) => write(DAY_KEY, { date, state });
export const weekAnswered = (today: string): boolean => read(WEEK_KEY)?.week === weekOf(today)[0];
export const answerWeek = (today: string) => write(WEEK_KEY, { week: weekOf(today)[0] });
