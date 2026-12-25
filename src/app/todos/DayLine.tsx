"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_DURATION, type Todo } from "@/lib/todos/todos";
import { DAY_END, gapSlots, gapStart, type LineItem } from "@/lib/todos/plannerToday";
import { tagColor } from "@/lib/todos/plannerSettings";
import type { Hold } from "./gestures";
import { Icon } from "./Icon";
import { transitionName } from "./motion";
import { clock12, fmtDuration, fmtTime } from "./planner";
import { QuickAdd } from "./Schedule";
import { Markers, TickBox, useRowMoves, useTick, type RowActions } from "./Tasks";
import { DayProgress, NowLine } from "./CurrentCard";

// Where a line's time and mark stand on a laptop, level with the first line of what's there.
const LEVEL = { open: "lg:pt-[18px]", done: "lg:pt-[10px]", water: "lg:pt-[10px]", gap: "lg:pt-1.5", free: "", dotted: "", none: "" };
const MARK = { open: "lg:top-[18px]", done: "lg:top-[10px]", water: "lg:top-[10px]", gap: "lg:top-1.5", free: "", dotted: "", none: "" };

// One line of the timeline: the time, the rail with its mark (a drop for "water"), and what's there. "gap" is a laptop's thin line of free time.
export function Node({ time, kind = "open", anchor, children }: { time?: string; kind?: "open" | "done" | "water" | "free" | "gap" | "dotted" | "none"; anchor?: boolean; children: ReactNode }) {
  return (
    <li data-now-anchor={anchor || undefined} className="flex items-stretch">
      <span className={`w-[50px] shrink-0 pt-[13px] text-right font-bfm text-xs font-bold leading-[18px] tabular-nums lg:w-[54px] ${LEVEL[kind]} ${kind === "open" ? "" : "text-bf-muted"}`}>{time}</span>
      <span aria-hidden className="relative w-[34px] shrink-0">
        {kind === "dotted" ? <span className="absolute inset-y-0 left-4 border-l-2 border-dotted border-bf-muted" /> : <span className="absolute inset-y-0 left-4 w-0.5 bg-bf-line" />}
        {kind !== "dotted" && kind !== "none" && (
          <span className={`absolute inset-x-0 top-[13px] grid h-[18px] place-items-center ${MARK[kind]}`}>
            {kind === "done" || kind === "water" ? (
              <span className={`grid h-[18px] w-[18px] place-items-center rounded-full text-[11px] lg:h-4 lg:w-4 ${kind === "done" ? "bg-bf-muted text-bf-bg" : "bg-bf-water text-bf-water-ink"}`}>
                <Icon name={kind === "done" ? "check" : "drop"} />
              </span>
            ) : (
              <span className={kind === "free" || kind === "gap" ? "h-2 w-2 rounded-full bg-bf-line" : "h-[18px] w-[18px] rounded-full border-[3px] border-bf-ink bg-bf-bg lg:h-3.5 lg:w-3.5"} />
            )}
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1 py-1 lg:py-[3px]">{children}</div>
    </li>
  );
}

// A finished task: the time it was ticked, its name struck through, and its tick to undo it.
function DoneRow({ todo, at, streak, actions }: { todo: Todo; at: number | null; streak?: number; actions: RowActions }) {
  const tick = useTick(todo, actions.onTick);
  return (
    <Node time={at === null ? undefined : clock12(at)} kind="done">
      <div data-task={todo.id} style={{ viewTransitionName: transitionName(todo.id) }} className="group -mt-1 flex min-h-11 items-center gap-1 text-bf-muted lg:mt-0 lg:min-h-8">
        <button onClick={() => actions.onOpen(todo)} aria-label={`Open “${todo.text}”`} className="min-h-11 min-w-0 flex-1 break-words text-left text-sm font-semibold line-through lg:min-h-8 lg:text-[13px]">
          {todo.text}
        </button>
        {!!streak && (
          <span className="inline-flex shrink-0 items-center gap-0.5 font-bfm text-[11px]">
            <Icon name="flame" className="text-orange-500" />
            {streak}
          </span>
        )}
        <span className="lg:-my-2 lg:opacity-0 lg:focus-within:opacity-100 lg:group-hover:opacity-100">
          <TickBox todo={todo} state={tick} size={20} />
        </span>
      </div>
    </Node>
  );
}

// A finished habit, where it was done. It is undone where it's ticked, in Habits.
function HabitRow({ habit }: { habit: LineItem & { kind: "habit" } }) {
  return (
    <Node time={clock12(habit.at)} kind="done">
      <div data-habit={habit.key} className="-mt-1 flex min-h-11 items-center gap-2 text-bf-muted lg:mt-0 lg:min-h-8">
        <span className="min-w-0 break-words text-sm font-semibold line-through lg:text-[13px]">{habit.label}</span>
        <span className="shrink-0 font-bfm text-[11px]">{habit.note ?? "Habit"}</span>
      </div>
    </Node>
  );
}

// Water drunk: one drink, or several with nothing else between them. It is changed in the check-in.
function WaterRow({ water: w }: { water: LineItem & { kind: "water" } }) {
  return (
    <Node time={clock12(w.at)} kind="water">
      <div className="-mt-1 flex min-h-11 items-center gap-2 text-bf-muted lg:mt-0 lg:min-h-8">
        <span className="text-sm font-semibold lg:text-[13px]">Water</span>
        <span className="font-bfm text-[11px]">
          {w.ml.toLocaleString("en-IN")} ml{w.drinks > 1 ? ` · ${w.drinks} drinks${w.until > w.at ? ` until ${fmtTime(w.until)}` : ""}` : ""}
        </span>
      </div>
    </Node>
  );
}

// A block to come (or one that came and went unticked): a bar in its tag's colour, its name and small line, and its tick.
function Block({ todo, date, today, streak, actions, hold, laptop }: { todo: Todo; date: string; today: string; streak?: number; actions: RowActions; hold: Hold; laptop: boolean }) {
  const moves = useRowMoves(todo, actions, hold, laptop);
  const tick = useTick(todo, actions.onTick);
  return (
    <Node time={clock12(todo.start!)}>
      <div
        {...moves.props}
        data-block={todo.id}
        style={{ viewTransitionName: transitionName(todo.id), ...(moves.dx ? { transform: `translateX(${moves.dx}px)` } : {}) }}
        className={`relative flex min-h-[62px] touch-pan-y select-none items-center gap-1 overflow-hidden rounded-[14px] bg-bf-s1 pr-1 lg:min-h-12 lg:rounded-xl [-webkit-touch-callout:none] ${moves.dx ? "z-10 shadow-lg" : "transition"} ${hold.held?.todo.id === todo.id ? "opacity-40" : ""} ${moves.ring}`}
      >
        <span aria-hidden className="w-2.5 shrink-0 self-stretch lg:w-[7px]" style={{ background: tagColor(todo.tag ?? "") }} />
        <button onClick={moves.open} aria-label={`Open “${todo.text}”`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-[3px] self-stretch p-2 text-left lg:flex-row lg:flex-wrap lg:content-center lg:items-center lg:justify-start lg:gap-x-3 lg:gap-y-0.5 lg:px-3 lg:py-1">
          <span className={`break-words text-base font-extrabold leading-tight transition-opacity lg:text-[15px] lg:leading-tight ${tick.ticking ? "opacity-60" : ""}`}>
            <span className="bf-strike" data-done={tick.done || undefined}>
              {todo.text}
            </span>
          </span>
          <Markers todo={todo} date={date} today={today} streak={streak} lead />
        </button>
        <button data-noswipe onClick={() => actions.onFocus(todo)} aria-label={`Focus on “${todo.text}”`} className="hidden h-11 w-11 shrink-0 place-items-center text-[15px] lg:grid">
          <Icon name="play" />
        </button>
        <TickBox todo={todo} state={tick} />
      </div>
    </Node>
  );
}

const gapLabel = (g: LineItem & { kind: "gap" }) => {
  if (g.to === DAY_END) return g.from >= 17 * 60 ? "Evening free" : g.first ? "Free for the rest of the day" : `Free from ${clock12(g.from)}`;
  return g.first ? `Free until ${clock12(g.to)}` : `${fmtDuration(g.to - g.from)} free`;
};

// Free time. A tap opens a box to type what goes there. While a task is being dragged it opens into times to drop it on.
function Gap({ gap, laptop, dragging, over, onAdd, onPlace }: { gap: LineItem & { kind: "gap" }; laptop: boolean; dragging: boolean; over: number | null; onAdd: (start: number, text: string) => void; onPlace: (id: string, start: number) => void }) {
  const [adding, setAdding] = useState(false);
  const [near, setNear] = useState<number | null>(null);
  const start = gapStart(gap.from, gap.to);
  const label = gapLabel(gap);
  if (dragging)
    return (
      <>
        {gapSlots(gap.from, gap.to).map((t) => (
          <Node key={t} time={clock12(t)} kind="free">
            <div
              data-slot-time={t}
              onDragOver={(e) => {
                e.preventDefault();
                setNear(t);
              }}
              onDragLeave={() => setNear(null)}
              onDrop={(e) => {
                e.preventDefault();
                setNear(null);
                const id = e.dataTransfer.getData("text/todo-id");
                if (id) onPlace(id, t);
              }}
              className={`flex min-h-9 items-center rounded-xl border-2 px-3 text-[13px] font-bold ${over === t || near === t ? "border-bf-ink bg-gold text-bf-ontag" : "border-dashed border-bf-line text-bf-muted"}`}
            >
              {fmtTime(t)}
            </div>
          </Node>
        ))}
      </>
    );
  return (
    <Node time={laptop && !gap.first ? clock12(gap.from) : undefined} kind={laptop ? (gap.first ? "none" : "gap") : "dotted"}>
      {adding ? (
        <QuickAdd
          start={start}
          onDone={(text) => {
            setAdding(false);
            if (text?.trim()) onAdd(start, text.trim());
          }}
        />
      ) : (
        <button onClick={() => setAdding(true)} aria-label={`${label}, add a task here`} className="-my-1 flex min-h-9 w-full items-center gap-1.5 text-left text-xs font-medium text-bf-muted hover:text-bf-ink lg:my-0 lg:min-h-6 lg:font-semibold">
          <Icon name="plus" className="max-lg:hidden" />
          {label}
        </button>
      )}
    </Node>
  );
}

// The day from top to bottom on one line: the check-in, what's done, the time now with the block under way, what's next
// with the free time between, and the wrap-up. The items and their order come from dayLine() (lib/todos/plannerToday.ts).
// On a phone the finished tasks and habits, and water, fold into "n done"; a laptop lists them. `card` is the block or task at now.
export function DayLine({
  items,
  todos,
  date,
  today,
  laptop,
  streaks,
  checkIn,
  card,
  ask,
  details,
  wrapUp,
  actions,
  hold,
  onAdd,
  onPlace,
  goalRow,
}: {
  items: LineItem[];
  todos: Todo[];
  date: string;
  today: string;
  laptop: boolean;
  streaks: Map<string, number>;
  checkIn: { node: ReactNode; time?: string; atNow: boolean };
  card: ReactNode; // the card at now, or what stands there when nothing is under way
  ask: ReactNode; // what the planner asks at now (MomentStrip), often nothing
  details: { id: string; node: ReactNode } | null; // a laptop's open task, shown in its place (under the card for the one at now)
  wrapUp: ReactNode;
  actions: RowActions;
  hold: Hold;
  onAdd: (start: number, text: string) => void;
  onPlace: (id: string, start: number) => void;
  goalRow: (item: LineItem & { kind: "goal" }) => ReactNode; // a goal's offer
}) {
  const [doneOpen, setDoneOpen] = useState(false);
  useEffect(() => setDoneOpen(false), [date]);
  // A laptop's own drag, from a row in the Any time list or a block here. The free time opens up a moment after it starts:
  // changing the page inside dragstart itself would end the drag.
  const [dragged, setDragged] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const begin = (e: DragEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-task]")) timer = setTimeout(() => setDragged(true), 0);
    };
    const end = () => {
      clearTimeout(timer);
      setDragged(false);
    };
    document.addEventListener("dragstart", begin);
    document.addEventListener("dragend", end);
    document.addEventListener("drop", end);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("dragstart", begin);
      document.removeEventListener("dragend", end);
      document.removeEventListener("drop", end);
    };
  }, []);
  const dragging = dragged || (!!hold.held && !hold.held.inTray);

  const isDone = (i: LineItem) => i.kind === "done" || i.kind === "habit" || i.kind === "water";
  const done = items.filter(isDone);
  const count = done.filter((i) => i.kind !== "water").length; // water folds with them, but isn't something done
  const fold = !laptop && done.length > 0;
  const nowAt = items.findIndex((i) => i.kind === "now");
  // A phone opens with the "n done" line under its header, unless blocks that came and went stand between it and now.
  const anchorFold = fold && nowAt >= 0 && !items.slice(0, nowAt).some((i) => !isDone(i));

  const line = (i: LineItem) => {
    if (details && (i.kind === "done" || i.kind === "block") && i.todo.id === details.id)
      return (
        <Node key={i.key} time={i.todo.start === undefined ? undefined : clock12(i.todo.start)}>
          {details.node}
        </Node>
      );
    if (i.kind === "done") return <DoneRow key={i.key} todo={i.todo} at={i.at} streak={streaks.get(i.todo.id)} actions={actions} />;
    if (i.kind === "habit") return <HabitRow key={i.key} habit={i} />;
    if (i.kind === "water") return <WaterRow key={i.key} water={i} />;
    if (i.kind === "block") return <Block key={i.key} todo={i.todo} date={date} today={today} streak={streaks.get(i.key)} actions={actions} hold={hold} laptop={laptop} />;
    if (i.kind === "gap") return <Gap key={i.key} gap={i} laptop={laptop} dragging={dragging} over={hold.held?.at ?? null} onAdd={onAdd} onPlace={onPlace} />;
    if (i.kind === "goal")
      return (
        <Node key={i.key} time={clock12(i.at)} kind="free">
          {goalRow(i)}
        </Node>
      );
    if (i.kind === "event")
      return (
        <Node key={i.key} time={clock12(Math.round(i.at))} kind="free">
          <div data-testid="calendar-event" className="flex min-h-11 flex-col justify-center rounded-[14px] border border-dashed border-bf-muted/60 bg-bf-muted/10 px-3 py-1.5 text-bf-muted">
            <span className="break-words text-sm font-bold">{i.title}</span>
            <span className="font-bfm text-[11px]">Calendar · {fmtDuration(Math.round(i.end - i.at))}</span>
          </div>
        </Node>
      );
    const asked = <li className="pl-2 empty:hidden lg:pl-0">{ask}</li>;
    const check = checkIn.atNow && <Node key="check-in">{checkIn.node}</Node>;
    if (i.todo)
      return (
        <Fragment key={i.key}>
          <Node time={i.todo.start === undefined ? undefined : clock12(i.todo.start)} anchor={!anchorFold}>
            {card}
          </Node>
          {details?.id === i.todo.id && <Node kind="none">{details.node}</Node>}
          {asked}
          {check}
        </Fragment>
      );
    return (
      <Fragment key={i.key}>
        <li data-now-anchor={!anchorFold || undefined}>
          <NowLine now={i.at} />
        </li>
        {asked}
        {card && <Node kind="none">{card}</Node>}
        {check}
      </Fragment>
    );
  };

  return (
    <ol aria-label="Timeline">
      {!checkIn.atNow && (
        <Node time={checkIn.time}>
          {laptop && <h2 className="sr-only">{checkIn.time ? "Woke up · check-in" : "Check-in"}</h2>}
          {checkIn.node}
        </Node>
      )}
      {fold && (
        <Node kind="done" anchor={anchorFold}>
          <button onClick={() => setDoneOpen((o) => !o)} aria-expanded={doneOpen} className="-mt-1 flex min-h-11 w-full items-center gap-1.5 text-left text-sm font-bold text-bf-muted">
            {count ? `${count} done` : "Water"}
            <Icon name={doneOpen ? "chevronUp" : "chevronDown"} className="text-base" />
          </button>
          {doneOpen && (
            <div className="pb-2">
              <DayProgress todos={todos} />
            </div>
          )}
        </Node>
      )}
      {fold && doneOpen && done.map(line)}
      {items.filter((i) => !fold || !isDone(i)).map(line)}
      <Node time="Night">{wrapUp}</Node>
    </ol>
  );
}
