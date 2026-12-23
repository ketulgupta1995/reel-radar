"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { DEFAULT_DURATION, type Todo } from "@/lib/todos";
import { DAY_END, gapSlots, gapStart, type LineItem } from "@/lib/plannerToday";
import { tagColor } from "@/lib/plannerSettings";
import type { Hold } from "./gestures";
import { Icon } from "./Icon";
import { transitionName } from "./motion";
import { clock12, fmtDuration, fmtTime } from "./planner";
import { QuickAdd } from "./Schedule";
import { Markers, TickBox, useRowMoves, useTick, type RowActions } from "./Tasks";
import { DayProgress, NowLine } from "./CurrentCard";

// One line of the timeline: the time, the rail with its mark, and what's there.
export function Node({ time, kind = "open", anchor, children }: { time?: string; kind?: "open" | "done" | "free" | "dotted" | "none"; anchor?: boolean; children: ReactNode }) {
  return (
    <li data-now-anchor={anchor || undefined} className="flex items-stretch">
      <span className={`w-[50px] shrink-0 pt-[13px] text-right font-bfm text-xs font-bold leading-[18px] tabular-nums lg:w-[72px] lg:text-[13px] ${kind === "open" ? "" : "text-bf-muted"}`}>{time}</span>
      <span aria-hidden className="relative w-[34px] shrink-0">
        {kind === "dotted" ? <span className="absolute inset-y-0 left-4 border-l-2 border-dotted border-bf-muted" /> : <span className="absolute inset-y-0 left-4 w-0.5 bg-bf-line" />}
        {kind !== "dotted" && kind !== "none" && (
          <span className="absolute inset-x-0 top-[13px] grid h-[18px] place-items-center">
            {kind === "done" ? (
              <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-bf-muted text-[11px] text-bf-bg">
                <Icon name="check" />
              </span>
            ) : (
              <span className={kind === "free" ? "h-2 w-2 rounded-full bg-bf-line" : "h-[18px] w-[18px] rounded-full border-[3px] border-bf-ink bg-bf-bg"} />
            )}
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1 py-1">{children}</div>
    </li>
  );
}

// A finished task: the time it was ticked, its name struck through, and its tick to undo it.
function DoneRow({ todo, at, streak, actions }: { todo: Todo; at: number | null; streak?: number; actions: RowActions }) {
  const tick = useTick(todo, actions.onTick);
  return (
    <Node time={at === null ? undefined : clock12(at)} kind="done">
      <div data-task={todo.id} style={{ viewTransitionName: transitionName(todo.id) }} className="group -mt-1 flex min-h-11 items-center gap-1 text-bf-muted">
        <button onClick={() => actions.onOpen(todo)} aria-label={`Open “${todo.text}”`} className="min-h-11 min-w-0 flex-1 break-words text-left text-sm font-semibold line-through">
          {todo.text}
        </button>
        {!!streak && (
          <span className="inline-flex shrink-0 items-center gap-0.5 font-bfm text-[11px]">
            <Icon name="flame" className="text-orange-500" />
            {streak}
          </span>
        )}
        <span className="lg:opacity-0 lg:focus-within:opacity-100 lg:group-hover:opacity-100">
          <TickBox todo={todo} state={tick} size={20} />
        </span>
      </div>
    </Node>
  );
}

// A block to come (or one that came and went unticked): a bar in its tag's colour, its name and small line, and its tick.
function Block({ todo, date, today, streak, actions, hold, laptop }: { todo: Todo; date: string; today: string; streak?: number; actions: RowActions; hold: Hold; laptop: boolean }) {
  const moves = useRowMoves(todo, actions, hold, laptop);
  const tick = useTick(todo, actions.onTick);
  // A laptop's block is a little taller the longer it is.
  const height = laptop ? Math.min(120, Math.round(46 + (todo.duration ?? DEFAULT_DURATION) / 2)) : 62;
  return (
    <Node time={clock12(todo.start!)}>
      <div
        {...moves.props}
        data-block={todo.id}
        style={{ minHeight: Math.max(62, height), viewTransitionName: transitionName(todo.id), ...(moves.dx ? { transform: `translateX(${moves.dx}px)` } : {}) }}
        className={`relative flex touch-pan-y select-none items-center gap-1 overflow-hidden rounded-[14px] bg-bf-s1 pr-1 [-webkit-touch-callout:none] ${moves.dx ? "z-10 shadow-lg" : "transition"} ${hold.held?.todo.id === todo.id ? "opacity-40" : ""} ${moves.ring}`}
      >
        <span aria-hidden className="w-2.5 shrink-0 self-stretch" style={{ background: tagColor(todo.tag ?? "") }} />
        <button onClick={moves.open} aria-label={`Open “${todo.text}”`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-[3px] self-stretch p-2 text-left lg:gap-1 lg:px-3">
          <span className={`break-words text-base font-extrabold leading-tight transition-opacity lg:text-lg lg:leading-tight ${tick.ticking ? "opacity-60" : ""}`}>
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
    <Node time={laptop && !gap.first ? clock12(gap.from) : undefined} kind={laptop ? (gap.first ? "none" : "free") : "dotted"}>
      {adding ? (
        <QuickAdd
          start={start}
          onDone={(text) => {
            setAdding(false);
            if (text?.trim()) onAdd(start, text.trim());
          }}
        />
      ) : (
        <button onClick={() => setAdding(true)} aria-label={`${label}, add a task here`} className="-my-1 flex min-h-9 w-full items-center gap-1.5 text-left text-xs font-medium text-bf-muted hover:text-bf-ink lg:my-0 lg:text-[13px] lg:font-semibold">
          <Icon name="plus" className="max-lg:hidden" />
          {label}
        </button>
      )}
    </Node>
  );
}

// The day from top to bottom on one line: the check-in, what's done, the time now with the block under way, what's next
// with the free time between, and the wrap-up. The items and their order come from dayLine() (lib/plannerToday.ts).
// On a phone the finished tasks fold into "n done"; a laptop lists them. `card` is the block or task at now.
export function DayLine({
  items,
  todos,
  date,
  today,
  laptop,
  streaks,
  checkIn,
  card,
  wrapUp,
  actions,
  hold,
  onAdd,
  onPlace,
}: {
  items: LineItem[];
  todos: Todo[];
  date: string;
  today: string;
  laptop: boolean;
  streaks: Map<string, number>;
  checkIn: { node: ReactNode; time?: string; atNow: boolean };
  card: ReactNode; // the card at now, or what stands there when nothing is under way
  wrapUp: ReactNode;
  actions: RowActions;
  hold: Hold;
  onAdd: (start: number, text: string) => void;
  onPlace: (id: string, start: number) => void;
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

  const done = items.filter((i): i is LineItem & { kind: "done" } => i.kind === "done");
  const fold = !laptop && done.length > 0;
  const nowAt = items.findIndex((i) => i.kind === "now");
  // A phone opens with the "n done" line under its header, unless blocks that came and went stand between it and now.
  const anchorFold = fold && nowAt >= 0 && !items.slice(0, nowAt).some((i) => i.kind !== "done");

  const line = (i: LineItem) => {
    if (i.kind === "done") return <DoneRow key={i.key} todo={i.todo} at={i.at} streak={streaks.get(i.todo.id)} actions={actions} />;
    if (i.kind === "block") return <Block key={i.key} todo={i.todo} date={date} today={today} streak={streaks.get(i.key)} actions={actions} hold={hold} laptop={laptop} />;
    if (i.kind === "gap") return <Gap key={i.key} gap={i} laptop={laptop} dragging={dragging} over={hold.held?.at ?? null} onAdd={onAdd} onPlace={onPlace} />;
    if (i.kind === "event")
      return (
        <Node key={i.key} time={clock12(Math.round(i.at))} kind="free">
          <div data-testid="calendar-event" className="flex min-h-11 flex-col justify-center rounded-[14px] border border-dashed border-bf-muted/60 bg-bf-muted/10 px-3 py-1.5 text-bf-muted">
            <span className="break-words text-sm font-bold">{i.title}</span>
            <span className="font-bfm text-[11px]">Calendar · {fmtDuration(Math.round(i.end - i.at))}</span>
          </div>
        </Node>
      );
    const check = checkIn.atNow && <Node key="check-in">{checkIn.node}</Node>;
    if (i.todo)
      return (
        <Fragment key={i.key}>
          <Node time={i.todo.start === undefined ? undefined : clock12(i.todo.start)} anchor={!anchorFold}>
            {card}
          </Node>
          {check}
        </Fragment>
      );
    return (
      <Fragment key={i.key}>
        <li data-now-anchor={!anchorFold || undefined}>
          <NowLine now={i.at} />
        </li>
        {card && <Node kind="none">{card}</Node>}
        {check}
      </Fragment>
    );
  };

  return (
    <ol aria-label="Timeline">
      {!checkIn.atNow && (
        <Node time={checkIn.time}>
          {laptop && <h2 className="pb-2 pt-1.5 text-base font-extrabold">{checkIn.time ? "Woke up · check-in" : "Check-in"}</h2>}
          {checkIn.node}
        </Node>
      )}
      {fold && (
        <Node kind="done" anchor={anchorFold}>
          <button onClick={() => setDoneOpen((o) => !o)} aria-expanded={doneOpen} className="-mt-1 flex min-h-11 w-full items-center gap-1.5 text-left text-sm font-bold text-bf-muted">
            {done.length} done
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
      {items.filter((i) => !fold || i.kind !== "done").map(line)}
      <Node time="Night">{wrapUp}</Node>
    </ol>
  );
}
