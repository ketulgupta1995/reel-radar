"use client";

import { useState } from "react";
import { canAutoSchedule } from "@/lib/todos/autoSchedule";
import { answerWeek, removeGoalTasks, weekAnswered } from "@/lib/todos/goalSteps";
import { loadChecks } from "@/lib/todos/push";
import { missedBlocks } from "@/lib/todos/reminders";
import { binTodo, DEFAULT_DURATION, getAskWhy, moveTodoToDate, scheduleTodo, shiftDate, toggleTodo, weekday, type Todo } from "@/lib/todos/todos";
import { Icon } from "./Icon";
import { formatShortDate, fmtTime } from "./planner";
import { BTN, PRIMARY } from "./TaskDetails";
import { GoalWeek } from "./GoalWeek";
import { AutoPlan } from "./Tools";
import type { Day } from "./useDay";
import { Window } from "./Window";

export type Moment = "plan" | "night" | "week"; // the windows; a re-plan is the plan on a day with missed blocks

const NOON = 12 * 60;
const MORE = 15; // minutes "more time" gives from now
// What was put away for the rest of the day on this device.
const HIDDEN_KEY = "reel-radar-planner-moments-hidden";
function hidden(today: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "null");
    return saved?.date === today && Array.isArray(saved.keys) ? saved.keys : [];
  } catch {
    return [];
  }
}

type Ask = { kind: "why" | "night" | "behind" | "ended" | "week" | "plan"; key: string; missed: Todo[] };

// What the planner asks now, if anything. From Monday to Wednesday it offers the week's steps for the goals, once.
export function currentAsk({ todos, date, today, now, attention }: Pick<Day, "todos" | "date" | "today" | "now" | "attention">): Ask | null {
  if (!date || date !== today || !now) return null;
  const put = hidden(today);
  const ask = (kind: Ask["kind"], key: string = kind, missed: Todo[] = []): Ask | null => (put.includes(key) ? null : { kind, key, missed });
  if (getAskWhy().length) return { kind: "why", key: "why", missed: [] };
  const checks = loadChecks();
  if (checks && now >= checks.night) return todos.some((t) => !t.completed && !t.dailyId && !t.calendarId) ? ask("night") : null;
  const missed = checks ? missedBlocks(todos, now) : [];
  if (missed.length > 1) return ask("behind", `behind:${missed.length}`, missed);
  if (missed.length === 1) return ask("ended", `ended:${missed[0].id}:${missed[0].start! + (missed[0].duration ?? DEFAULT_DURATION)}`, missed);
  if ([1, 2, 3].includes(weekday(today)) && attention.goals.week > 0 && !weekAnswered(today)) return ask("week");
  if (checks && now >= checks.morning && now < NOON && todos.some(canAutoSchedule)) return ask("plan");
  return null;
}

// One line at now on today, when there is something to ask: why tasks moved, what's left at night, blocks that ended
// unticked, the week's steps for the goals, or a plan for the morning. The same moments reach a closed app as notifications (dueChecks).
export function MomentStrip({ day, onOpen, onWhy, onHide }: { day: Day; onOpen: (m: Moment) => void; onWhy: () => void; onHide: () => void }) {
  const { todos, date, today, now, refresh, flash } = day;
  const ask = currentAsk(day);
  if (!ask || !date || !today) return null;
  const put = hidden(today);
  const hide = (key: string) => {
    try {
      localStorage.setItem(HIDDEN_KEY, JSON.stringify({ date: today, keys: [...put, key] }));
    } catch {
      // Storage unavailable: it just comes back.
    }
    if (key === "week") answerWeek(today);
    onHide();
  };
  const row = (key: string, text: string, buttons: [string, () => void][], canHide = true) => (
    <section aria-label="The planner asks" className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-bf-s1 px-3.5 py-2.5 ring-1 ring-bf-line">
      <p className="min-w-0 flex-1 basis-40 break-words text-sm font-extrabold">{text}</p>
      {buttons.map(([label, onClick], i) => (
        <button key={label} onClick={onClick} className={`min-h-9 rounded-lg px-3 text-[13px] font-extrabold ${i ? "bg-bf-s2" : "bg-gold text-bf-ontag"}`}>
          {label}
        </button>
      ))}
      {canHide && (
        <button onClick={() => hide(key)} aria-label="Not now" className="grid h-9 w-7 place-items-center">
          <Icon name="x" />
        </button>
      )}
    </section>
  );

  const { key, missed } = ask;
  if (ask.kind === "why") {
    const why = getAskWhy().length;
    return row(key, why === 1 ? "A task moved. What got in the way?" : `${why} tasks moved. What got in the way?`, [["Say why", onWhy]], false);
  }
  if (ask.kind === "night") {
    const left = todos.filter((t) => !t.completed && !t.dailyId && !t.calendarId).length;
    return row(key, `${left} left today. Where should ${left === 1 ? "it" : "they"} go?`, [["Sort them out", () => onOpen("night")]]);
  }
  if (ask.kind === "behind") return row(key, `${missed.length} blocks not done. Re-plan the rest of the day?`, [["Re-plan", () => onOpen("plan")]]);
  if (ask.kind === "ended") {
    const [t] = missed;
    const more = () => {
      scheduleTodo(t.id, { start: t.start!, duration: Math.min(24 * 60, now + MORE) - t.start! }, date);
      refresh();
      flash(`${MORE} more minutes for “${t.text}”`);
    };
    const buttons: [string, () => void][] = [["Done", () => (toggleTodo(t.id, date), refresh())]];
    // A repeat's time and day are every day's, so it can only be ticked or left.
    if (!t.dailyId) buttons.push([`+${MORE} min`, more], ["Re-plan", () => onOpen("plan")]);
    return row(key, `“${t.text}” ended at ${fmtTime(t.start! + (t.duration ?? DEFAULT_DURATION))}. Did you finish?`, buttons);
  }
  const { week, nudges } = day.attention.goals;
  if (ask.kind === "week") return row(key, `${week} ${week === 1 ? "step" : "steps"} for your goals this week. Shall we find time?`, [["Show me", () => onOpen("week")]]);
  return row(key, nudges.length ? `Shall we fit your tasks and ${nudges.length} ${nudges.length === 1 ? "goal" : "goals"} into the day?` : "Shall we fit your tasks into the day?", [["Plan my day", () => onOpen("plan")]]);
}

