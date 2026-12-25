"use client";

import { loadTodos, shiftDate, weekday, type Todo } from "@/lib/todos/todos";
import { tagColor } from "@/lib/todos/plannerSettings";
import { DAY_LETTERS, formatDate } from "./planner";

// The tasks of a day counted by tag, as the load bars draw them.
export const tagCounts = (list: Todo[]): [string, number][] => {
  const tags = new Map<string, number>();
  for (const t of list) tags.set(t.tag ?? "", (tags.get(t.tag ?? "") ?? 0) + 1);
  return [...tags];
};

// A thin bar for how loaded a day is: each tag takes its share in its colour, and the bar grows with the number of tasks
// (full at eight, never under a quarter).
export function LoadBar({ tags, total, track, className = "mt-0.5 h-1 w-6" }: { tags: [string, number][]; total: number; track: string; className?: string }) {
  return (
    <span aria-hidden data-testid="load-bar" className={`flex overflow-hidden rounded-full ${className} ${track}`}>
      <span className="flex h-full" style={{ width: `${Math.min(100, Math.max(25, total * 12.5))}%` }}>
        {tags.map(([tag, n]) => (
          <span key={tag} className="h-full" style={{ width: `${(n / total) * 100}%`, background: tagColor(tag) }} />
        ))}
      </span>
    </span>
  );
}

// The days around the one shown, three either side, each with a thin bar for how loaded it is, in tag colours.
// It sits in the always-dark header. Only rendered after mount (it reads this browser's copy).
export function WeekStrip({ date, today, todos, onPick }: { date: string; today: string; todos: Todo[]; onPick: (date: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = shiftDate(date, i - 3);
    const list = d === date ? todos : loadTodos(d);
    return { date: d, total: list.length, done: list.filter((t) => t.completed).length, tags: tagCounts(list) };
  });
  return (
    <div role="group" aria-label="Days around this one" className="grid grid-cols-7 gap-0.5">
      {days.map((d) => {
        const selected = d.date === date;
        const label = `${formatDate(d.date)}: ${d.total ? `${d.done} of ${d.total} done` : "nothing planned"}`;
        return (
          <button
            key={d.date}
            onClick={() => onPick(d.date)}
            aria-label={label}
            aria-current={selected ? "date" : undefined}
            title={label}
            className={`relative flex min-h-11 items-center justify-center gap-1 rounded-xl ${selected ? "bg-white text-ink" : "text-white hover:bg-white/10"}`}
          >
            <span className={`font-bfm text-[11px] font-bold ${selected ? "text-ink/60" : "text-white/50"}`}>{DAY_LETTERS[weekday(d.date)]}</span>
            <span className="relative text-[15px] font-black tabular-nums">
              {Number(d.date.slice(8))}
              {d.date === today && !selected && <span className="absolute -right-1.5 top-0 h-1.5 w-1.5 rounded-full bg-gold" />}
            </span>
            {d.total > 0 && <LoadBar tags={d.tags} total={d.total} track={selected ? "bg-ink/15" : "bg-white/10"} className="absolute bottom-1 h-[3px] w-6" />}
          </button>
        );
      })}
    </div>
  );
}
