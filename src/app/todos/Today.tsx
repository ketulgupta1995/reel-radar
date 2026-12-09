"use client";

import { useEffect, useRef, useState } from "react";
import { addTodo, clearCompletedTodos, DEFAULT_DURATION, deleteTodo, loadTodos, scheduleTodo, moveTodoToDate, reorderTodo, restoreTodo, shiftDate, sortTodos, startFocus, stopFocus, toggleTodo, type Todo } from "@/lib/todos";
import { dayProgress, todayCard } from "@/lib/plannerToday";
import type { Goal } from "@/lib/plannerSettings";
import { clampStart, fmtDuration, getRelativeDateLabel } from "./planner";
import { AddBox, type Destination } from "./AddBox";
import { CurrentCard } from "./CurrentCard";
import { CheckIn } from "./CheckIn";
import { HeadsUp } from "./HeadsUp";
import { Habits } from "./Habits";
import { Leftover } from "./Leftover";
import { WrapUp } from "./WrapUp";
import { FocusScreen } from "./FocusScreen";
import { DayBar, Timeline, type ScheduleActions } from "./Schedule";
import { TaskDetails } from "./TaskDetails";
import { DayTools, Filters, filterTodos, NO_FILTER, NoMatches, type Filter, type Reminders } from "./Tools";
import { Tasks } from "./Tasks";
import type { Day } from "./useDay";

