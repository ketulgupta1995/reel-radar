"use client";

import { useState } from "react";
import { binTodo, carryOverFromYesterday, carryOverdueTo, moveTodoToDate, postponeCount, SLIPPING_AFTER, type OverdueTodo } from "@/lib/todos";
import { hideLeftover, leftFromEarlier, leftoverHidden } from "@/lib/plannerToday";
import { Icon } from "./Icon";
import { formatShortDate, useLaptop } from "./planner";
import type { Day } from "./useDay";

const SMALL = "rounded-lg bg-bf-s2 px-2.5 py-1.5 text-xs font-bold";
const PRIMARY = "rounded-lg bg-gold px-2.5 py-1.5 text-xs font-bold text-bf-ontag";

// "Left from earlier": the unfinished tasks from before, in one place. On today it holds the overdue ones, on
// any other day the day before's. A dashed strip with Add all and a ⌄ that opens the list; each task can be
// added to the day shown (Today on today), moved to a day you pick, or dropped. ✕ puts it away for the rest
// of today on this device.
export function Leftover({ day }: { day: Day }) {
  // Closed on a phone; open by default on a laptop (read after the first render), until it is toggled.
  const [toggled, setOpen] = useState<boolean | null>(null);
  const laptop = useLaptop();
  const open = toggled ?? laptop;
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
    <section aria-label="Left from earlier" className="rounded-2xl border border-dashed border-bf-line">
      <div className="flex items-center gap-1.5 px-3 py-2">
        <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${title}, ${open ? "close" : "open"} the list`} className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px] font-bold">
          <span className="min-w-0 flex-1 truncate">{title}</span>
          <Icon name={open ? "chevronUp" : "chevronDown"} className="text-bf-muted" />
        </button>
        <button onClick={addAll} className={SMALL}>
          Add all
        </button>
        {isToday && (
          <button
            onClick={() => {
              hideLeftover(today, items.map((i) => i.todo.id));
              redraw((n) => n + 1);
            }}
            aria-label="Hide until tomorrow"
            title="Hide for the rest of today on this device"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-bf-muted"
          >
            <Icon name="x" />
          </button>
        )}
      </div>
      {open && (
        <ul className="px-3 pb-1.5">
          {items.map((o) => {
            const moved = postponeCount(o.todo);
            return (
              <li key={o.todo.id} className="flex items-center gap-2 border-t border-bf-s2 py-2">
                <div className="min-w-0 flex-1 break-words text-sm font-semibold">
                  {o.todo.text}
                  <small className="block text-xs font-normal text-bf-muted">
                    {formatShortDate(o.date)}
                    {moved > 0 && ` · moved ${moved}×`}
                  </small>
                  {moved >= SLIPPING_AFTER && <small className="block text-xs font-semibold text-bf-ink">Drop it or break it down?</small>}
                  {picking === o.todo.id && (
                    <input type="date" autoFocus aria-label={`Pick a day for “${o.todo.text}”`} min="2000-01-01" onChange={(e) => pick(o, e.target.value)} onBlur={() => setPicking(null)} className="mt-1 rounded-lg bg-bf-s2 px-2 py-1 text-xs font-bold text-bf-ink" />
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1">
                  <button onClick={() => add(o)} aria-label={`${isToday ? "Today" : "Add"}: ${o.todo.text}`} className={PRIMARY}>
                    {isToday ? "Today" : "Add"}
                  </button>
                  <button onClick={() => setPicking((p) => (p === o.todo.id ? null : o.todo.id))} aria-label={`Pick day for ${o.todo.text}`} className={SMALL}>
                    Pick day
                  </button>
                  <button onClick={() => drop(o)} aria-label={`Drop ${o.todo.text}`} className={SMALL}>
                    Drop
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
