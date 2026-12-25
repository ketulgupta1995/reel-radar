"use client";

import { useEffect, useState } from "react";
import { DEFAULT_DURATION, loadTodos, postponeCount, SLIPPING_AFTER, sortTodos, type FocusSession, type Todo } from "@/lib/todos/todos";
import { dayProgress } from "@/lib/todos/plannerToday";
import { tagColor, tagLabel } from "@/lib/todos/plannerSettings";
import { Icon } from "./Icon";
import { clock12, fmtDuration, fmtTime } from "./planner";

// 5:07 / 1:02:30
export function fmtClock(totalSeconds: number): string {
  const s = Math.floor(Math.abs(totalSeconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm.padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

// The time now in ms, redrawn every second while `on`, so only the card ticks, not the page.
export function useClock(on: boolean): number {
  const [ms, setMs] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setMs(Date.now());
    const id = setInterval(() => setMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [on]);
  return ms;
}

// A focus session's clock: time left of its own short time (a start with help) or of the block's planned length, or time
// spent when it has neither.
export function focusClock(session: FocusSession, nowMs: number) {
  const todo = loadTodos(session.date).find((t) => t.id === session.todoId);
  const elapsed = Math.max(0, (nowMs - session.startedAt) / 1000);
  if (session.minutes) {
    const left = session.minutes * 60 - elapsed;
    return { todo, over: left <= 0, clock: `${left < 0 ? "+" : ""}${fmtClock(left)}`, note: left <= 0 ? `past your ${session.minutes} minutes` : `left of ${session.minutes} minutes` };
  }
  const spentBefore = (todo?.spent ?? 0) * 60;
  const planned = todo?.start !== undefined ? (todo.duration ?? DEFAULT_DURATION) * 60 : null;
  const remaining = planned === null ? null : planned - spentBefore - elapsed;
  return {
    todo,
    over: remaining !== null && remaining < 0,
    clock: remaining === null ? fmtClock(spentBefore + elapsed) : `${remaining < 0 ? "+" : ""}${fmtClock(remaining)}`,
    note: remaining === null ? "spent so far" : remaining < 0 ? `over the ${fmtDuration(planned! / 60)} planned` : `left of ${fmtDuration(planned! / 60)} planned`,
  };
}

// One segment per task, done ones first and solid, each in its tag's colour (untagged ones the text colour), so
// what's left reads at a glance.
function Segments({ todos }: { todos: Todo[] }) {
  const p = dayProgress(todos);
  const shown = sortTodos(todos).sort((a, b) => Number(b.completed) - Number(a.completed));
  return (
    <div className="mt-1.5 flex h-1.5 gap-[3px]" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done}>
      {shown.length ? (
        shown.map((t) => (
          <span
            key={t.id}
            data-done={t.completed || undefined}
            className={`min-w-[3px] flex-1 rounded-full transition-opacity duration-300 ${t.completed ? "" : "opacity-30"} ${t.tag ? "" : "bg-current"}`}
            style={t.tag ? { background: tagColor(t.tag) } : undefined}
          />
        ))
      ) : (
        <span className="flex-1 rounded-full bg-current opacity-20" />
      )}
    </div>
  );
}

// "2 of 9 done · 1h 15m of 5h" over the segments: under the laptop's right column, and with a phone's finished tasks.
export function DayProgress({ todos }: { todos: Todo[] }) {
  const p = dayProgress(todos);
  if (!p.total) return null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-extrabold lg:text-[13px]">
          {p.done} of {p.total} done
        </span>
        {p.plannedMinutes > 0 && (
          <span className="font-bfm text-xs text-bf-muted tabular-nums">
            {fmtDuration(p.doneMinutes)} of {fmtDuration(p.plannedMinutes)}
          </span>
        )}
      </div>
      <Segments todos={todos} />
    </div>
  );
}

const BTN = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold max-lg:flex-1 lg:min-h-9 lg:rounded-[10px] lg:px-3.5 lg:text-[13px]";
const DARK = `${BTN} bg-bf-ontag text-white`;
const LINED = `${BTN} border-2 border-bf-ontag`;

// "11:20" on the gold line that marks the time now. On its own between two things, or across the card of the block under
// way, where it starts at the timeline's left edge (50 or 54 px of time, 34 px of rail and the card's padding away).
export function NowLine({ now, inCard }: { now: number; inCard?: boolean }) {
  return (
    <div role="img" aria-label={`Now, ${fmtTime(now)}`} className={`pointer-events-none relative h-1 ${inCard ? "my-4 lg:mb-3 lg:mt-3.5" : "my-[13px]"}`}>
      <span className={`absolute inset-y-0 rounded bg-gold shadow-[0_0_0_2px_rgba(11,11,13,.9)] ${inCard ? "-left-[100px] -right-[18px] lg:-left-[104px]" : "left-0 right-0"}`}>
        <span className="absolute -top-[11px] left-0 rounded-lg bg-gold px-[7px] font-bfm text-[13px] font-bold leading-[26px] text-bf-ontag shadow-[0_0_0_2px_rgba(11,11,13,.9)] lg:-top-2.5 lg:text-xs lg:leading-6">{clock12(now)}</span>
      </span>
    </div>
  );
}

// The card at the time now: the block under way with the time it has left, or the task being focused on with its session.
export function CurrentCard({
  todo,
  end,
  now,
  focus,
  onOpen,
  onFinish,
  onFocus,
  onHelp,
  onStopFocus,
  onOpenFocus,
}: {
  todo: Todo | null;
  end: number;
  now: number;
  focus: FocusSession | null;
  onOpen: (todo: Todo) => void;
  onFinish: (todo: Todo) => void;
  onFocus: (todo: Todo) => void;
  onHelp: (todo: Todo) => void;
  onStopFocus: (markDone: boolean) => void;
  onOpenFocus: () => void;
}) {
  const nowMs = useClock(true);
  const f = focus && focusClock(focus, nowMs);
  if (!f && !todo) return null;
  const shown = f ? f.todo : todo;
  const left = end * 60 - Math.floor((nowMs - new Date(nowMs).setHours(0, 0, 0, 0)) / 1000);
  const steps = shown?.subtasks?.length ? `${shown.subtasks.filter((s) => s.done).length}/${shown.subtasks.length} steps` : "";
  const kicker = [f ? "Focusing" : "", shown?.tag ? tagLabel(shown.tag) : "", steps].filter(Boolean).join(" · ");
  const text = f ? focus!.text : shown!.text;
  return (
    <section aria-label={f ? "Focusing" : "Under way"} className="relative flex flex-col rounded-[20px] p-4 text-bf-ontag lg:rounded-2xl lg:py-3" style={{ background: tagColor(shown?.tag ?? "") }}>
      {kicker && <div className="mb-1 font-bfm text-xs font-bold leading-4 lg:mb-0 lg:text-[11px]">{kicker}</div>}
      <h2 className="break-words text-[25px] font-black leading-[27px] tracking-tight [font-stretch:112%] lg:text-[23px] lg:leading-[27px]">
        {shown ? (
          <button onClick={() => onOpen(shown)} aria-label={`Open “${text}”`} className="text-left">
            {text}
          </button>
        ) : (
          text
        )}
      </h2>
      {f && focus!.step && <p className="mt-1 break-words text-sm font-bold">{focus!.step}</p>}
      <NowLine now={now} inCard />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <span className="font-bfm text-[32px] font-bold leading-[34px] tracking-tighter tabular-nums lg:text-xl lg:leading-6" data-testid={f ? "focus-clock" : undefined}>
            {f ? f.clock : fmtClock(Math.max(0, left))}
          </span>
          <span className="text-sm font-bold">{f ? f.note : `left, ends ${clock12(end)}`}</span>
        </div>
        <div className="flex gap-2 lg:flex-row-reverse">
          {f ? (
            <>
              <button onClick={() => onStopFocus(true)} className={DARK}>
                Finish
              </button>
              <button onClick={() => onStopFocus(false)} className={LINED}>
                Stop
              </button>
              <button onClick={onOpenFocus} className={LINED}>
                Open focus
              </button>
            </>
          ) : (
            <>
              <button onClick={() => onFinish(todo!)} className={DARK}>
                Finish
              </button>
              <button onClick={() => onFocus(todo!)} className={LINED}>
                <Icon name="play" />
                Focus
              </button>
              {postponeCount(todo!) >= SLIPPING_AFTER && (
                <button onClick={() => onHelp(todo!)} className={LINED}>
                  Help me start
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// Every task on the day is ticked: how many, the wrap-up (on today) and a head start on the next day.
export function AllDone({ count, today, dayName, nextName, onWrapUp, onNext }: { count: number; today: boolean; dayName: string; nextName: string; onWrapUp: () => void; onNext: () => void }) {
  return (
    <section aria-label="All done" className="bf-pop rounded-[20px] bg-gold p-4 text-bf-ontag lg:rounded-2xl">
      <h2 className="text-[22px] font-black leading-tight tracking-tight [font-stretch:112%]">All done for {dayName}</h2>
      <p className="mt-1 text-sm font-semibold">
        {count} {count === 1 ? "task" : "tasks"} done. Take a breath, or get a head start.
      </p>
      <div className="mt-3 flex gap-2">
        {today && (
          <button onClick={onWrapUp} className={DARK}>
            Write the wrap-up
          </button>
        )}
        <button onClick={onNext} className={LINED}>
          Plan {nextName}
        </button>
      </div>
    </section>
  );
}
