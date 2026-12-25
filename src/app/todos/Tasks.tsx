"use client";

import { useMemo, useState, type ReactNode } from "react";
import { DEFAULT_DURATION, getDailyStreak, leaveAt, postponeCount, SLIPPING_AFTER, sortTodos, type Todo } from "@/lib/todos/todos";
import { loadGoals, tagColor, tagLabel } from "@/lib/todos/plannerSettings";
import { daysUntil } from "./Deadlines";
import { SWIPE, justMoved, useSwipe, type Hold } from "./gestures";
import { fmtDuration, fmtTime, formatShortDate } from "./planner";
import { Icon } from "./Icon";
import { motionOK, transitionName, withTransition } from "./motion";
import { useListReorder, type ListReorder } from "./useListReorder";

// A task's small line: its tag and length (`lead`, for a block on the timeline), then whatever else it has.
export function Markers({ todo, date, today, streak, lead }: { todo: Todo; date: string; today: string; streak?: number; lead?: boolean }) {
  const goal = todo.goalId ? loadGoals().find((g) => g.id === todo.goalId) : undefined;
  const checked = todo.subtasks?.filter((s) => s.done).length ?? 0;
  const lateDue = todo.due && !todo.completed && (daysUntil(todo.due, today) < 0 || date > todo.due);
  const parts: ReactNode[] = [];
  if (lead) parts.push(<span key="lead">{[todo.tag && tagLabel(todo.tag), fmtDuration(todo.duration ?? DEFAULT_DURATION)].filter(Boolean).join(" · ")}</span>);
  if (todo.travel && todo.start !== undefined && !todo.completed) parts.push(<strong key="leave" className="text-bf-ink">leave by {fmtTime(leaveAt(todo))}</strong>);
  if (todo.hideUntil === date && !todo.completed) parts.push(<span key="back">back {date === today ? "today" : "on this day"}</span>);
  if (todo.priority)
    parts.push(
      <span key="priority" className={todo.priority === "high" ? "text-bf-late" : ""}>
        <Icon name="flag" />
        {todo.priority === "high" ? "High" : todo.priority === "medium" ? "Medium" : "Low"}
      </span>
    );
  if (streak)
    parts.push(
      <span key="streak">
        <Icon name="flame" className="text-orange-500" />
        {streak}
      </span>
    );
  if (todo.due)
    parts.push(
      <span key="due" className={lateDue ? "text-bf-late" : ""}>
        <Icon name="due" />
        {todo.due === today ? "due today" : `due ${formatShortDate(todo.due)}`}
      </span>
    );
  if (goal)
    parts.push(
      <span key="goal">
        <Icon name="target" />
        {goal.name}
      </span>
    );
  if (todo.subtasks?.length)
    parts.push(
      <span key="steps">
        <Icon name="checklist" />
        {checked}/{todo.subtasks.length}
      </span>
    );
  if (todo.media?.length)
    parts.push(
      <span key="media" aria-label={`${todo.media.length} attachment${todo.media.length === 1 ? "" : "s"}`}>
        <Icon name="clip" />
        {todo.media.length}
      </span>
    );
  if (!parts.length) return null;
  return <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-bfm text-[11px] text-bf-muted [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1">{parts}</span>;
}

export type RowActions = {
  onTick: (t: Todo) => void;
  onFocus: (t: Todo) => void;
  onHelp: (t: Todo) => void; // Help me start
  onOpen: (t: Todo) => void;
  onSwipeDone: (t: Todo) => void;
  onSwipeTomorrow: (t: Todo) => void;
};

const TICK_MS = 380; // how long a ticked row stays to show its check before it moves to the done ones

// Ticked a moment ago: the check draws in and the line runs through the text, then the row leaves for the done ones.
export function useTick(todo: Todo, onTick: (t: Todo) => void) {
  const [ticking, setTicking] = useState(false);
  const tick = () => {
    if (todo.completed || !motionOK()) return onTick(todo);
    if (ticking) return;
    setTicking(true);
    setTimeout(() => withTransition(() => onTick(todo)), TICK_MS);
  };
  return { ticking, tick, done: todo.completed || ticking };
}

export function TickBox({ todo, state, size = 24 }: { todo: Todo; state: ReturnType<typeof useTick>; size?: number }) {
  return (
    <button data-noswipe onClick={state.tick} aria-label={todo.completed ? `Mark “${todo.text}” not done` : `Mark “${todo.text}” done`} aria-pressed={todo.completed} data-ticking={state.ticking || undefined} className="grid h-11 w-11 shrink-0 place-items-center lg:h-10 lg:w-10">
      <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} className={`rounded-lg border-2 p-0.5 transition-colors duration-200 ${state.done ? "border-bf-ink bg-bf-ink text-bf-bg" : "border-bf-muted text-transparent"}`} fill="none" stroke="currentColor" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" pathLength={1} className="bf-check" />
      </svg>
    </button>
  );
}

// A row's (or a block's) moves: swipe right to finish and left for tomorrow, hold and drag, and the browser's drag on a laptop.
export function useRowMoves(todo: Todo, actions: RowActions, hold: Hold, laptop: boolean) {
  const swipe = useSwipe(
    () => !todo.completed && actions.onSwipeDone(todo),
    () => actions.onSwipeTomorrow(todo)
  );
  return {
    dx: swipe.dx,
    ring: swipe.dx > SWIPE ? "ring-2 ring-emerald-500" : swipe.dx < -SWIPE ? "ring-2 ring-sky-500" : "",
    props: {
      "data-task": todo.id,
      onPointerDown: (e: React.PointerEvent) => {
        swipe.start(e);
        hold.start(e, todo);
      },
      // Only on a laptop: on a phone the browser's own long-press drag would take over the hold.
      draggable: laptop && !todo.completed,
      onDragStart: (e: React.DragEvent) => e.dataTransfer.setData("text/todo-id", todo.id),
    },
    open: () => !justMoved() && actions.onOpen(todo),
  };
}

