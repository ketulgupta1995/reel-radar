"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { addTodo, clearCompletedTodos, DEFAULT_DURATION, deleteTodo, importCalendarEvents, keepFocusing, loadTodos, scheduleTodo, moveTodoToDate, reorderTodo, restoreTodo, shiftDate, startFocus, startWithHelp, stopFocus, toggleTodo, type Todo } from "@/lib/todos/todos";
import { checkInLeft, checkInOpen, dayLine, leftFromEarlier, leftoverHidden, todayCard, withOffers, type LineItem } from "@/lib/todos/plannerToday";
import { habitsDone } from "@/lib/todos/plannerHabits";
import { canAutoSchedule, dayWindow } from "@/lib/todos/autoSchedule";
import { addGoalTask, goalRowState, removeGoalTasks, setGoalRowState } from "@/lib/todos/goalSteps";
import { busyOf, placeNudges, type PlacedNudge } from "@/lib/todos/goalWork";
import { useLogItems, type Goal } from "@/lib/todos/plannerSettings";
import { clampStart, clock12, fmtDuration, fmtTime, fromInputTime, getRelativeDateLabel, useLaptop, useMedia } from "./planner";
import { AddBox, type Destination, type Shared } from "./AddBox";
import type { NewTaskStart } from "./NewTask";
import { AnyTime } from "./AnyTime";
import { Bills, useBills } from "./Bills";
import { GoalRow } from "./GoalRow";
import { currentAsk, MomentStrip, type Moment } from "./Moments";
import { AllDone, CurrentCard, DayProgress } from "./CurrentCard";
import { CheckIn, useLogs } from "./CheckIn";
import { DayLine } from "./DayLine";
import { useHold } from "./gestures";
import { motionOK } from "./motion";
import { HeadsUp } from "./HeadsUp";
import { Habits } from "./Habits";
import { Leftover } from "./Leftover";
import { WeekCalendar } from "./WeekCalendar";
import { WrapUp } from "./WrapUp";
import { FocusScreen } from "./FocusScreen";
import { StartHelp } from "./StartHelp";
import { Timeline, type ScheduleActions } from "./Schedule";
import { useCalendarEvents } from "./CalendarLink";
import { TaskDetails } from "./TaskDetails";
import { DayTools, filterTodos, NO_FILTER, NoMatches, type DayView, type Filter, type Reminders, type ToolPanel } from "./Tools";
import { Tasks, useStreaks, type RowActions } from "./Tasks";
import type { Day } from "./useDay";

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

// When the task under way (the one focused on, or the block at now) is over: nothing else is offered before that.
function atEnd(todos: Todo[], now: number, focusId?: string): number {
  const t = currentTask(todos, now, focusId);
  if (!t || t.start === undefined || t.start > now) return now;
  return Math.max(now, t.start + (t.duration ?? DEFAULT_DURATION));
}

const HEADER_PX = 60; // the phone's slim header, with a little air
// Scrolls so the line at now sits just under the header: always on a phone, and on a laptop only when it's off the screen.
function scrollToNow(laptop: boolean) {
  const el = document.querySelector("[data-now-anchor]");
  if (!el) return;
  const box = el.getBoundingClientRect();
  if (laptop && box.bottom < window.innerHeight - 40) return;
  document.documentElement.scrollTop = Math.max(0, document.documentElement.scrollTop + box.top - (laptop ? 120 : HEADER_PX));
}

