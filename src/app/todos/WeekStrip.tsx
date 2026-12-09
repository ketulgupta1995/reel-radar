"use client";

import { loadTodos, shiftDate, weekday, type Todo } from "@/lib/todos";
import { tagColor } from "@/lib/plannerSettings";
import { DAY_LETTERS, formatDate } from "./planner";

// The days around the one shown, three either side, each with a thin bar for how loaded it is, in tag colours.
// It sits in the always-dark header. Only rendered after mount (it reads this browser's copy).
export function WeekStrip({ date, today, todos, onPick }: { date: string; today: string; todos: Todo[]; onPick: (date: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = shiftDate(date, i - 3);
    const list = d === date ? todos : loadTodos(d);
    const tags = new Map<string, number>();
    for (const t of list) tags.set(t.tag ?? "", (tags.get(t.tag ?? "") ?? 0) + 1);
    return { date: d, total: list.length, done: list.filter((t) => t.completed).length, tags: [...tags] };
  });
  return (
    <div role="group" aria-label="Days around this one" className="grid grid-cols-7 gap-1">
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
            className={`flex flex-col items-center rounded-[10px] py-1.5 ${selected ? "bg-white text-ink" : "bg-white/10 text-white/80 hover:bg-white/15"}`}
          >
            <span className={`font-bfm text-[10px] font-bold ${selected ? "text-ink/60" : "text-white/50"}`}>{DAY_LETTERS[weekday(d.date)]}</span>
            <span className="text-[15px] font-black tabular-nums">
              {Number(d.date.slice(8))}
              {d.date === today && !selected && <span className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-gold align-top" />}
            </span>
            <span aria-hidden data-testid="load-bar" className={`mt-0.5 flex h-1 w-6 overflow-hidden rounded-full ${selected ? "bg-ink/15" : "bg-white/10"}`}>
              {/* Full at eight tasks; each tag takes its share. */}
              <span className="flex h-full" style={{ width: `${Math.min(100, Math.max(25, d.total * 12.5))}%` }}>
                {d.tags.map(([tag, n]) => (
                  <span key={tag} className="h-full" style={{ width: `${(n / d.total) * 100}%`, background: tagColor(tag) }} />
                ))}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
