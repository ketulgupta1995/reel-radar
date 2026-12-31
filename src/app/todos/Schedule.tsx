"use client";

import { useEffect, useRef, useState } from "react";
import { goalArea } from "@/lib/todos/goals";
import type { PlacedNudge } from "@/lib/todos/goalWork";
import { DEFAULT_DURATION, type Todo } from "@/lib/todos/todos";
import type { HabitDone } from "@/lib/todos/plannerHabits";
import { hhmm, laneMarks, timelineFrom, type DayMark } from "@/lib/todos/plannerToday";
import { tagColor } from "@/lib/todos/plannerSettings";
import type { CalEvent } from "@/lib/todos/calendarIcs";
import type { DayLog } from "@/lib/todos/todos";
import { HOUR_PX, LAPTOP_HOUR_PX, SNAP, fmtDuration, fmtTime, layoutBlocks, snap, useBlockResize, useLaptop } from "./planner";
import { Icon } from "./Icon";

export type ScheduleActions = {
  onOpen: (t: Todo) => void;
  onTick: (t: Todo) => void;
  onPlace: (id: string, start: number) => void; // a block dropped at a time, or a task dropped onto the schedule
  onLength: (t: Todo, duration: number) => void;
  onQuickAdd: (start: number, text: string) => void;
};

const TONES: Record<DayMark["tone"], string> = {
  emerald: "bg-emerald-500/20 text-emerald-800 ring-emerald-600/40 dark:text-emerald-200",
  amber: "bg-amber-400/25 text-amber-800 ring-amber-600/40 dark:text-amber-200",
  violet: "bg-violet-400/25 text-violet-800 ring-violet-600/40 dark:text-violet-200",
  sky: "bg-bf-water text-bf-water-ink ring-transparent",
};
const MARK_PX = 22; // one lane mark plus a little air
const LANE = "w-[46px]";
const LANE_RIGHT = "right-[46px]";

// The id of a task being dragged, from a row or a block.
const draggedId = (e: React.DragEvent) => e.dataTransfer.getData("text/todo-id");

// A time slot to type a task into, opened by a tap on an empty part of the hours (placed by `style`) or on the free time in
// the day's timeline (in the line, without one).
export function QuickAdd({ start, style, onDone }: { start: number; style?: React.CSSProperties; onDone: (text: string | null) => void }) {
  const [text, setText] = useState("");
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return; // Enter and the blur after it must not both add
    done.current = true;
    onDone(value);
  };
  return (
    <div className={`${style ? "absolute z-30" : "my-1"} rounded-lg bg-bf-s1 p-1 shadow-xl ring-2 ring-bf-ink`} style={style} onClick={(e) => e.stopPropagation()}>
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(text);
          else if (e.key === "Escape") finish(null);
        }}
        onBlur={() => finish(text)}
        aria-label={`What's planned at ${fmtTime(start)}?`}
        placeholder={`${fmtTime(start)} · what's planned?`}
        className="w-full bg-transparent px-1.5 py-1 text-sm font-bold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none"
      />
    </div>
  );
}

