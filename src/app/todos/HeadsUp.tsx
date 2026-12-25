"use client";

import { useState, type ReactNode } from "react";
import { moveTodoToDate, toggleTodo, type OverdueTodo, type Todo } from "@/lib/todos/todos";
import { forToday } from "@/lib/todos/plannerEvents";
import { useEvents, type Goal } from "@/lib/todos/plannerSettings";
import { daysUntil, dueLabel } from "./Deadlines";
import { Icon } from "./Icon";
import { formatShortDate } from "./planner";
import type { Day } from "./useDay";

// One line: an icon, what it is, and when.
type Line = { key: string; days: number; icon: ReactNode; name: string; when: string; label: string; late?: boolean; today?: boolean; onClick: () => void; expanded?: boolean };

// The heads-up: late and due-soon deadlines and goals with no next step (on today only), and countdown events (on any
// day), nearest first. A phone shows the nearest one and "+n" for the rest; a laptop lists them all. A deadline opens a
// small panel with Done, Today (when it's planned on another day) and Open; a goal opens the add box on it; an event
// opens Plans › Events. A goal that needs time says how far behind it is, or that the day has no room (`full`: ids). Late ones are red. The section isn't there when it's empty.
export function HeadsUp({ day, laptop, onAddStep, onOpenTask, onOpenEvents, full }: { day: Day; laptop: boolean; full: Set<string>; onAddStep: (goal: Goal) => void; onOpenTask: (todo: Todo, date: string) => void; onOpenEvents: () => void }) {
  const events = useEvents();
  const [pop, setPop] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { attention, date, today, refresh, flash } = day;
  if (!date || !today) return null;
  const { today: happening, soon } = forToday(events, date);
  const { nudges } = attention.goals;
  const stuck = attention.stuck.filter((g) => !nudges.some((n) => n.goal.id === g.id));
  if (!attention.due.length && !stuck.length && !nudges.length && !happening.length && !soon.length) return null;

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
  const icon = (u: { event: { emoji?: string } }) => (u.event.emoji ? <span>{u.event.emoji}</span> : <Icon name="calendar" />);
  const lines: Line[] = [
    ...attention.due.map((d): Line => {
      const l = dueLabel(d.todo.due!, today);
      const when = l.startsWith("Due") ? `due${l.slice(3)}` : l;
      return { key: d.todo.id, days: daysUntil(d.todo.due!, today), icon: <Icon name="due" />, name: d.todo.text, when, label: `Deadline: ${d.todo.text} ${when}`, late: d.todo.due! < today, onClick: () => setPop((p) => (p === d.todo.id ? null : d.todo.id)), expanded: pop === d.todo.id };
    }),
    ...happening.map((u): Line => ({ key: u.event.id, days: 0, icon: icon(u), name: u.event.name, when: "today", label: `Event: ${u.event.name}, today`, today: true, onClick: onOpenEvents })),
    ...soon.map((u): Line => ({ key: u.event.id, days: u.days, icon: icon(u), name: u.event.name, when: u.days === 1 ? "tomorrow" : `in ${u.days} days`, label: `Event: ${u.event.name}, ${formatShortDate(u.date)}`, onClick: onOpenEvents })),
    ...nudges.map((n): Line => {
      const when = full.has(n.goal.id) ? "no room today" : n.why;
      return { key: n.goal.id, days: Infinity, icon: <Icon name="target" />, name: n.goal.name, when, label: `Goal: ${n.goal.name}, ${when}`, onClick: () => onAddStep(n.goal) };
    }),
    ...stuck.map((g): Line => ({ key: g.id, days: Infinity, icon: <Icon name="target" />, name: g.name, when: "no next step", label: `Goal with no next step: ${g.name}`, onClick: () => onAddStep(g) })),
  ].sort((x, y) => (x.days === y.days ? 0 : x.days - y.days));
  const shown = laptop || all ? lines : lines.slice(0, 1);

  return (
    <section aria-label="Heads-up" className="flex flex-col">
      {laptop && <h2 className="pb-1 text-[13px] font-black uppercase tracking-tight [font-stretch:115%]">Heads-up</h2>}
      <ul className="flex flex-col">
        {shown.map((l, i) => (
          <li key={l.key} className="flex items-center lg:border-t lg:border-bf-line">
            <button onClick={l.onClick} aria-label={l.label} aria-expanded={l.expanded} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm font-bold lg:min-h-10">
              <span className={`inline-flex shrink-0 text-base ${l.late ? "text-bf-late" : l.today ? "text-amber-500" : "lg:text-bf-muted"}`}>{l.icon}</span>
              <span className="min-w-0 truncate">
                {l.name} <span className={l.late ? "text-bf-late" : "font-medium text-bf-muted"}>{l.when}</span>
              </span>
            </button>
            {i === 0 && !laptop && lines.length > 1 && (
              <button onClick={() => setAll((a) => !a)} aria-expanded={all} aria-label={all ? "Fold the heads-up" : `${lines.length - 1} more heads-up`} className="grid h-11 min-w-11 shrink-0 place-items-center text-[13px] font-extrabold">
                <span className="rounded-lg bg-bf-s2 px-2 py-1">{all ? <Icon name="chevronUp" /> : `+${lines.length - 1}`}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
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
