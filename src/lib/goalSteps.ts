import { hasStarted, judgeGoal } from "./goalProgress";
import { computeGoalProgress, type GoalStep } from "./plannerInsights";
import { activeGoals, allLogItems, type Goal } from "./plannerSettings";
import { loadAllDayLogs, loadDailyTasks, type Todo } from "./todos";

// What a goal could put on a day: its next planned step, or for a habit still short this week or month, a go at it.
export type GoalOffer = { goal: Goal; text: string; step?: GoalStep };
const MAX_OFFERS = 3;

// Offers from goals that have nothing on `date` yet, the ones that are behind first.
export function goalSteps(date: string, days: Record<string, Todo[]>): GoalOffer[] {
  const goals = activeGoals().filter((g) => !g.doneAt && hasStarted(g, date) && !(days[date] ?? []).some((t) => t.goalId === g.id));
  if (!goals.length) return [];
  const daily = loadDailyTasks();
  const logs = loadAllDayLogs();
  const items = allLogItems();
  return goals
    .flatMap((goal): (GoalOffer & { late: boolean })[] => {
      const p = computeGoalProgress(goal.id, days, daily, date, date);
      const v = judgeGoal(goal, { logs, items, finished: p.finished, today: date });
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