// The day by the hour: the other view of the timeline, picked behind ⋯ (a laptop is told by a media query read after the
// first render). Phone: the whole day by the hour at 64 px. Laptop: 55 px an hour, from the earlier of the wake
// time and the first block (06:00 if neither) to midnight, scrolled to now on today. It has the time now, blocks in their tag colours, the time now, and the
// Done lane down the right edge (wake, sleep, water, habits and what was ticked without a block of its own; a block
// shows its own tick time). Tap a gap to add; drag a block to move it, or its bottom edge to change its length.
export function Timeline({ todos, log, habits, date, now, actions, external, offers, onOffer }: { todos: Todo[]; log: DayLog; habits?: HabitDone[]; date: string; now: number | null; actions: ScheduleActions; external?: CalEvent[]; offers?: PlacedNudge[]; onOffer?: (n: PlacedNudge) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const laptop = useLaptop();
  const hourPx = laptop ? LAPTOP_HOUR_PX : HOUR_PX;
  // Google Calendar events, read only: all-day ones as chips above the timeline, timed ones as grey blocks on it.
  const day0 = new Date(`${date}T00:00`).getTime();
  const minuteOf = (ms: number) => Math.max(0, Math.min(24 * 60, (ms - day0) / 60000));
  const allDay = (external ?? []).filter((e) => e.allDay);
  const timed = (external ?? []).flatMap((e) => (e.allDay ? [] : [{ title: e.title, start: minuteOf(e.start), end: minuteOf(e.end) }])).filter((e) => e.end > e.start);
  // A laptop's timeline also starts early enough for the first event.
  const from = laptop ? Math.min(timelineFrom(log.wake, todos), ...timed.map((e) => Math.floor(e.start / 60) * 60)) : 0;
  const px = (minutes: number) => ((minutes - from) / 60) * hourPx;
  const resize = useBlockResize((t, _date, duration) => actions.onLength(t, duration), hourPx);
  const blocks = todos.filter((t) => t.start !== undefined);
  const lanes = layoutBlocks(blocks);
  const marks = laneMarks(log, todos, date, (MARK_PX / hourPx) * 60, from > 0 ? from + (MARK_PX / hourPx) * 30 : 0, habits);
  const [openMark, setOpenMark] = useState<string | null>(null);
  const shownMark = marks.find((m) => m.key === openMark);

  // Open on the time now (on a laptop, for today), else the first block, the time now, or 8 AM.
  useEffect(() => {
    const starts = todos.filter((t) => t.start !== undefined).map((t) => t.start!);
    const target = laptop && now !== null ? now : starts.length ? Math.min(...starts) : now ?? 8 * 60;
    if (scrollRef.current) scrollRef.current.scrollTop = Math.max(0, px(target) - hourPx);
    // Only when the day changes (or the layout does), not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, laptop]);

  const minutesAt = (clientY: number) => {
    const rect = gridRef.current!.getBoundingClientRect();
    return Math.max(from, Math.min(snap(from + ((clientY - rect.top) / hourPx) * 60), 24 * 60 - SNAP));
  };

  return (
    <>
    {allDay.length > 0 && (
      <ul aria-label="All-day events" className="mb-1.5 flex flex-wrap gap-1">
        {allDay.map((e, i) => (
          <li key={i} className="rounded-full bg-bf-s2 px-2 py-0.5 font-bfm text-[11px] font-semibold text-bf-muted">
            {e.title}
          </li>
        ))}
      </ul>
    )}
    <section aria-label="Hours" ref={scrollRef} className="relative h-[65vh] overflow-y-auto rounded-2xl bg-bf-s1 lg:h-[calc(100vh-5.5rem)]">
      <div
        ref={gridRef}
        data-testid="timeline-grid"
        className="relative ml-12 mr-2"
        style={{ height: ((24 * 60 - from) / 60) * hourPx }}
        onClick={(e) => {
          setOpenMark(null);
          if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.slot) return;
          setAdding(Math.floor(minutesAt(e.clientY) / 30) * 30);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(minutesAt(e.clientY));
        }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(null);
          const id = draggedId(e);
          if (id) actions.onPlace(id, minutesAt(e.clientY));
        }}
      >
        {Array.from({ length: 24 - from / 60 }, (_, i) => from / 60 + i).map((h) => (
          <div key={h} data-slot="1" className="absolute inset-x-0 border-t border-bf-s2" style={{ top: px(h * 60), height: hourPx }}>
            <span className="pointer-events-none absolute -left-12 -top-2 w-10 text-right font-bfm text-[11px] text-bf-muted">{h === 0 ? "" : fmtTime(h * 60).replace(" ", "")}</span>
          </div>
        ))}
        {over !== null && (
          <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-gold" style={{ top: px(over) }}>
            <span className="absolute -top-2.5 right-0 rounded bg-gold px-1.5 font-bfm text-[11px] font-bold text-bf-ontag">{fmtTime(over)}</span>
          </div>
        )}
        {now !== null && now >= from && <div aria-label={`Now, ${fmtTime(now)}`} className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-bf-ink" style={{ top: px(now) }} />}

        {marks.length > 0 && (
          <div className={`pointer-events-none absolute inset-y-0 right-0 border-l border-bf-s2 ${LANE}`}>
            <div className="sticky top-0 bg-bf-s1 px-1 py-0.5 text-center font-bfm text-[11px] uppercase tracking-[.08em] text-bf-muted">Done</div>
          </div>
        )}
        {marks.map((m) => (
          <button
            key={m.key}
            data-testid="day-mark"
            title={m.title}
            aria-label={m.title}
            aria-expanded={openMark === m.key}
            onClick={(e) => {
              e.stopPropagation();
              setOpenMark((k) => (k === m.key ? null : m.key));
            }}
            style={{ top: px(m.y) }}
            className={`absolute right-0.5 z-[15] flex -translate-y-1/2 items-center justify-center gap-0.5 whitespace-nowrap rounded-full px-1 py-0.5 font-bfm text-[9.5px] ring-1 ${LANE} ${TONES[m.tone]}`}
          >
            <Icon name={m.icon} />
            {m.count > 1 && <span aria-hidden>{m.count}</span>}
            <span aria-hidden>{m.time}</span>
          </button>
        ))}
        {shownMark && (
          <div role="status" data-testid="mark-popover" className="absolute right-[50px] z-40 w-44 -translate-y-1/2 rounded-lg bg-bf-ink px-2.5 py-1.5 text-xs font-semibold text-bf-bg shadow-xl" style={{ top: px(shownMark.y) }}>
            {shownMark.count > 1 ? (
              <>
                <div className="font-bfm text-[11px] opacity-75">{shownMark.text}</div>
                <ul className="mt-0.5">
                  {shownMark.items.map((it, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate">{it.text}</span>
                      <span className="shrink-0 font-bfm text-[11px] opacity-75">{it.time}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              shownMark.title
            )}
          </div>
        )}

        {timed.map((e, i) => {
          const top = px(e.start);
          return (
            <div
              key={i}
              data-testid="calendar-event"
              title={`${e.title}, ${fmtTime(Math.round(e.start))} to ${fmtTime(Math.round(e.end))}`}
              className="pointer-events-none absolute left-0 z-[1] w-[30%] overflow-hidden rounded-lg border border-dashed border-bf-muted/60 bg-bf-muted/15 px-1.5 py-0.5 font-bfm text-[11px] leading-tight text-bf-muted"
              style={{ top, height: Math.max(px(e.end) - top, 14) }}
            >
              <span className="block truncate font-semibold">{e.title}</span>
              <span className="block truncate opacity-80">{fmtTime(Math.round(e.start))}</span>
            </div>
          );
        })}
        <div data-slot="1" className={`absolute inset-y-0 left-0 ${marks.length ? LANE_RIGHT : "right-0"}`}>
          {offers?.map((n) => (
            <button
              key={n.goal.id}
              data-testid="goal-offer"
              onClick={(e) => {
                e.stopPropagation();
                onOffer?.(n);
              }}
              aria-label={`Add “${n.work.text}” at ${fmtTime(n.start!)}`}
              className="absolute inset-x-0 z-[1] flex items-start gap-2 overflow-hidden rounded-lg border-2 border-dashed px-2 py-0.5 text-left text-xs font-bold leading-tight"
              style={{ top: px(n.start!), height: Math.max(px(n.start! + n.minutes) - px(n.start!), 24), borderColor: goalArea(n.goal.area)?.color ?? "currentColor" }}
            >
              <span className="min-w-0 flex-1 truncate">{n.work.text}?</span>
              <span className="shrink-0">Add</span>
            </button>
          ))}
          {blocks.map((t) => {
            const resizing = resize.preview?.id === t.id;
            const duration = resizing ? resize.preview!.duration : t.duration ?? DEFAULT_DURATION;
            const shift = lanes.get(t.id)?.shift ?? 0;
            return (
              <div
                key={t.id}
                data-block={t.id}
                draggable
                onDragStart={(e) => {
                  if (resize.active.current) return e.preventDefault();
                  e.dataTransfer.setData("text/todo-id", t.id);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!resize.active.current) actions.onOpen(t);
                }}
                className={`group absolute inset-x-0 z-10 mr-1 cursor-grab overflow-hidden rounded-lg px-2 py-1 text-[13px] font-extrabold text-bf-ontag ${t.completed ? "opacity-40" : ""} ${resizing ? "ring-2 ring-bf-ink" : ""}`}
                style={{ top: px(t.start! + shift) + 1, height: Math.max((duration / 60) * hourPx - 2, 22), background: tagColor(t.tag ?? "") }}
              >
                <div className="flex items-start gap-1.5">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      actions.onTick(t);
                    }}
                    aria-label={t.completed ? `Mark “${t.text}” not done` : `Mark “${t.text}” done`}
                    className="mt-px grid h-3.5 w-3.5 shrink-0 place-items-center rounded-sm border border-bf-ontag text-[11px]"
                  >
                    {t.completed && <Icon name="check" />}
                  </button>
                  <span className={`min-w-0 flex-1 truncate ${t.completed ? "line-through" : ""}`}>{t.text}</span>
                  {t.completed && t.doneAt && (
                    <span className="shrink-0 font-bfm text-[11px] font-medium opacity-80"><Icon name="check" className="mr-0.5" />{hhmm(new Date(t.doneAt).getHours() * 60 + new Date(t.doneAt).getMinutes())}</span>
                  )}
                </div>
                {(resizing || duration >= 45) && (
                  <div className="truncate font-bfm text-[11px] font-medium opacity-75">
                    {fmtTime(t.start!)} – {fmtTime(t.start! + duration)}
                    {resizing ? ` · ${fmtDuration(duration)}` : t.spent ? ` · ${fmtDuration(t.spent)} spent` : ""}
                  </div>
                )}
                <div onPointerDown={(e) => resize.start(e, t, date)} data-testid="resize-handle" title="Drag to change length" className="absolute inset-x-0 bottom-0 h-2.5 cursor-ns-resize touch-none" />
              </div>
            );
          })}
        </div>

        {adding !== null && (
          <QuickAdd
            start={adding}
            style={{ top: px(adding) + 2, left: 0, right: 0 }}
            onDone={(text) => {
              setAdding(null);
              if (text?.trim()) actions.onQuickAdd(adding, text.trim());
            }}
          />
        )}
      </div>
    </section>
    </>
  );
}
