"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addTodo, clearCompletedTodos, DEFAULT_DURATION, deleteTodo, importCalendarEvents, loadTodos, scheduleTodo, moveTodoToDate, reorderTodo, restoreTodo, shiftDate, sortTodos, startFocus, stopFocus, toggleTodo, type Todo } from "@/lib/todos";
import { dayProgress, todayCard } from "@/lib/plannerToday";
import { canAutoSchedule } from "@/lib/autoSchedule";
import type { Goal } from "@/lib/plannerSettings";
import { clampStart, fmtDuration, getRelativeDateLabel, useLaptop, useMedia } from "./planner";
import { AddBox, type Destination, type Shared } from "./AddBox";
import { CurrentCard, Segments } from "./CurrentCard";
import { Icon } from "./Icon";
import { motionOK } from "./motion";
import { CheckIn } from "./CheckIn";
import { HeadsUp } from "./HeadsUp";
import { Habits } from "./Habits";
import { Leftover } from "./Leftover";
import { WeekCalendar } from "./WeekCalendar";
import { WrapUp } from "./WrapUp";
import { FocusScreen } from "./FocusScreen";
import { Timeline, type ScheduleActions } from "./Schedule";
import { useCalendarEvents } from "./CalendarLink";
import { TaskDetails } from "./TaskDetails";
import { DayTools, Filters, filterTodos, NO_FILTER, NoMatches, type Filter, type Reminders, type ToolPanel } from "./Tools";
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
      <Segments todos={todos} className="mt-1.5 text-bf-ink" />
    </div>
  );
}

