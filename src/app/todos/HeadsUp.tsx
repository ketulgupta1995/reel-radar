"use client";

import { useState } from "react";
import { moveTodoToDate, toggleTodo, type OverdueTodo, type Todo } from "@/lib/todos";
import { forToday } from "@/lib/plannerEvents";
import { useEvents, type Goal } from "@/lib/plannerSettings";
import { dueLabel } from "./Deadlines";
import { Icon } from "./Icon";
import { formatShortDate } from "./planner";
import type { Day } from "./useDay";

const CHIP = "inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold [&>span]:truncate";

// The heads-up row: late and due-soon deadlines and goals with no next step (on today only), and countdown
// events (on any day), each a chip you can tap. A deadline opens a small popover with Done, Today (when it's
// planned on another day) and Open; a goal opens the add box on it; an event opens Plans › Events. Late ones
// are red. The row isn't there when it's empty.
export function HeadsUp({ day, onAddStep, onOpenTask, onOpenEvents }: { day: Day; onAddStep: (goal: Goal) => void; onOpenTask: (todo: Todo, date: string) => void; onOpenEvents: () => void }) {
  const events = useEvents();
  const [pop, setPop] = useState<string | null>(null);
  const { attention, date, today, refresh, flash } = day;
  if (!date || !today) return null;
  const { today: happening, soon } = forToday(events, date);
  if (!attention.due.length && !attention.stuck.length && !happening.length && !soon.length) return null;

  const done = ({ todo, date: from }: OverdueTodo) => {
    toggleTodo(todo.id, from);
    setPop(null);
    refresh();
    flash(`Done: ${todo.text}`);
  };
  const toToday = ({ todo, date: from }: OverdueTodo) => {
    moveTodoToDate(todo.id, from, date);
    setPop(null);
    refresh();
    flash("Moved to today");
  };
  const open = attention.due.find((d) => d.todo.id === pop);
  const label = (d: OverdueTodo) => {
    const l = dueLabel(d.todo.due!, today);
    return `${d.todo.text} ${l.startsWith("Due") ? `due${l.slice(3)}` : l}`;
  };

  return (
    <section aria-label="Heads-up" className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {attention.due.map((d) => {
          const late = d.todo.due! < today;
          return (
            <button key={d.todo.id} onClick={() => setPop((p) => (p === d.todo.id ? null : d.todo.id))} aria-expanded={pop === d.todo.id} aria-label={`Deadline: ${label(d)}`} className={`${CHIP} ${late ? "bg-bf-late text-white" : "bg-bf-s1"}`}>
              <Icon name="due" />
              <span>{label(d)}</span>
            </button>
          );
        })}
        {attention.stuck.map((g) => (
          <button key={g.id} onClick={() => onAddStep(g)} aria-label={`Goal with no next step: ${g.name}`} className={`${CHIP} bg-bf-s1`}>
            <Icon name="target" />
            <span>{g.name} · no next step</span>
          </button>
        ))}
        {happening.map((u) => (
          <button key={u.event.id} onClick={onOpenEvents} aria-label={`Event: ${u.event.name}, today`} className={`${CHIP} bg-gold text-bf-ontag`}>
            {u.event.emoji ? <span>{u.event.emoji}</span> : <Icon name="calendar" />}
            <span>{u.event.name} today</span>
          </button>
        ))}
        {soon.map((u) => (
          <button key={u.event.id} onClick={onOpenEvents} aria-label={`Event: ${u.event.name}, ${formatShortDate(u.date)}`} className={`${CHIP} bg-bf-s1`}>
            {u.event.emoji ? <span>{u.event.emoji}</span> : <Icon name="calendar" />}
            <span>
              {u.event.name} {u.days === 1 ? "tomorrow" : `in ${u.days} days`}
            </span>
          </button>
        ))}
      </div>
      {open && (
        <div role="group" aria-label={`${open.todo.text}: deadline`} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-bf-s1 px-3 py-2">
          <span className="min-w-0 flex-1 basis-32 text-sm font-semibold">
            {open.todo.text}
            <small className="block text-xs font-normal text-bf-muted">
              {dueLabel(open.todo.due!, today)}
              {open.date !== date && ` · planned ${formatShortDate(open.date)}`}
            </small>
          </span>
          <button onClick={() => done(open)} className="rounded-lg bg-gold px-2.5 py-1.5 text-xs font-bold text-bf-ontag">
            Done
          </button>
          {open.date !== date && (
            <button onClick={() => toToday(open)} className="rounded-lg bg-bf-s2 px-2.5 py-1.5 text-xs font-bold">
              Today
            </button>
          )}
          <button
            onClick={() => {
              setPop(null);
              onOpenTask(open.todo, open.date);
            }}
            className="rounded-lg bg-bf-s2 px-2.5 py-1.5 text-xs font-bold"
          >
            Open
          </button>
        </div>
      )}
    </section>
  );
}
