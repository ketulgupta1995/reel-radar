import { bestStreak, habitRate, type Streak } from "./plannerHabits";
import type { Goal, LogItemDef } from "./plannerSettings";
import { countWhys, postponeCount } from "./postpone";
import { shiftDate, toDateString, type DailyTask, type DayLog, type TagId, type Todo } from "./todos";

// A year in the planner (pure): what got done, which habits held, why things slid, and what that says about the next year.

export type YearHabit = { item: LogItemDef; rate: number; best: Streak };
export type YearReview = {
  from: string; // the first day of the year with anything in it
  to: string;
  done: number;
  total: number;
  activeDays: number; // days with at least one task done
  focusedMinutes: number;
  months: { month: string; done: number }[]; // YYYY-MM, from the first one with data
  bestDay: { date: string; done: number } | null;
  tags: { tag: TagId; done: number }[]; // the top three
  habits: YearHabit[]; // the best kept first
  whys: ReturnType<typeof countWhys>;
  moved: number; // times a task was put off
  mostMoved: { text: string; times: number; done: boolean } | null;
  goals: Goal[]; // reached this year
  ideas: string[]; // for the next year, at most three
};
export type YearData = { days: Record<string, Todo[]>; daily: DailyTask[]; logs: Record<string, DayLog>; items: LogItemDef[]; goals: Goal[] };

// The years with something in them up to today, newest first.
export function yearsWithData({ days, logs }: Pick<YearData, "days" | "logs">, today: string): string[] {
  const dates = [...Object.keys(days).filter((d) => days[d].length), ...Object.keys(logs)].filter((d) => d <= today);
  return [...new Set(dates.map((d) => d.slice(0, 4)))].sort().reverse();
}

const MOVED_OFTEN = 3;
const KEPT = 70; // % of a habit's days
const SHAKY = 50;

export function reviewYear(year: string, data: YearData, today: string): YearReview | null {
  const inYear = (d: string) => d.startsWith(`${year}-`) && d <= today;
  const dates = Object.keys(data.days).filter((d) => inYear(d) && data.days[d].length);
  const from = [...dates, ...Object.keys(data.logs).filter(inYear)].sort()[0];
  if (!from) return null;
  const to = today < `${year}-12-31` ? today : `${year}-12-31`;

  // A repeat that was done and then cleared off its day is only remembered by the task itself.
  const cleared = data.daily.flatMap((d) => (d.doneDates ?? []).filter((x) => inYear(x) && !data.days[x]?.some((t) => t.dailyId === d.id && t.completed)).map((date) => ({ date, tag: d.tag })));
  const all = dates.flatMap((date) => data.days[date].map((t) => ({ date, t })));
  const finished = [...all.filter(({ t }) => t.completed).map(({ date, t }) => ({ date, tag: t.tag })), ...cleared];

  const perDay = new Map<string, number>();
  const perMonth = new Map<string, number>();
  const perTag = new Map<TagId, number>();
  const count = <K>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const f of finished) {
    count(perDay, f.date);
    count(perMonth, f.date.slice(0, 7));
    if (f.tag) count(perTag, f.tag);
  }
  const first = Number(from.slice(5, 7));
  const months = Array.from({ length: Number(to.slice(5, 7)) - first + 1 }, (_, i) => `${year}-${String(first + i).padStart(2, "0")}`).map((month) => ({ month, done: perMonth.get(month) ?? 0 }));
  const best = [...perDay].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];

  // From the first day in the day log: the days before it weren't missed, there was no log.
  const logged = Object.keys(data.logs).filter(inYear).sort()[0];
  const habits = !logged
    ? []
    : data.items
        .filter((i) => i.target)
        .flatMap((item): YearHabit[] => {
          const rate = habitRate(data.logs, item, logged, to);
          return rate === null ? [] : [{ item, rate, best: bestStreak(data.logs, item, logged, to) }];
        })
        .sort((a, b) => b.rate - a.rate || b.best.n - a.best.n);

  const moved = all.filter(({ t }) => postponeCount(t) > 0);
  const most = moved.sort((a, b) => postponeCount(b.t) - postponeCount(a.t))[0]?.t;
  const whys = countWhys(data.days, `${year}-01-01`, to);
  const reachedIn = (g: Goal) => g.doneAt !== undefined && inYear(toDateString(new Date(g.doneAt)));

  const weakest = habits[habits.length - 1];
  const ideas = [
    whys[0] && `Things slid most because of “${whys[0].label.toLowerCase()}”. ${whys[0].tip}`,
    weakest && weakest.rate < SHAKY && `${weakest.item.label} was kept ${weakest.rate}% of the time. Ask less of it, or tie it to something you already do.`,
    habits[0] && habits[0] !== weakest && habits[0].rate >= KEPT && `${habits[0].item.label} is solid at ${habits[0].rate}%. Build a goal on it.`,
    most && !most.completed && postponeCount(most) >= MOVED_OFTEN && `“${most.text}” moved ${postponeCount(most)} times and is still open. Drop it, or give it a first step.`,
  ].filter((x): x is string => !!x);

  return {
    from,
    to,
    done: finished.length,
    total: all.length + cleared.length,
    activeDays: perDay.size,
    focusedMinutes: all.reduce((n, { t }) => n + (t.spent ?? 0), 0),
    months,
    bestDay: best ? { date: best[0], done: best[1] } : null,
    tags: [...perTag].map(([tag, done]) => ({ tag, done })).sort((a, b) => b.done - a.done).slice(0, 3),
    habits,
    whys,
    moved: moved.reduce((n, { t }) => n + postponeCount(t), 0),
    mostMoved: most ? { text: most.text, times: postponeCount(most), done: most.completed } : null,
    goals: data.goals.filter(reachedIn),
    ideas: ideas.slice(0, 3),
  };
}

// The year a review at this time of year helps to plan: the next one from November, else none yet.
export const nextYear = (year: string, today: string): string | null => (today.slice(0, 4) === year && today >= `${year}-11-01` ? shiftDate(`${year}-12-31`, 1).slice(0, 4) : null);