// The day shown. On a phone one column: the habits as rings, the nearest heads-up, then the day's timeline (check-in, what's
// done, now, what's next, wrap-up), with the tasks without a time in a tray that always stands above the tab bar. From lg
// the tray is a panel in a right column with what's left from earlier and the day's progress; from xl the calendar,
// heads-up and habits have a left column. `opened` counts the times Today was gone to, each of which opens at now;
// null = come back to with Back, where the page puts its scroll back.
export function Today({ day, reminders, onSearch, onOpenEvents, onNewTask, onMoment, onWhy, shared, opened }: { day: Day; reminders: Reminders; onSearch: (q: string) => void; onOpenEvents: () => void; onNewTask: (start: NewTaskStart) => void; onMoment: (m: Moment) => void; onWhy: () => void; shared?: Shared; opened: number | null }) {
  const { date, today, todos, log, setLog, now, focus, setFocus, refresh, flash, removed, synced } = day;
  const [toolsOpen, setToolsOpen] = useState(false);
  // The calendar only exists from xl (read after the first render), so a phone never loads its days.
  const xl = useMedia("(min-width: 1280px)");
  const laptop = useLaptop();
  const [panel, setPanel] = useState<ToolPanel>(null);
  const [destination, setDestination] = useState<Destination>({ kind: "day" });
  // A task opened for its details; a deadline from the heads-up can be planned on another day than the one shown.
  // `line`: on a laptop it opens in its place on the timeline (a task with a time), not in the large window.
  const [openTask, setOpenTask] = useState<{ id: string; date: string; line?: boolean } | null>(null);
  const [focusScreen, setFocusScreen] = useState(false);
  const [helping, setHelping] = useState<{ todo: Todo; date: string } | null>(null); // Help me start is open for this task
  const [view, setView] = useState<DayView>("line");
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [tray, setTray] = useState(false);
  // A phone's check-in turned the other way by a tap; null follows the day (open while it waits to be filled in).
  const [checkIn, setCheckIn] = useState<boolean | null>(null);
  const [typing, setTyping] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false); // every goal's offer is shown, not only the first
  const [, redraw] = useState(0); // something was put away on this device
  const inputRef = useRef<HTMLInputElement>(null);
  const checkInRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLElement>(null);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  // Bumped when the last open task of today is ticked; each bump plays the burst once.
  const [burst, setBurst] = useState(0);
  const logs = useLogs(date ?? "", log);
  const logItems = useLogItems();
  const streaks = useStreaks(todos, date ?? "");

  const reorder = (id: string, before: string | null) => {
    if (!date) return;
    reorderTodo(id, before, date);
    refresh();
  };
  const place = (id: string, start: number) => {
    const t = todos.find((x) => x.id === id);
    if (!t || !date) return;
    const duration = t.duration ?? DEFAULT_DURATION;
    scheduleTodo(id, { start: clampStart(start, duration), duration }, date);
    refresh();
  };
  const hold = useHold({ onPlace: place, onReorder: reorder });
  // Dragged out of the tray onto the timeline: the tray stays down.
  const overLine = !!hold.held && !hold.held.inTray;
  useEffect(() => {
    if (overLine) setTray(false);
  }, [overLine]);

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
    setCheckIn(null);
    setGoalsOpen(false);
  }, [date]);
  // Something shared waits in the add box, so the tray it's in is up.
  useEffect(() => {
    if (shared) setTray(true);
  }, [shared]);

  const external = useCalendarEvents(date); // a hook, so it sits above the early return
  // Timed calendar events on today and later days become tasks once the day has synced (Google Calendar is only read).
  useEffect(() => {
    if (!date || !today || !synced || !external.length) return;
    if (importCalendarEvents(date, external, today)) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, today, synced, external]);

  const { list: bills, reload: readBills } = useBills(date, today, synced);

  const isToday = !!date && date === today;
  const left = date ? checkInLeft(logs, date) : 0;
  // Today's check-in stands open at now until the first block starts. Typing the weight, often the last thing in, doesn't fold it.
  const waiting = isToday && !laptop && (checkInOpen(left, todos, now) || (typing && now > 0));
  const checkInAtNow = waiting && checkIn !== false;

  // Opening Today (or moving to it from another day) shows now, unless the check-in is waiting at the top. What's above
  // now can still arrive (the sync, the laptop's layout), so it is put right until the page is touched or a moment passes.
  const seek = useRef(false);
  const lastDate = useRef<string | null>(null);
  useEffect(() => {
    if (opened === null && (lastDate.current === null || lastDate.current === date)) return;
    seek.current = true;
    const stop = () => (seek.current = false);
    const timer = setTimeout(stop, 2500);
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const e of events) window.addEventListener(e, stop, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, stop);
    };
  }, [opened, date]);
  useEffect(() => {
    if (!date || !today) return;
    const changed = lastDate.current !== null && lastDate.current !== date;
    lastDate.current = date;
    if (changed && !isToday) document.documentElement.scrollTop = 0;
    if (!seek.current || !isToday || !now) return;
    const frame = requestAnimationFrame(() => {
      if (checkInAtNow) document.documentElement.scrollTop = 0;
      else scrollToNow(laptop);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, date, today, todos, log, laptop, now > 0]);

  if (!date || !today) return null;
  // An event that is a task on this day shows as the task, not also as a grey block.
  const madeTasks = new Set(todos.map((t) => t.calendarId).filter(Boolean));
  const shownEvents = external.filter((e) => e.allDay || !e.id || !madeTasks.has(e.id));
  const allDay = shownEvents.filter((e) => e.allDay);
  const day0 = new Date(`${date}T00:00`).getTime();
  const minuteOf = (ms: number) => Math.max(0, Math.min(24 * 60, (ms - day0) / 60000));
  const timed = shownEvents.flatMap((e) => (e.allDay ? [] : [{ title: e.title, start: minuteOf(e.start), end: minuteOf(e.end) }])).filter((e) => e.end > e.start);

  // Ticking the last open task on today sets off the burst.
  const celebrate = (t: Todo) => {
    if (isToday && !t.completed && todos.every((x) => x.id === t.id || x.completed) && motionOK()) setBurst((n) => n + 1);
  };
  const tick = (t: Todo) => {
    celebrate(t);
    toggleTodo(t.id, date);
    refresh();
  };
  const beginFocus = (t: Todo, on = date) => {
    setFocus(startFocus(t, on));
    setFocusScreen(true);
    refresh(); // a session stopped by this one has just been recorded
  };
  const help = (t: Todo, on = date) => setHelping({ todo: t, date: on });
  const beginHelped = (step: string) => {
    setFocus(startWithHelp(helping!.todo, helping!.date, step));
    setHelping(null);
    setTray(false);
    setFocusScreen(true);
    refresh();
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
  // Opens the tray (a phone's) with the cursor in the add box. Drawn at once, so the tap that asked for it still counts as
  // the one that brings up the phone's keyboard.
  const toAdd = () => {
    if (!laptop) flushSync(() => setTray(true));
    inputRef.current?.focus();
  };
  const toCheckIn = () => {
    checkInRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    checkInRef.current?.focus({ preventScroll: true });
  };
  // The all-done card's button: scroll to the wrap-up and put the cursor in its first field.
  const toWrapUp = () => {
    wrapRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    wrapRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
  };
  const addStep = (goal: Goal) => {
    setDestination({ kind: "goal", id: goal.id });
    toAdd();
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
    onPlace: place,
    onLength: (t, duration) => {
      scheduleTodo(t.id, { start: clampStart(t.start!, duration), duration }, date);
      refresh();
    },
    onQuickAdd: (start, text) => {
      addTodo(text, date, undefined, { start, duration: DEFAULT_DURATION });
      refresh();
    },
  };
  // Opening the one that is open on the timeline closes it again.
  const open = (t: Todo) => setOpenTask((o) => (o?.line && o.id === t.id ? null : { id: t.id, date, line: t.start !== undefined }));
  const rows: RowActions = { onTick: tick, onFocus: (t) => beginFocus(t), onHelp: (t) => help(t), onOpen: open, onSwipeDone: swipeDone, onSwipeTomorrow: toTomorrow };

  keys.current = (e) => {
    if (e.key === "n" || e.key === "/") {
      e.preventDefault();
      toAdd();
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
  const details = openTask ? (openedDate === date ? todos : loadTodos(openedDate)).find((t) => t.id === openTask.id) : undefined;
  const shown = filterTodos(todos, filter);
  const filtered = shown.length < todos.length;
  const anytime = shown.filter((t) => t.start === undefined && !t.completed);
  const allDone = todos.length > 0 && todos.every((t) => t.completed);
  const earlier = leftFromEarlier(date, today, day.attention.overdue, day.attention.yesterday).items;
  const leftCount = isToday && leftoverHidden(today, earlier.map((i) => i.todo.id)) ? 0 : earlier.length;

  const habits = filtered ? [] : habitsDone(log, logItems, date); // a filter is for tasks
  const items = dayLine(shown, { date, now: isToday ? now : null, past: date < today, events: timed, focusId: isToday ? focus?.todoId : undefined, gaps: !filtered, habits, drinks: filtered ? [] : log.drinks });

  // Goals that need time, each in its own free time. They wait while the planner asks something else.
  const hours = dayWindow(logs, date);
  const nudges = placeNudges(day.attention.goals.nudges, [...busyOf(todos.filter((t) => !t.completed)), ...timed.map((e) => ({ from: e.start, to: e.end }))], isToday ? Math.max(hours.from, atEnd(todos, now, focus?.todoId)) : hours.from, hours.to);
  const rowState = goalRowState(date);
  const fitting = nudges.filter((n) => n.start !== null);
  const offered = filtered || rowState === "away" || currentAsk(day) ? [] : goalsOpen ? fitting : fitting.slice(0, 1);
  const put = (state: "away" | "added" | null) => {
    setGoalRowState(date, state);
    if (state === "away") setGoalsOpen(false);
    redraw((n) => n + 1);
  };
  const addOffers = (list: PlacedNudge[]) => {
    const added = list.map((n) => ({ id: addGoalTask(date, n.goal, n.work, n.minutes, n.start), date }));
    setGoalsOpen(false);
    put("added");
    refresh();
    flash(list.length === 1 ? `Added “${list[0].work.text}” at ${fmtTime(list[0].start!)}` : `Added ${list.length} steps`, () => {
      removeGoalTasks(added);
      put(rowState);
      day.setMessage(null);
      refresh();
    });
  };
  const goalRow = ({ offer }: LineItem & { kind: "goal" }) => {
    if (!goalsOpen && rowState === "added")
      return (
        <button onClick={() => setGoalsOpen(true)} className="flex min-h-9 w-full items-center text-left text-xs font-semibold text-bf-muted underline-offset-2 hover:underline">
          {fitting.length} more {fitting.length === 1 ? "goal needs" : "goals need"} time
        </button>
      );
    const last = offer === offered[offered.length - 1];
    return (
      <>
        <GoalRow nudge={offer} more={goalsOpen ? 0 : fitting.length - 1} onMore={() => setGoalsOpen(true)} onAdd={() => addOffers([offer])} />
        {last && (goalsOpen || fitting.length === 1) && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {fitting.length > 1 && (
              <button onClick={() => addOffers(fitting)} className="min-h-10 rounded-[10px] bg-bf-ink px-3.5 text-[13px] font-extrabold text-bf-bg lg:min-h-8">
                Add all {fitting.length}
              </button>
            )}
            <button onClick={() => put("away")} className="min-h-10 rounded-[10px] bg-bf-s2 px-3.5 text-[13px] font-extrabold lg:min-h-8">
              Not today
            </button>
          </div>
        )}
      </>
    );
  };
  const full = new Set(nudges.filter((n) => n.start === null).map((n) => n.goal.id));
  const atNow = items.find((i) => i.kind === "now");
  // Off the line (hour by hour, filtered out, its time cleared) it opens in the window after all.
  const onLine = laptop && !!openTask?.line && view === "line" && items.some((i) => (i.kind === "done" || i.kind === "block" || i.kind === "now") && i.todo?.id === openTask.id);
  const detailsNode = details && (
    <TaskDetails
      key={details.id}
      todo={details}
      date={openedDate}
      look={!laptop ? "sheet" : onLine ? "inline" : "window"}
      onClose={() => setOpenTask(null)}
      onChanged={refresh}
      onFocus={(t) => beginFocus(t, openedDate)}
      onHelp={(t) => help(t, openedDate)}
      onFinish={(t) => {
        if (openedDate === date) return tick(t);
        toggleTodo(t.id, openedDate);
        refresh();
      }}
      onMessage={flash}
      onRemoved={removed}
      onHidden={(t, from, until) =>
        // Undo puts the task back as it was, so it doesn't count as a move.
        flash(`Hidden until ${getRelativeDateLabel(until)}`, () => {
          deleteTodo(t.id, until);
          restoreTodo(t, from);
          day.setMessage(null);
          refresh();
        })
      }
    />
  );
  // Every task ticked: the card stands at now, or on another day above its wrap-up.
  const done = allDone && <AllDone count={todos.length} today={isToday} dayName={getRelativeDateLabel(date)} nextName={getRelativeDateLabel(shiftDate(date, 1)).toLowerCase()} onWrapUp={toWrapUp} onNext={() => day.setDate(shiftDate(date, 1))} />;
  const session = isToday ? focus : null;
  const card =
    atNow?.todo || session ? (
      <CurrentCard todo={atNow?.todo ?? null} end={atNow?.end ?? now} now={now} focus={session} onOpen={open} onFinish={tick} onFocus={(t) => beginFocus(t)} onHelp={(t) => help(t)} onStopFocus={endFocus} onOpenFocus={() => setFocusScreen(true)} />
    ) : (
      isToday && done
    );
  const checkInOpened = checkIn ?? waiting;
  const checkInNode = (
    <CheckIn
      ref={checkInRef}
      date={date}
      now={now}
      log={log}
      onChange={setLog}
      look={laptop ? "columns" : checkInOpened ? "boxes" : "line"}
      onFold={() => setCheckIn(!checkInOpened)}
      onTyping={setTyping}
    />
  );
  const woke = log.wake ? (fromInputTime(log.wake) ?? undefined) : undefined;

  return (
    <div className="mx-auto max-w-2xl pb-44 lg:grid lg:max-w-[1600px] lg:grid-cols-[minmax(0,1fr)_330px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-7 lg:px-7 lg:pb-12 lg:pt-4 xl:grid-cols-[240px_minmax(0,1fr)_330px] xl:grid-rows-none">
      <div className="lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:gap-4 lg:pb-4 xl:sticky xl:top-[4.5rem] xl:max-h-[calc(100vh-4.5rem)] xl:overflow-y-auto">
        {xl && <WeekCalendar date={date} today={today} todos={todos} onPick={day.setDate} />}
        <div className="flex flex-col lg:gap-4 xl:contents">
          <div className="px-3 pb-2 pt-3 lg:order-2 lg:p-0">
            <Habits date={date} log={log} onChange={setLog} laptop={laptop} />
          </div>
          <div className="pl-4 pr-1.5 empty:hidden lg:order-1 lg:p-0">
            <HeadsUp day={day} laptop={laptop} full={full} onAddStep={addStep} onOpenTask={(t, from) => setOpenTask({ id: t.id, date: from, line: from === date && t.start !== undefined })} onOpenEvents={onOpenEvents} />
          </div>
        </div>
      </div>
      <div className="min-w-0 py-1 pl-1 pr-3 lg:col-start-1 lg:row-start-2 lg:p-0 xl:col-start-2 xl:row-start-1">
        {allDay.length > 0 && view === "line" && (
          <ul aria-label="All-day events" className="mb-1 flex flex-wrap gap-1 pl-[84px] lg:pl-[88px]">
            {allDay.map((e, i) => (
              <li key={i} className="rounded-full bg-bf-s2 px-2.5 py-1 font-bfm text-[11px] font-semibold text-bf-muted">
                {e.title}
              </li>
            ))}
          </ul>
        )}
        {view === "hours" ? (
          <div className="flex flex-col gap-3 max-lg:pl-2">
            {checkInNode}
            <MomentStrip day={day} onOpen={onMoment} onWhy={onWhy} onHide={() => redraw((n) => n + 1)} />
            {card}
            <Timeline todos={shown} log={log} habits={habits} date={date} now={isToday ? now : null} actions={schedule} external={shownEvents} offers={offered} onOffer={(n) => addOffers([n])} />
            <WrapUp ref={wrapRef} date={date} log={log} onChange={setLog} />
          </div>
        ) : (
          <DayLine
            items={withOffers(items, offered)}
            goalRow={goalRow}
            ask={<MomentStrip day={day} onOpen={onMoment} onWhy={onWhy} onHide={() => redraw((n) => n + 1)} />}
            todos={todos}
            date={date}
            today={today}
            laptop={laptop}
            streaks={streaks}
            checkIn={{ node: checkInNode, time: woke === undefined ? undefined : clock12(woke), atNow: checkInAtNow }}
            card={card || null}
            details={onLine && details ? { id: details.id, node: detailsNode } : null}
            wrapUp={
              <>
                {!isToday && done && <div className="mb-2">{done}</div>}
                <WrapUp ref={wrapRef} date={date} log={log} open={isToday ? (todayCard(todos, now)?.kind === "wrap" ? todos.filter((t) => !t.completed).length : 0) : 0} onChange={setLog} />
              </>
            }
            actions={rows}
            hold={hold}
            onAdd={schedule.onQuickAdd}
            onPlace={place}
          />
        )}
      </div>
      {/* The right column, the tasks without a time first. On a phone the tray stands on its own. */}
      <aside className="lg:sticky lg:top-[4.5rem] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[calc(100vh-5.5rem)] xl:col-start-3 xl:row-span-1">
        <div className="lg:flex lg:max-h-[calc(100vh-5.5rem)] lg:flex-col lg:gap-4 lg:overflow-y-auto">
          <AnyTime
            count={anytime.length + (filtered ? 0 : bills.length)}
            left={leftCount}
            open={tray && !overLine}
            onOpen={setTray}
            onAdd={toAdd}
            plan={{ can: todos.some(canAutoSchedule), open: panel === "plan", toggle: () => setPanel((p) => (p === "plan" ? null : "plan")) }}
            tools={{
              open: toolsOpen,
              toggle: () => {
                setToolsOpen((o) => !o);
                if (toolsOpen && panel === "templates") setPanel(null);
              },
              panel: (
                <DayTools
                  todos={todos}
                  date={date}
                  reminders={reminders}
                  panel={panel}
                  onPanel={setPanel}
                  chips={toolsOpen}
                  view={view}
                  onView={(v) => {
                    setView(v);
                    setTray(false);
                  }}
                  filter={filter}
                  onFilter={setFilter}
                  onClearDone={() => {
                    const before = todos.filter((t) => t.completed).length;
                    clearCompletedTodos(date);
                    refresh();
                    flash(`Cleared ${before} done ${before === 1 ? "task" : "tasks"}`);
                  }}
                  onApplied={refresh}
                  onMessage={flash}
                />
              ),
            }}
            list={
              <>
                {filtered && !toolsOpen && (
                  <button onClick={() => setFilter(NO_FILTER)} className="min-h-9 self-start text-xs font-bold underline underline-offset-4">
                    Filtered: show all {todos.length} tasks
                  </button>
                )}
                {!filtered && <Bills list={bills} today={today} onChanged={readBills} onMessage={flash} />}
                {!todos.length && !bills.length && <p className="py-2 text-sm text-bf-muted">Nothing planned yet. Add the first task below.</p>}
                {todos.length > 0 && !shown.length ? <NoMatches query={filter.query} onSearch={onSearch} /> : <Tasks todos={anytime} date={date} today={today} actions={rows} hold={hold} laptop={laptop} onReorder={reorder} />}
              </>
            }
            leftover={!laptop && <Leftover day={day} laptop={false} />}
            add={<AddBox date={date} destination={destination} onDestination={setDestination} inputRef={inputRef} onAdded={refresh} onMessage={flash} prefill={shared} onMore={laptop ? onNewTask : undefined} />}
          />
          {laptop && <Leftover day={day} laptop />}
          {laptop && <DayProgress todos={todos} />}
        </div>
      </aside>
      {!onLine && detailsNode}
      {hold.held && (
        <div aria-hidden className="pointer-events-none fixed left-0 top-0 z-[60] max-w-[16rem] truncate rounded-xl bg-bf-ink px-3.5 py-2.5 text-sm font-extrabold text-bf-bg shadow-2xl" style={{ transform: `translate(calc(${hold.held.x}px - 50%), calc(${hold.held.y}px - 130%))` }}>
          {hold.held.todo.text}
        </div>
      )}
      {burst > 0 && <Celebration key={burst} />}
      {helping && <StartHelp todo={helping.todo} onStart={beginHelped} onClose={() => setHelping(null)} />}
      {focus && focusScreen && <FocusScreen session={focus} onClose={() => setFocusScreen(false)} onStop={endFocus} onKeepGoing={() => setFocus(keepFocusing())} onChanged={refresh} />}
    </div>
  );
}
