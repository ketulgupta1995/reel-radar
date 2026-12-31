"use client";

import { useEffect } from "react";
import { toggleSubtask, type FocusSession } from "@/lib/todos/todos";
import { tagColor, tagLabel } from "@/lib/todos/plannerSettings";
import { SOUNDS, saveFocusSound, useFocusSound } from "@/lib/todos/focusSound";
import { useWakeLock } from "@/lib/useWakeLock";
import { focusClock, useClock } from "./CurrentCard";
import { Icon } from "./Icon";

const GROUND = "#c9c9d1"; // under the tag's colour, which is see-through for a task without a tag

// Focus, filling the screen in the task's colour: a large clock, the checklist to tick, Finish and Stop.
// A start with help shows its small step large, and once its minutes are up asks whether to stop or keep going.
// The screen stays on while it's open. ✕ or Esc shrinks it back into the card, where the clock keeps going.
export function FocusScreen({ session, onClose, onStop, onKeepGoing, onChanged }: { session: FocusSession; onClose: () => void; onStop: (markDone: boolean) => void; onKeepGoing: () => void; onChanged: () => void }) {
  const nowMs = useClock(true);
  useWakeLock(true);
  const sound = useFocusSound();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const f = focusClock(session, nowMs);
  const colour = tagColor(f.todo?.tag ?? "");
  const subtasks = f.todo?.subtasks ?? [];

  return (
    <div role="dialog" aria-label="Focus" className="fixed inset-0 z-50 flex flex-col gap-2.5 overflow-y-auto px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] text-bf-ontag" style={{ backgroundColor: GROUND, backgroundImage: `linear-gradient(${colour}, ${colour})` }}>
      <div className="flex items-center justify-between">
        <span className="font-bfm text-[11px] font-bold uppercase tracking-[.08em] opacity-75">Focus{f.todo?.tag ? ` · ${tagLabel(f.todo.tag)}` : ""}</span>
        <button onClick={onClose} aria-label="Minimise focus" className="px-2 py-1 text-xl">
          <Icon name="x" />
        </button>
      </div>
      <h2 className="mt-1 break-words text-[clamp(26px,6vw,44px)] font-black leading-[1.05] [font-stretch:115%]">{session.step ?? session.text}</h2>
      {session.step && <p className="break-words text-sm font-bold opacity-75">{session.text}</p>}
      <div className={`mt-3 font-bfm text-[clamp(72px,22vw,190px)] font-bold leading-none tracking-tighter tabular-nums ${f.over ? "opacity-70" : ""}`} data-testid="focus-big-clock">
        {f.clock}
      </div>
      <div className="text-xs opacity-75">{f.note} · the screen stays on</div>
      {sound.on && (
        <div role="group" aria-label="Focus sound" className="mt-1 flex flex-wrap gap-1.5">
          {SOUNDS.map((s) => (
            <button key={s.id} onClick={() => saveFocusSound({ on: true, kind: s.id })} aria-pressed={sound.kind === s.id} className={`min-h-9 rounded-lg px-3 text-xs font-extrabold ${sound.kind === s.id ? "bg-bf-ontag text-white" : "bg-black/10"}`}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      {subtasks.length > 0 && (
        <ul className="mt-2 flex max-w-xl flex-col gap-1.5">
          {subtasks.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => {
                  toggleSubtask(session.todoId, s.id, session.date);
                  onChanged();
                }}
                aria-pressed={s.done}
                className="flex w-full items-center gap-2.5 rounded-lg bg-black/10 px-3 py-2.5 text-left font-bold"
              >
                <Icon name={s.done ? "checklist" : "box"} className="text-lg" />
                <span className={s.done ? "line-through opacity-60" : ""}>{s.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {session.minutes && f.over && (
        <div role="status" className="mt-auto w-full max-w-xl pt-4">
          <p className="text-lg font-black">You started. That was the hard part.</p>
          <button onClick={onKeepGoing} className="mt-2.5 w-full rounded-2xl bg-bf-ontag py-3.5 text-[15px] font-extrabold text-white">
            Keep going
          </button>
        </div>
      )}
      <div className={`flex w-full max-w-xl gap-2 ${session.minutes && f.over ? "" : "mt-auto pt-4"}`}>
        <button onClick={() => onStop(true)} className={`flex-1 rounded-2xl py-3.5 text-[15px] font-extrabold ${session.minutes && f.over ? "bg-black/15" : "bg-bf-ontag text-white"}`}>
          {session.minutes ? "Finish task" : "Finish"}
        </button>
        <button onClick={() => onStop(false)} className="flex-1 rounded-2xl bg-black/15 py-3.5 text-[15px] font-extrabold">
          {session.minutes && f.over ? "Stop here" : "Stop"}
        </button>
      </div>
    </div>
  );
}