// The week's steps for the goals, from the strip or the timeline.
export function WeekWindow({ day, onClose }: { day: Day; onClose: () => void }) {
  return (
    <GoalWeek
      today={day.today!}
      onClose={onClose}
      onAdded={(text, added) => {
        day.refresh();
        day.flash(text, () => {
          removeGoalTasks(added);
          day.setMessage(null);
          day.refresh();
        });
      }}
    />
  );
}

// The day's plan in a window, from the strip or a notification.
export function PlanWindow({ day, onClose }: { day: Day; onClose: () => void }) {
  return (
    <Window label="Plan the day" onClose={onClose}>
      <h2 className="mb-3 text-xl font-black leading-tight [font-stretch:110%]">{missedBlocks(day.todos, day.now).length ? "Re-plan the rest of today" : "Plan today"}</h2>
      {/* From a notification the page has just opened: wait for the day's latest copy. */}
      {day.synced ? <AutoPlan todos={day.todos} date={day.today!} onApplied={day.refresh} onMessage={day.flash} onClose={onClose} framed={false} /> : <p className="text-sm text-bf-muted">Getting the latest…</p>}
    </Window>
  );
}

// The end of the day: each unfinished task gets a place, then on to planning tomorrow. Why they moved is asked after.
export function NightWindow({ day, onClose }: { day: Day; onClose: () => void }) {
  const { todos, today, refresh, removed } = day;
  const [picking, setPicking] = useState<string | null>(null);
  const left = todos.filter((t) => !t.completed && !t.dailyId && !t.calendarId);
  const move = (t: Todo, to: string) => {
    setPicking(null);
    if (!to || to <= today!) return;
    moveTodoToDate(t.id, today!, to);
    refresh();
  };
  return (
    <Window label="End of the day" onClose={onClose}>
      <h2 className="text-xl font-black leading-tight [font-stretch:110%]">{left.length ? `${left.length} left today` : "Nothing left over"}</h2>
      <ul className="mt-2">
        {left.map((t) => (
          <li key={t.id} aria-label={t.text} className="border-t border-bf-line py-2.5 first:border-t-0">
            <p className="break-words text-sm font-bold">{t.text}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <button onClick={() => move(t, shiftDate(today!, 1))} className={PRIMARY}>
                Tomorrow
              </button>
              <button onClick={() => setPicking((p) => (p === t.id ? null : t.id))} className={BTN}>
                Pick day
              </button>
              <button onClick={() => (toggleTodo(t.id, today!), refresh())} className={BTN}>
                It&apos;s done
              </button>
              <button
                onClick={() => {
                  binTodo(t.id, today!);
                  refresh();
                  removed(t, today!, `Dropped “${t.text}”`);
                }}
                className={BTN}
              >
                Drop
              </button>
              {picking === t.id && <input type="date" autoFocus min={shiftDate(today!, 1)} onChange={(e) => move(t, e.target.value)} aria-label={`Pick a day for “${t.text}”`} className="rounded-lg bg-bf-s2 px-2 py-1.5 text-xs font-bold" />}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-bf-s2 pt-3.5">
        <button
          onClick={() => {
            onClose();
            day.setDate(shiftDate(today!, 1));
          }}
          className={PRIMARY}
        >
          Plan {formatShortDate(shiftDate(today!, 1))}
        </button>
        <button onClick={onClose} className={BTN}>
          Close
        </button>
      </div>
    </Window>
  );
}