// The burst when the day's last task is ticked: pieces in the tag palette's warm colours fly out from the middle and
// fade. It takes no taps and goes after 1.6 s.
const BURST_COLOURS = ["#f6c453", "#ff7a59", "#5ec27a", "#5aa9ff", "#c084fc", "#ff5fa2"];
const PIECES = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.2;
  const reach = 120 + ((i * 37) % 90);
  return { x: Math.round(Math.cos(angle) * reach), y: Math.round(Math.sin(angle) * reach * 0.8 + 60), r: (i * 47) % 360, c: BURST_COLOURS[i % BURST_COLOURS.length], d: (i % 4) * 30 };
});
function Celebration() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), 1600);
    return () => clearTimeout(id);
  }, []);
  if (!on) return null;
  return (
    <div aria-hidden data-testid="celebration" className="bf-burst pointer-events-none fixed inset-0 z-[60] overflow-hidden">
      {PIECES.map((p, i) => (
        <i key={i} style={{ background: p.c, animationDelay: `${p.d}ms`, ["--bx" as string]: `${p.x}px`, ["--by" as string]: `${p.y}px`, ["--br" as string]: `${p.r + 360}deg` }} />
      ))}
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
export function Today({ day, reminders, onSearch, onOpenEvents, checkInSlot, shared }: { day: Day; reminders: Reminders; onSearch: (q: string) => void; onOpenEvents: () => void; checkInSlot?: HTMLElement | null; shared?: Shared }) {
  const { date, today, todos, log, setLog, now, focus, setFocus, refresh, flash, removed, synced } = day;
  const [toolsOpen, setToolsOpen] = useState(false);
  // The week calendar only exists from xl (read after the first render), so a phone never loads its days.
  const xl = useMedia("(min-width: 1280px)");
  // From lg the check-in sits in the header's date row (the page's slot); on a phone it stays in the column.
  const laptop = useLaptop();
  const [panel, setPanel] = useState<ToolPanel>(null);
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
  // Bumped when the last open task of today is ticked; each bump plays the burst once.
  const [burst, setBurst] = useState(0);

  // N or / jumps to the add box; on today, F focuses on the current task, Space finishes it, L jumps to the check-in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input, textarea, select, button, a, [contenteditable], [role=dialog]"))) return;
      keys.current(e);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    setOpenTask(null);
    setPanel(null);
  }, [date]);

  const external = useCalendarEvents(date); // a hook, so it sits above the early return
  // Timed calendar events on today and later days become tasks once the day has synced (Google Calendar is only read).
  useEffect(() => {
    if (!date || !today || !synced || !external.length) return;
    if (importCalendarEvents(date, external, today)) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, today, synced, external]);
  // An event that is a task on this day shows as the task, not also as a grey block.
  const madeTasks = new Set(todos.map((t) => t.calendarId).filter(Boolean));
  const shownEvents = external.filter((e) => e.allDay || !e.id || !madeTasks.has(e.id));
  if (!date || !today) return null;
  const isToday = date === today;

  // Ticking the last open task on today sets off the burst.
  const celebrate = (t: Todo) => {
    if (isToday && !t.completed && todos.every((x) => x.id === t.id || x.completed) && motionOK()) setBurst((n) => n + 1);
  };
  const tick = (t: Todo) => {
    celebrate(t);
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
    const focused = focus.date === date ? todos.find((t) => t.id === focus.todoId) : undefined;
    if (markDone && focused) celebrate(focused);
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
    celebrate(t);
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

  // Today is one flat set of sections that CSS places. Phone: one column in the order of `order-*`. From lg: the left pane's
  // sections (week calendar from xl, heads-up, habits; the check-in moves up into the header's date row) and the centre's (card, left from earlier, add box, tasks,
  // wrap-up) stack in one column with the timeline beside it; from xl the left pane is its own 300 px column. The timeline is
  // one component, always there, and task details open over it.
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-2.5 px-3 pb-36 pt-3 lg:grid lg:max-w-[1600px] lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-4 lg:px-6 lg:pb-12 xl:grid-cols-[300px_minmax(0,1fr)_380px]">
      <div className="max-lg:contents lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:gap-2.5 xl:row-span-2 xl:sticky xl:top-[8.5rem] xl:max-h-[calc(100vh-8.5rem)] xl:overflow-y-auto xl:pb-4">
        {xl && (
          <div className="max-xl:hidden">
            <WeekCalendar date={date} today={today} todos={todos} onPick={day.setDate} />
          </div>
        )}
        <div className="order-3 empty:hidden">
          <HeadsUp day={day} onAddStep={addStep} onOpenTask={(t, from) => setOpenTask({ id: t.id, date: from })} onOpenEvents={onOpenEvents} />
        </div>
        <div className="order-4 empty:hidden">
          {laptop && checkInSlot ? createPortal(<CheckIn ref={checkInRef} date={date} log={log} onChange={setLog} bar />, checkInSlot) : <CheckIn ref={checkInRef} date={date} log={log} onChange={setLog} />}
        </div>
        <div className="order-5">
          <Habits date={date} log={log} onChange={setLog} />
        </div>
      </div>
      <div className="max-lg:contents lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:gap-2.5 xl:col-start-2 xl:row-start-1 xl:row-span-2">
        {/* On today the card holds the progress; on other days it stays a thin line in the card's place. */}
        <div className="order-1 empty:hidden">
          {!isToday && <Progress todos={todos} />}
          {card}
        </div>
        <div className="order-2 empty:hidden">
          <Leftover day={day} />
        </div>
        <div className="order-6">
          <AddBox date={date} destination={destination} onDestination={setDestination} inputRef={inputRef} onAdded={refresh} onMessage={flash} prefill={shared} />
        </div>
        <div className="order-7 flex gap-1.5">
          <div role="group" aria-label="Show" className="flex flex-1 gap-1.5 lg:hidden">
            {(["list", "timeline"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`flex-1 rounded-xl py-2.5 text-[13px] font-extrabold uppercase [font-stretch:115%] ${view === v ? "bg-bf-ink text-bf-bg" : "bg-bf-s1 text-bf-muted"}`}>
                {v}
              </button>
            ))}
          </div>
          {todos.some(canAutoSchedule) && (
            <button onClick={() => setPanel((p) => (p === "plan" ? null : "plan"))} aria-expanded={panel === "plan"} title="Place unscheduled tasks in your free time. You can change the plan before it's saved." className="rounded-xl bg-bf-s1 px-3 py-2 text-xs font-extrabold max-lg:hidden">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="sparkle" className="text-amber-500" />
                Auto-plan
              </span>
            </button>
          )}
          <button onClick={() => setToolsOpen((o) => !o)} aria-expanded={toolsOpen} aria-label="Day tools" title="Auto-schedule, templates and reminders" className={`grid w-11 shrink-0 place-items-center rounded-xl text-lg font-black max-lg:py-0 lg:ml-auto lg:h-9 ${toolsOpen ? "bg-bf-ink text-bf-bg" : "bg-bf-s1"}`}>
            <Icon name="more" />
          </button>
        </div>
        {/* Hidden outright (not just its chips) while nothing shows, so it adds no gap between the sections. */}
        <div className={`order-8 ${toolsOpen || panel ? "" : "hidden"}`}>
          <DayTools todos={todos} date={date} reminders={reminders} panel={panel} onPanel={setPanel} chips={toolsOpen} onApplied={refresh} onMessage={flash} />
        </div>
        {todos.length > 0 && todos.every((t) => t.completed) && (
          <div className="order-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gold px-3.5 py-2.5 text-sm font-bold text-bf-ontag">
            <span>All done for {getRelativeDateLabel(date)}. Take a breath, or get a head start.</span>
            <button onClick={() => day.setDate(shiftDate(date, 1))} className="rounded-lg bg-bf-ontag px-3 py-1.5 text-xs text-white">
              Plan {getRelativeDateLabel(shiftDate(date, 1)).toLowerCase()} →
            </button>
          </div>
        )}
        <div className={`order-[11] flex-col gap-2.5 ${view === "timeline" ? "max-lg:hidden lg:flex" : "flex"}`}>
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
        <div className="order-[12]">
          <WrapUp ref={wrapRef} date={date} log={log} onChange={setLog} />
        </div>
      </div>
      {/* The right pane: the timeline, with the task's details over it. On a phone it only takes part when Timeline is chosen,
          and the details are a bottom sheet. */}
      <aside className="max-lg:contents lg:relative lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-[8.5rem] xl:col-start-3">
        <div className={`order-9 ${view === "timeline" ? "" : "max-lg:hidden"}`}>
          <Timeline todos={todos} log={log} date={date} now={isToday ? now : null} actions={schedule} external={shownEvents} />
        </div>
        {opened && <TaskDetails todo={opened} date={openedDate} onClose={() => setOpenTask(null)} onChanged={refresh} onFocus={beginFocus} onMessage={flash} onRemoved={removed} />}
      </aside>
      {burst > 0 && <Celebration key={burst} />}
      {focus && focusScreen && <FocusScreen session={focus} onClose={() => setFocusScreen(false)} onStop={endFocus} onChanged={refresh} />}
    </div>
  );
}
