"use client";

import { useEffect, useState } from "react";
import { HELP_MINUTES, postponeCount, type Todo } from "@/lib/todos/todos";
import { BTN, FIELD, PRIMARY } from "./TaskDetails";
import { Window } from "./Window";

// First pieces that fit nearly any task, offered when its checklist has none.
const STARTERS = ["Open what I need", "Do the easiest bit", "Write down the next step"];

// "Help me start", for a task that keeps being avoided: one small piece of it and ten minutes on the clock. The piece is
// the checklist's next step, a starter, or typed; without one the ten minutes are for the task as it is.
export function StartHelp({ todo, onStart, onClose }: { todo: Todo; onStart: (step: string) => void; onClose: () => void }) {
  const steps = (todo.subtasks ?? []).filter((s) => !s.done).map((s) => s.text);
  const [step, setStep] = useState(steps[0] ?? "");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const moved = postponeCount(todo);
  return (
    <Window label="Help me start" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onStart(step.trim());
        }}
        className="flex flex-col gap-3.5"
      >
        <div>
          <h2 className="break-words text-xl font-black leading-tight [font-stretch:110%]">Start “{todo.text}”</h2>
          <p className="mt-1 text-sm text-bf-muted">
            {moved > 0 && `Moved ${moved} ${moved === 1 ? "time" : "times"}. `}Just {HELP_MINUTES} minutes. Then stop or keep going.
          </p>
        </div>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          One small step
          <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="Something easy to do first" className={`${FIELD} min-h-11`} />
        </label>
        <div role="group" aria-label="Ideas for a first step" className="flex flex-wrap gap-1.5">
          {(steps.length ? steps.slice(0, 4) : STARTERS).map((s, i) => (
            <button key={i} type="button" aria-pressed={step === s} onClick={() => setStep(s)} className={`max-w-full break-words text-left ${step === s ? PRIMARY : BTN}`}>
              {s}
            </button>
          ))}
        </div>
        <div className="flex gap-2 border-t border-bf-s2 pt-3.5">
          <button type="submit" className="min-h-12 flex-1 rounded-xl bg-gold px-4 text-sm font-black text-bf-ontag lg:flex-none">
            Start {HELP_MINUTES} minutes
          </button>
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-bf-s2 px-4 text-sm font-extrabold">
            Not now
          </button>
        </div>
      </form>
    </Window>
  );
}
