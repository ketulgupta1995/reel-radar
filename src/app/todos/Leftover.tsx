"use client";

import { useState } from "react";
import { binTodo, carryOverFromYesterday, carryOverdueTo, moveTodoToDate, postponeCount, SLIPPING_AFTER, type OverdueTodo } from "@/lib/todos/todos";
import { hideLeftover, leftFromEarlier, leftoverHidden } from "@/lib/todos/plannerToday";
import { Icon } from "./Icon";
import { formatShortDate } from "./planner";
import type { Day } from "./useDay";

const SMALL = "min-h-9 rounded-lg bg-bf-bg px-3 text-xs font-bold lg:bg-bf-s2";
const UNDER = "min-h-11 shrink-0 text-sm font-extrabold underline underline-offset-4";

// "Left from earlier": the unfinished tasks from before, in one place. On today it holds the overdue ones, on any other day
// the day before's. In the phone's Any time tray it is one line with Add all, which opens the list; on a laptop the list
// is a section of its own. Each task can be added to the day shown (Today on today) and, behind ⋯, moved to a day you pick
// or dropped. "Hide until tomorrow" puts it away for the rest of today on this device.
export function Leftover({ day, laptop }: { day: Day; laptop: boolean }) {
  const [toggled, setOpen] = useState(false);
  const open = laptop || toggled;
  // The task whose ⋯ is open.
  const [more, setMore] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const { attention, date, today, refresh, flash, removed } = day;
  if (!date || !today) return null;
  const isToday = date === today;
  const { items, title } = leftFromEarlier(date, today, attention.overdue, attention.yesterday);
  if (!items.length) return null;
  if (isToday && leftoverHidden(today, items.map((i) => i.todo.id))) return null;

  const addAll = () => {
    if (isToday) carryOverdueTo(date, items);
    else carryOverFromYesterday(date);
    refresh();
    flash(`Added ${items.length} ${items.length === 1 ? "task" : "tasks"} to ${isToday ? "today" : "this day"}`);
  };
  const add = ({ todo, date: from }: OverdueTodo) => {
    if (isToday) carryOverdueTo(date, [{ date: from, todo }]);
    else carryOverFromYesterday(date, [todo.id]);
    refresh();
    flash(isToday ? "Moved to today" : "Added to this day");
  };
  const pick = ({ todo, date: from }: OverdueTodo, to: string) => {
    setPicking(null);
    if (!to || to === from) return;
    moveTodoToDate(todo.id, from, to);
    refresh();
    flash(`Moved “${todo.text}” to ${formatShortDate(to)}`);
  };
  const drop = ({ todo, date: from }: OverdueTodo) => {
    binTodo(todo.id, from);
    refresh();
    removed(todo, from, `Dropped “${todo.text}”`);
  };

  return (
    <section aria-label="Left from earlier" className="lg:flex lg:flex-col lg:gap-2">
      <div className="flex items-center gap-2">
        {laptop ? (
          <h2 title={title} className="flex-1 text-[15px] font-black uppercase tracking-tight [font-stretch:115%]">
            {title.replace(/^\d+ l/, "L")}
          </h2>
        ) : (
          <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${title}, ${open ? "close" : "open"} the list`} className="flex min-h-11 min-w-0 flex-1 items-center text-left text-sm font-bold">
            {title}
          </button>
        )}
        <button onClick={addAll} className={UNDER}>
          Add all
        </button>
        {!laptop && (
          <button onClick={() => setOpen(!open)} tabIndex={-1} aria-hidden className="grid h-11 w-7 place-items-center text-base text-bf-muted">
            <Icon name={open ? "chevronUp" : "chevronDown"} />
          </button>
        )}
      </div>
      {open && (
        <>
          <ul className="rounded-xl bg-bf-s2 px-3 lg:max-h-[21rem] lg:overflow-y-auto lg:bg-bf-s1">
            {items.map((o) => {
              const moved = postponeCount(o.todo);
              return (
                <li key={o.todo.id} className="flex flex-wrap items-center gap-1.5 border-t border-bf-line py-1 first:border-t-0 lg:border-bf-s2">
                  <div className="min-w-0 flex-1 break-words py-1 text-sm font-bold">
                    {o.todo.text}
                    <small className="block font-bfm text-[11px] font-normal text-bf-muted">
                      {formatShortDate(o.date)}
                      {moved > 0 && ` · moved ${moved}×`}
                    </small>
                    {moved >= SLIPPING_AFTER && <small className="block text-xs font-semibold">Drop it or break it down?</small>}
                  </div>
                  <button onClick={() => add(o)} aria-label={`${isToday ? "Today" : "Add"}: ${o.todo.text}`} className="min-h-11 rounded-lg bg-bf-bg px-3 text-[13px] font-extrabold lg:min-h-9 lg:bg-bf-s2">
                    {isToday ? "Today" : "Add"}
                  </button>
                  <button onClick={() => setMore((m) => (m === o.todo.id ? null : o.todo.id))} aria-expanded={more === o.todo.id} aria-label={`More for ${o.todo.text}`} className="grid h-11 w-10 place-items-center text-lg">
                    <Icon name="more" />
                  </button>
                  {more === o.todo.id && (
                    <div className="flex basis-full items-center gap-1.5 pb-2">
                      <button onClick={() => setPicking((p) => (p === o.todo.id ? null : o.todo.id))} aria-label={`Pick day for ${o.todo.text}`} className={SMALL}>
                        Pick day
                      </button>
                      <button onClick={() => drop(o)} aria-label={`Drop ${o.todo.text}`} className={SMALL}>
                        Drop
                      </button>
                      {picking === o.todo.id && (
                        <input type="date" autoFocus aria-label={`Pick a day for “${o.todo.text}”`} min="2000-01-01" onChange={(e) => pick(o, e.target.value)} onBlur={() => setPicking(null)} className="rounded-lg bg-bf-bg px-2 py-1.5 text-xs font-bold text-bf-ink" />
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {isToday && (
            <button
              onClick={() => {
                hideLeftover(today, items.map((i) => i.todo.id));
                redraw((n) => n + 1);
              }}
              title="Hide for the rest of today on this device"
              className="min-h-9 self-start text-xs font-bold text-bf-muted"
            >
              Hide until tomorrow
            </button>
          )}
        </>
      )}
    </section>
  );
}