function Row({ todo, date, today, streak, reorder, actions, hold, laptop, onMoveBy }: { todo: Todo; date: string; today: string; streak?: number; reorder: ListReorder; actions: RowActions; hold: Hold; laptop: boolean; onMoveBy: (t: Todo, by: -1 | 1) => void }) {
  const moves = useRowMoves(todo, actions, hold, laptop);
  const tick = useTick(todo, actions.onTick);
  const lifted = reorder.drag?.id === todo.id;
  const helps = date === today && postponeCount(todo) >= SLIPPING_AFTER; // Start 10 min stands in for the focus button
  const shift = lifted ? reorder.drag!.dy : 0;
  return (
    <li
      {...moves.props}
      data-reorder-id={todo.id}
      style={{ viewTransitionName: transitionName(todo.id), ...(moves.dx || shift ? { transform: `translate(${moves.dx}px, ${shift}px)` } : {}) }}
      className={`group relative flex min-h-[46px] touch-pan-y select-none items-center gap-1 rounded-xl bg-bf-s2 pl-3 [-webkit-touch-callout:none] lg:min-h-10 lg:rounded-[10px] ${moves.dx || lifted ? "z-10 shadow-lg" : "transition"} ${hold.held?.todo.id === todo.id ? "opacity-40" : ""} ${moves.ring}`}
    >
      <span aria-hidden title={todo.tag && tagLabel(todo.tag)} className="h-2 w-2 shrink-0 rounded-full" style={{ background: tagColor(todo.tag ?? "") }} />
      <button onClick={moves.open} aria-label={`Open “${todo.text}”`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5 py-1.5 pl-1.5 text-left lg:min-h-10 lg:py-1">
        <span className={`break-words text-[15px] font-bold leading-tight transition-opacity lg:text-sm lg:leading-tight ${tick.ticking ? "opacity-60" : ""}`}>
          <span className="bf-strike" data-done={tick.done || undefined}>
            {todo.text}
          </span>
        </span>
        <Markers todo={todo} date={date} today={today} streak={streak} />
      </button>
      {helps && (
        <button data-noswipe onClick={() => actions.onHelp(todo)} aria-label={`Help me start “${todo.text}”`} className="ml-1 min-h-9 shrink-0 rounded-lg bg-gold px-2.5 text-xs font-extrabold text-bf-ontag lg:min-h-7">
          Start 10 min
        </button>
      )}
      {/* On a laptop these come up on the row being pointed at; a phone holds the row to drag it and starts focus from its details. */}
      <span className="flex shrink-0 items-center opacity-0 focus-within:opacity-100 group-hover:opacity-100 max-lg:hidden">
        {!helps && (
          <button data-noswipe onClick={() => actions.onFocus(todo)} aria-label={`Focus on “${todo.text}”`} className="grid h-9 w-8 place-items-center text-[13px]">
            <Icon name="play" />
          </button>
        )}
        <button
          data-noswipe
          aria-label={`Drag to reorder ${todo.text}`}
          title="Drag to reorder (or use ↑ ↓ on the keyboard)"
          onPointerDown={(e) => {
            e.stopPropagation();
            reorder.start(e, todo.id);
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            onMoveBy(todo, e.key === "ArrowUp" ? -1 : 1);
          }}
          className={`h-9 w-6 touch-none text-bf-muted ${lifted ? "cursor-grabbing" : "cursor-grab"}`}
        >
          <Icon name="grip" className="text-base" />
        </button>
      </span>
      <TickBox todo={todo} state={tick} size={20} />
    </li>
  );
}

const DropLine = () => <li aria-hidden data-testid="drop-line" className="-my-0.5 h-1 rounded-full bg-gold" />;

// Each repeating task's run of days (or weeks), by task id.
export const useStreaks = (todos: Todo[], date: string) => useMemo(() => new Map(todos.filter((t) => t.dailyId).map((t) => [t.id, getDailyStreak(t.dailyId!, date)])), [todos, date]);

// The Any time list: the day's unfinished tasks without a time, in their order. The rest of the day is on the timeline.
export function Tasks({ todos, date, today, actions, hold, laptop, onReorder }: { todos: Todo[]; date: string; today: string; actions: RowActions; hold: Hold; laptop: boolean; onReorder: (id: string, before: string | null) => void }) {
  const reorder = useListReorder(onReorder);
  const streaks = useStreaks(todos, date);
  const rows = sortTodos(todos);
  const before = reorder.drag ? reorder.drag.before : hold.held?.inTray ? hold.held.before : undefined;
  const moveBy = (t: Todo, delta: -1 | 1) => {
    const at = rows.indexOf(t);
    if (at + delta < 0 || at + delta >= rows.length) return;
    onReorder(t.id, delta < 0 ? rows[at - 1].id : (rows[at + 2]?.id ?? null));
  };
  if (!rows.length) return null;
  return (
    <div ref={reorder.listRef}>
      <ul aria-label="Tasks" className="flex flex-col gap-1.5">
        {rows.flatMap((t) => {
          const row = <Row key={t.id} todo={t} date={date} today={today} streak={streaks.get(t.id)} reorder={reorder} actions={actions} hold={hold} laptop={laptop} onMoveBy={moveBy} />;
          return before === t.id ? [<DropLine key="drop" />, row] : [row];
        })}
        {before === null && <DropLine />}
      </ul>
    </div>
  );
}
