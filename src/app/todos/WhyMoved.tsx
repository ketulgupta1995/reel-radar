"use client";

import { useEffect, useState } from "react";
import { WHYS, whyOf, type WhyId } from "@/lib/todos/postpone";
import { addSubtask, answerWhy, binTodo, DEFAULT_DURATION, deleteTodo, getAskWhy, loadTodos, postponeCount, POSTPONED_EVENT, restoreTodo, scheduleTodo, SLIPPING_AFTER, type Moved } from "@/lib/todos/todos";
import { Icon } from "./Icon";
import { clampStart, formatShortDate, fromInputTime } from "./planner";
import { BTN, FIELD, PRIMARY } from "./TaskDetails";
import type { Day } from "./useDay";
import { Window } from "./Window";

const TEN = 10; // minutes, for a task that's boring

// "Why did this move?": opens each time tasks are put off, from anywhere in the planner, and asks for the reason in one
// tap. A task put off SLIPPING_AFTER times also gets a fix that suits the reason. Closed without an answer, the tasks
// keep waiting (`askWhy`) and Today's strip brings it back. `held` keeps it shut while another window is up.
export function WhyMoved({ day, open, onOpen, held }: { day: Day; open: boolean; onOpen: (open: boolean) => void; held: boolean }) {
  // The tasks as they were before this move, for Put back.
  const [before, setBefore] = useState<Moved[]>([]);
  // Answered, and now being fixed.
  const [fixing, setFixing] = useState<{ id: string; date: string; why: WhyId } | null>(null);
  const [value, setValue] = useState("");
  useEffect(() => {
    const onMoved = (e: Event) => {
      const moved = (e as CustomEvent<Moved[]>).detail;
      setBefore((all) => [...all.filter((b) => !moved.some((m) => m.todo.id === b.todo.id)), ...moved]);
      onOpen(true);
    };
    window.addEventListener(POSTPONED_EVENT, onMoved);
    return () => window.removeEventListener(POSTPONED_EVENT, onMoved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!open || held) return null;
  const items = getAskWhy();
  const fixed = fixing && loadTodos(fixing.date).find((t) => t.id === fixing.id);
  if (!items.length && !fixed) return null;

  const close = () => {
    setFixing(null);
    setValue("");
    setBefore([]);
    onOpen(false);
  };
  // After an answer or a fix: the next one, or done.
  const next = () => {
    setFixing(null);
    setValue("");
    day.refresh();
    if (!getAskWhy().length) close();
  };
  const answer = (id: string, date: string, why: WhyId) => {
    answerWhy(id, date, why);
    const todo = loadTodos(date).find((t) => t.id === id);
    if (todo && postponeCount(todo) >= SLIPPING_AFTER) {
      day.refresh();
      setValue("");
      return setFixing({ id, date, why });
    }
    next();
  };
  const putBack = (m: Moved) => {
    deleteTodo(m.todo.id, m.to);
    restoreTodo(m.todo, m.from);
    next();
  };

  if (fixing && fixed) {
    const why = whyOf(fixing.why)!;
    const length = why.fix === "ten" ? TEN : (fixed.duration ?? DEFAULT_DURATION);
    const apply = (e: React.FormEvent) => {
      e.preventDefault();
      if (!value.trim()) return;
      if (why.fix === "step") addSubtask(fixing.id, value.trim(), fixing.date);
      else {
        const start = fromInputTime(value);
        if (start === null) return;
        scheduleTodo(fixing.id, { start: clampStart(start, length), duration: length }, fixing.date);
      }
      next();
    };
    return (
      <Window label="Fix a task that keeps moving" onClose={close}>
        <form onSubmit={apply} className="flex flex-col gap-3.5">
          <h2 className="text-xl font-black leading-tight [font-stretch:110%]">
            “{fixed.text}” has moved {postponeCount(fixed)} times
          </h2>
          <p className="text-sm font-semibold">{why.tip}</p>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            {why.fix === "step" ? "The first piece" : `${why.fix === "ten" ? "10 minutes on" : "On"} ${formatShortDate(fixing.date)}, at`}
            <input autoFocus type={why.fix === "step" ? "text" : "time"} value={value} onChange={(e) => setValue(e.target.value)} aria-label={why.fix === "step" ? "The first piece" : "Start time"} className={`${FIELD} min-h-11`} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={!value.trim()} className={`${PRIMARY} disabled:opacity-40`}>
              {why.fix === "step" ? "Add step" : "Set time"}
            </button>
            <button
              type="button"
              onClick={() => {
                binTodo(fixing.id, fixing.date);
                next();
                day.removed(fixed, fixing.date, `Dropped “${fixed.text}”`);
              }}
              className={BTN}
            >
              Drop it
            </button>
            <button type="button" onClick={next} className={BTN}>
              Leave it as it is
            </button>
          </div>
        </form>
      </Window>
    );
  }

  return (
    <Window label="Why did this move?" onClose={close}>
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-black leading-tight [font-stretch:110%]">{items.length === 1 ? "Why did this move?" : `Why did these ${items.length} move?`}</h2>
            <p className="mt-1 text-sm text-bf-muted">One tap. Stats shows what gets in your way most.</p>
          </div>
          <button type="button" onClick={close} aria-label="Answer later" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>
        {items.length > 1 && (
          <select
            value=""
            onChange={(e) => {
              for (const i of items) answerWhy(i.todo.id, i.date, e.target.value as WhyId);
              next();
            }}
            aria-label="Same reason for all"
            className={`${FIELD} min-h-11 self-start`}
          >
            <option value="">Same reason for all…</option>
            {WHYS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        )}
        <ul className="flex flex-col gap-4">
          {items.map(({ todo, date }) => {
            const was = before.find((b) => b.todo.id === todo.id && b.to === date);
            const earlier = (todo.whys ?? []).map((w) => whyOf(w.why)?.label).filter(Boolean);
            return (
              <li key={todo.id} aria-label={todo.text}>
                <div className="flex items-baseline gap-2">
                  <p className="min-w-0 flex-1 break-words text-sm font-bold">
                    “{todo.text}”
                    <small className="block font-bfm text-[11px] font-normal text-bf-muted">
                      now {formatShortDate(date)} · moved {postponeCount(todo)}×{earlier.length > 0 && ` · before: ${earlier.slice(-3).join(", ").toLowerCase()}`}
                    </small>
                  </p>
                  {was && (
                    <button onClick={() => putBack(was)} aria-label={`Put “${todo.text}” back`} className="min-h-9 shrink-0 text-xs font-bold underline underline-offset-4">
                      Put back
                    </button>
                  )}
                </div>
                <div role="group" aria-label={`Why “${todo.text}” moved`} className="mt-1.5 flex flex-wrap gap-1.5">
                  {WHYS.map((w) => (
                    <button key={w.id} onClick={() => answer(todo.id, date, w.id)} className={BTN}>
                      {w.label}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Window>
  );
}