function Progress({ todos }: { todos: Todo[] }) {
  const p = dayProgress(todos);
  return (
    <div>
      <div className="flex justify-between gap-2 font-bfm text-[11px] text-bf-muted tabular-nums">
        <span>
          {p.done} of {p.total} done
        </span>
        {p.plannedMinutes > 0 && (
          <span>
            {fmtDuration(p.doneMinutes)} of {fmtDuration(p.plannedMinutes)} planned
          </span>
        )}
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-bf-s2" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done}>
        <div className="h-full rounded-full bg-bf-ink transition-[width]" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

// The task F and Space act on: the block under way, else the one being focused on, else what's next.
function currentTask(todos: Todo[], now: number, focusId?: string): Todo | null {
  const card = todayCard(todos, now);
  if (card?.kind === "block") return card.todo;
  const focused = focusId && todos.find((t) => t.id === focusId && !t.completed);
  if (focused) return focused;
  return card?.kind === "free" ? card.next ?? card.anytime[0] ?? null : null;
}

// The day shown, top to bottom: what's on now (with the day's progress), what was left from earlier, the heads-up,
// the check-in, the habits, the add box, the tasks (or the timeline) and the wrap-up.
export function Today({ day, reminders, onSearch, onOpenEvents }: { day: Day; reminders: Reminders; onSearch: (q: string) => void; onOpenEvents: () => void }) {
  const { date, today, todos, log, setLog, now, focus, setFocus, refresh, flash, removed } = day;
  const [toolsOpen, setToolsOpen] = useState(false);
  const [destination, setDestination] = useState<Destination>({ kind: "day" });
  // A task opened for its details; a deadline from the heads-up can be planned on another day than the one shown.
  const [openTask, setOpenTask] = useState<{ id: string; date: string } | null>(null);
  const [focusScreen, setFocusScreen] = useState(false);
  const [view, setView] = useState<"list" | "timeline">("list");
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const inputRef = useRef<HTMLInputElement>(null);
  const checkInRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLElement>(null);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});

  // N or / jumps to the add box; on today, F focuses on the current task, Space finishes it, L jumps to the check-in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input, textarea, select, button, a, [contenteditable], [role=dialog]"))) return;
      keys.current(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => setOpenTask(null), [date]);

  if (!date || !today) return null;
  const isToday = date === today;

  const tick = (t: Todo) => {
    toggleTodo(t.id, date);
    refresh();
  };
  const beginFocus = (t: Todo) => {
    setFocus(startFocus(t, date));
    setFocusScreen(true);
    refresh(); // a session stopped by this one has just been recorded
  };
  const endFocus = (markDone: boolean) => {
    if (!focus) return;
    const minutes = Math.round((Date.now() - focus.startedAt) / 60000);
    stopFocus();
    setFocus(null);
    setFocusScreen(false);
    if (markDone && loadTodos(focus.date).some((t) => t.id === focus.todoId && !t.completed)) toggleTodo(focus.todoId, focus.date);
    refresh();
    flash(minutes > 0 ? `Recorded ${fmtDuration(minutes)} on “${focus.text}”` : "Under a minute, so nothing was recorded");
  };
  const toCheckIn = () => {
    checkInRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    checkInRef.current?.focus({ preventScroll: true });
  };
  // The wrap-up button and card: scroll to it and put the cursor in its first field.
  const toWrapUp = () => {
    wrapRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    wrapRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
  };
  const addStep = (goal: Goal) => {
    setDestination({ kind: "goal", id: goal.id });
    inputRef.current?.focus();
  };
  const swipeDone = (t: Todo) => {
    toggleTodo(t.id, date);
    refresh();
    flash(`Done: ${t.text}`, () => {
      toggleTodo(t.id, date);
      day.setMessage(null);
      refresh();
    });
  };
  const toTomorrow = (t: Todo) => {
    const tomorrow = shiftDate(date, 1);
    const schedule = t.start !== undefined ? { start: t.start, duration: t.duration } : undefined;
    if (moveTodoToDate(t.id, date, tomorrow, schedule) === null) {
      flash("Repeating tasks stay on their own day");
      return;
    }
    refresh();
    // Undo puts the task back as it was, so the move doesn't count as postponing it.
    flash(`Moved “${t.text}” to tomorrow`, () => {
      deleteTodo(t.id, tomorrow);
      restoreTodo(t, date);
      day.setMessage(null);
      refresh();
    });
  };
  const schedule: ScheduleActions = {
    onOpen: (t) => setOpenTask({ id: t.id, date }),
    onTick: tick,
    onPlace: (id, start) => {
      const t = todos.find((x) => x.id === id);
      if (!t) return;
      const duration = t.duration ?? DEFAULT_DURATION;
      scheduleTodo(id, { start: clampStart(start, duration), duration }, date);
      refresh();
    },
    onLength: (t, duration) => {
      scheduleTodo(t.id, { start: clampStart(t.start!, duration), duration }, date);
      refresh();
    },
    onQuickAdd: (start, text) => {
      addTodo(text, date, undefined, { start, duration: DEFAULT_DURATION });
      refresh();
    },
  };
  const moveBy = (t: Todo, delta: -1 | 1) => {
    const ids = sortTodos(todos).filter((x) => !x.completed).map((x) => x.id);
    const at = ids.indexOf(t.id);
    if (at + delta < 0 || at + delta >= ids.length) return;
    reorderTodo(t.id, delta < 0 ? ids[at - 1] : ids[at + 2] ?? null, date);
    refresh();
  };

  keys.current = (e) => {
    if (e.key === "n" || e.key === "/") {
      e.preventDefault();
      inputRef.current?.focus();
      return;
    }
    if (!isToday) return;
    const current = currentTask(todos, now, focus?.todoId);
    if (e.key === "f" && current) {
      if (focus?.todoId === current.id) setFocusScreen(true);
      else beginFocus(current);
    } else if (e.key === " " && current) {
      e.preventDefault();
      if (focus?.todoId === current.id) endFocus(true);
      else {
        tick(current);
        flash(`Done: ${current.text}`);
      }
    } else if (e.key === "l") toCheckIn();
  };

  const openedDate = openTask?.date ?? date;
  const opened = openTask ? (openedDate === date ? todos : loadTodos(openedDate)).find((t) => t.id === openTask.id) : undefined;
  const shown = filterTodos(todos, filter);
  const card = isToday && (
    <CurrentCard todos={todos} now={now} focus={focus} onFinish={tick} onFocus={beginFocus} onStopFocus={endFocus} onOpenFocus={() => setFocusScreen(true)} onWrapUp={toWrapUp} />
  );

  // One column, centred (the laptop's three panes come later): card, left from earlier, heads-up, check-in,
  // habits, then the add box and the tasks, with the wrap-up last. On a laptop the day bar sits above the add box.
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-2.5 px-3 pb-36 pt-3 lg:px-6 lg:pb-12">
      {/* On today the card holds the progress; on other days it stays a thin line in the card's place. */}
      {!isToday && <Progress todos={todos} />}
      {card}
      <Leftover day={day} />
      <HeadsUp day={day} onAddStep={addStep} onOpenTask={(t, from) => setOpenTask({ id: t.id, date: from })} onOpenEvents={onOpenEvents} />
      <CheckIn ref={checkInRef} date={date} log={log} onChange={setLog} />
      <Habits date={date} log={log} onChange={setLog} />
      <div className="hidden lg:block lg:pt-5">
        <DayBar todos={todos} log={log} date={date} now={isToday ? now : null} actions={schedule} />
      </div>
      <AddBox date={date} destination={destination} onDestination={setDestination} inputRef={inputRef} onAdded={refresh} onMessage={flash} />
      <div className="flex gap-1.5 lg:hidden">
        <div role="group" aria-label="Show" className="flex flex-1 gap-1.5">
          {(["list", "timeline"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`flex-1 rounded-xl py-2.5 text-[13px] font-extrabold uppercase [font-stretch:115%] ${view === v ? "bg-bf-ink text-bf-bg" : "bg-bf-s1 text-bf-muted"}`}>
              {v}
            </button>
          ))}
        </div>
        <button onClick={() => setToolsOpen((o) => !o)} aria-expanded={toolsOpen} aria-label="Day tools" title="Auto-schedule, templates and reminders" className={`grid w-11 shrink-0 place-items-center rounded-xl text-lg font-black ${toolsOpen ? "bg-bf-ink text-bf-bg" : "bg-bf-s1"}`}>
          ⋯
        </button>
      </div>
      {/* Auto-schedule, templates and the reminders lead: behind ⋯ on a phone, always there on a laptop. */}
      <div className={toolsOpen ? "" : "max-lg:hidden"}>
        <DayTools todos={todos} date={date} reminders={reminders} onApplied={refresh} onMessage={flash} />
      </div>
      {view === "timeline" && (
        <div className="lg:hidden">
          <Timeline todos={todos} log={log} date={date} now={isToday ? now : null} actions={schedule} />
        </div>
      )}
      {todos.length > 0 && todos.every((t) => t.completed) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-gold px-3.5 py-2.5 text-sm font-bold text-bf-ontag">
          <span>All done for {getRelativeDateLabel(date)}. Take a breath, or get a head start.</span>
          <button onClick={() => day.setDate(shiftDate(date, 1))} className="rounded-[10px] bg-bf-ontag px-3 py-1.5 text-xs text-white">
            Plan {getRelativeDateLabel(shiftDate(date, 1)).toLowerCase()} →
          </button>
        </div>
      )}
      <div className={`flex-col gap-2.5 ${view === "timeline" ? "hidden lg:flex" : "flex"}`}>
        {todos.length > 0 && <Filters todos={todos} filter={filter} onChange={setFilter} />}
        {todos.length > 0 && !shown.length ? (
          <NoMatches query={filter.query} onSearch={onSearch} />
        ) : (
          <Tasks
            todos={shown}
            date={date}
            today={today}
            onReorder={(id, before) => {
              reorderTodo(id, before, date);
              refresh();
            }}
            onClearDone={() => {
              const before = todos.filter((t) => t.completed).length;
              clearCompletedTodos(date);
              refresh();
              flash(`Cleared ${before} done ${before === 1 ? "task" : "tasks"}`);
            }}
            actions={{ onTick: tick, onFocus: beginFocus, onOpen: (t) => setOpenTask({ id: t.id, date }), onSwipeDone: swipeDone, onSwipeTomorrow: toTomorrow, onMoveBy: moveBy }}
          />
        )}
      </div>
      <WrapUp ref={wrapRef} date={date} log={log} onChange={setLog} />
      {opened && <TaskDetails todo={opened} date={openedDate} onClose={() => setOpenTask(null)} onChanged={refresh} onFocus={beginFocus} onMessage={flash} onRemoved={removed} />}
      {focus && focusScreen && <FocusScreen session={focus} onClose={() => setFocusScreen(false)} onStop={endFocus} onChanged={refresh} />}
    </div>
  );
}
