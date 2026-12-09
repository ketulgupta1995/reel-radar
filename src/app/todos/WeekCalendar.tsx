"use client";

import { useEffect, useMemo, useState } from "react";
import { loadAllTodos, loadTodos, previewTodosWithDaily, shiftDate, syncPlanner, usePlannerSync, weekday, type Todo } from "@/lib/todos";
import { daysBetween, nextDate } from "@/lib/plannerEvents";
import { weekStart } from "@/lib/plannerStats";
import { useEvents } from "@/lib/plannerSettings";
import { DAY_LETTERS, DAY_NAMES, formatShortDate, shiftMonth } from "./planner";
import { LoadBar, tagCounts } from "./WeekStrip";

type Mode = "week" | "month";

// The days of the week or month being looked at, with their tasks. The shown day's list is the page's own, so it is
// always current. Another month than the ones Today already holds (the shown day's and the day before's) is pulled
// the way the Calendar tab does: one conditional read.
function useLoads(dates: string[], shown: string, todos: Todo[]) {
  const key = `${dates[0]}:${dates.length}`;
  const [lists, setLists] = useState<Record<string, Todo[]>>({});
  const [due, setDue] = useState<Record<string, string[]>>({});
  const reload = (full: boolean) => {
    setLists(Object.fromEntries(dates.map((d) => [d, full ? previewTodosWithDaily(d) : loadTodos(d)])));
    // Deadlines on these days, whichever day the task is planned on.
    const found: Record<string, string[]> = {};
    for (const list of Object.values(loadAllTodos())) for (const t of list) if (t.due && !t.completed && !t.dailyId) (found[t.due] ??= []).push(t.text);
    setDue(found);
  };
  useEffect(() => {
    let cancelled = false;
    reload(false);
    const have = new Set([shown, shiftDate(shown, -1)].map((d) => d.slice(0, 7)));
    if (dates.some((d) => !have.has(d.slice(0, 7)))) syncPlanner(dates).then(() => !cancelled && reload(true));
    else reload(true);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  usePlannerSync(dates, () => reload(true));
  // The shown day just changed on the page: draw the others from storage again.
  useEffect(() => reload(true), [todos]); // eslint-disable-line react-hooks/exhaustive-deps
  return { lists, due };
}

// The laptop's left-pane calendar: a week (Monday to Sunday, a row each with a tag-coloured load bar, the task count and
// any deadline, event or the weekly review) or a month grid with the same colouring. ‹ › page it; a day opens in the
// centre. It follows the day shown.
export function WeekCalendar({ date, today, todos, onPick }: { date: string; today: string; todos: Todo[]; onPick: (date: string) => void }) {
  const [mode, setMode] = useState<Mode>("week");
  const [anchor, setAnchor] = useState(date);
  useEffect(() => setAnchor(date), [date]);
  const events = useEvents();
  const first = mode === "week" ? weekStart(anchor) : `${anchor.slice(0, 7)}-01`;
  const dates = useMemo(() => {
    if (mode === "week") return Array.from({ length: 7 }, (_, i) => shiftDate(first, i));
    const [y, m] = anchor.split("-").map(Number);
    return Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => `${anchor.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`);
  }, [mode, first, anchor]);
  const { lists, due } = useLoads(dates, date, todos);
  const listOf = (d: string) => (d === date ? todos : (lists[d] ?? []));
  const eventsOn = (d: string) => events.filter((e) => daysBetween(d, nextDate(e, d)) === 0).map((e) => `${e.emoji ? `${e.emoji} ` : ""}${e.name}`);
  const step = (n: number) => setAnchor((a) => (mode === "week" ? shiftDate(a, 7 * n) : shiftMonth(a, n)));
  const last = dates[dates.length - 1];
  const title = mode === "week" ? `${formatShortDate(first)} – ${formatShortDate(last)}` : new Date(anchor + "T00:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
  // The hover text: the day's summary, its tasks (✓ done, ○ open, up to eight), then its deadlines, events and review.
  const hover = (summary: string, list: Todo[], notes: string[]) => {
    const tasks = list.slice(0, 8).map((t) => `${t.completed ? "✓" : "○"} ${t.text}`);
    if (list.length > 8) tasks.push(`+ ${list.length - 8} more`);
    return [summary, ...tasks, ...notes].join("\n");
  };
  const label = (d: string) => {
    const list = listOf(d);
    return `${formatShortDate(d)}: ${list.length ? `${list.filter((t) => t.completed).length} of ${list.length} done` : "nothing planned"}`;
  };

  return (
    <section aria-label="Week calendar" className="rounded-[14px] bg-bf-s1 p-2.5">
      <div className="flex items-center gap-1.5">
        <button onClick={() => step(-1)} aria-label={mode === "week" ? "Previous week" : "Previous month"} className="grid h-7 w-7 place-items-center rounded-lg bg-bf-s2 text-sm">
          ‹
        </button>
        <h3 className="min-w-0 flex-1 truncate text-center font-bfm text-[11px] font-bold uppercase tracking-[.06em]">{title}</h3>
        <button onClick={() => step(1)} aria-label={mode === "week" ? "Next week" : "Next month"} className="grid h-7 w-7 place-items-center rounded-lg bg-bf-s2 text-sm">
          ›
        </button>
      </div>
      <div role="group" aria-label="Week or month" className="mt-2 flex gap-1 rounded-[10px] bg-bf-s2 p-0.5 text-xs font-bold">
        {(["week", "month"] as const).map((m) => (
          <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m} className={`flex-1 rounded-lg py-1 capitalize ${mode === m ? "bg-bf-ink text-bf-bg" : "text-bf-muted"}`}>
            {m}
          </button>
        ))}
      </div>
      {mode === "week" ? (
        <ul aria-label="Days of the week" className="mt-2 grid grid-cols-7 gap-1">
          {dates.map((d) => {
            const list = listOf(d);
            const notes = [...(due[d] ?? []).map((t) => `${t} due`), ...eventsOn(d), ...(weekday(d) === 0 ? ["Weekly review"] : [])];
            return (
              <li key={d} className="min-w-0">
                <button
                  onClick={() => onPick(d)}
                  aria-label={notes.length ? `${label(d)}, ${notes.join(", ")}` : label(d)}
                  title={hover(label(d), list, notes)}
                  aria-current={d === date ? "date" : undefined}
                  className={`flex w-full flex-col items-center gap-1 rounded-[8px] py-1 ${d === date ? "bg-bf-s2 ring-2 ring-bf-ink" : "hover:bg-bf-s2"}`}
                >
                  <span className="font-bfm text-[9px] font-bold uppercase leading-none text-bf-muted">{DAY_NAMES[weekday(d)]}</span>
                  <span className="text-[13px] font-black leading-none text-bf-ink">
                    {Number(d.slice(8))}
                    {d === today && <span className="ml-0.5 inline-block h-1 w-1 rounded-full bg-gold align-top" />}
                  </span>
                  <LoadBar tags={tagCounts(list)} total={list.length} track="bg-bf-s2" className="h-1 w-full" />
                  <span className="font-bfm text-[10px] font-bold leading-none tabular-nums">{list.length || "·"}</span>
                  {notes.length > 0 && <span aria-hidden className="h-1 w-1 rounded-full bg-bf-muted" />}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-2">
          <div className="grid grid-cols-7 gap-1 text-center font-bfm text-[10px] font-bold text-bf-muted">
            {[1, 2, 3, 4, 5, 6, 0].map((w) => (
              <span key={w}>{DAY_LETTERS[w]}</span>
            ))}
          </div>
          <div role="grid" aria-label="Month" className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: (weekday(dates[0]) + 6) % 7 }, (_, i) => (
              <span key={`blank-${i}`} />
            ))}
            {dates.map((d) => {
              const list = listOf(d);
              return (
                <button
                  key={d}
                  onClick={() => onPick(d)}
                  aria-label={label(d)}
                  aria-current={d === date ? "date" : undefined}
                  className={`flex flex-col items-center rounded-lg py-1 ${d === date ? "bg-bf-s2 ring-2 ring-bf-ink" : "hover:bg-bf-s2"}`}
                >
                  <span className="text-xs font-black tabular-nums">
                    {Number(d.slice(8))}
                    {d === today && <span className="ml-0.5 inline-block h-1 w-1 rounded-full bg-gold align-top" />}
                  </span>
                  <LoadBar tags={tagCounts(list)} total={list.length} track="bg-bf-s2" className="mt-0.5 h-1 w-5" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
