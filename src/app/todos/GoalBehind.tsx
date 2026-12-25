"use client";

import { useState } from "react";
import { goalArea } from "@/lib/todos/goals";
import { targetLabel, type Stuck } from "@/lib/todos/goalWork";
import { patchGoal, setGoalArchived, type Goal } from "@/lib/todos/plannerSettings";
import { whyOf } from "@/lib/todos/postpone";
import { getTodayDate, shiftDate } from "@/lib/todos/todos";
import { Choice } from "./GoalSource";
import { Icon } from "./Icon";
import { fmtDuration, formatShortDate } from "./planner";
import { FIELD, FOOT, WIDE } from "./TaskDetails";
import { Window } from "./Window";

type Pick = "smaller" | "restage" | "longer" | "keep" | "pause" | "go";
const SETTLE = 21; // days a change gets before the planner asks again

const monthYear = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

// A goal that has been behind for 3 weeks: what could be done about it, asked once, then not again until later.
export function GoalBehind({ goal, stuck, onClose, onDone, onSteps }: { goal: Goal; stuck: Stuck; onSteps: () => void; onClose: () => void; onDone: (message: string) => void }) {
  const today = getTodayDate();
  const [pick, setPick] = useState<Pick>(stuck.habits?.missed ? "keep" : stuck.smaller !== undefined ? "smaller" : stuck.restage ? "restage" : stuck.longer ? "longer" : "keep");
  const [until, setUntil] = useState(`${shiftDate(`${today.slice(0, 7)}-28`, 5).slice(0, 7)}-01`);
  const target = goal.target === undefined ? "it" : targetLabel(goal, goal.target);
  const later = shiftDate(today, SETTLE);
  const change = () => {
    if (pick === "pause" && !(until > today)) return;
    if (pick === "go") setGoalArchived(goal.id, true);
    else if (pick === "smaller") patchGoal(goal.id, { target: stuck.smaller, askAfter: later });
    else if (pick === "restage") patchGoal(goal.id, { stages: stuck.restage, askAfter: later });
    else if (pick === "longer") patchGoal(goal.id, { by: stuck.longer, askAfter: later });
    else if (pick === "pause") patchGoal(goal.id, { pausedUntil: until, askAfter: shiftDate(until, SETTLE) });
    else patchGoal(goal.id, { askAfter: later });
    onDone(pick === "go" ? `Archived “${goal.name}”` : pick === "pause" ? `Paused “${goal.name}” until ${formatShortDate(until)}` : pick === "keep" ? `Kept “${goal.name}” as it is` : `Changed “${goal.name}”`);
    onClose();
  };
  const wait = () => {
    patchGoal(goal.id, { askAfter: shiftDate(today, 7) });
    onClose();
  };
  const times = stuck.putOff === 1 ? "once" : `${stuck.putOff} times`;
  const why = whyOf(stuck.why ?? "")?.label;
  return (
    <Window label="A goal that stays behind" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <h2 className="min-w-0 flex-1 break-words text-2xl font-black leading-tight [font-stretch:110%]">
            {goal.name} has been behind for {stuck.weeks >= 8 ? "8 weeks or more" : `${stuck.weeks} weeks`}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>
        <div className="rounded-[14px] bg-bf-s2 p-3.5">
          <p className="text-[15px] font-extrabold">{stuck.verdict.label}</p>
          {stuck.verdict.fraction !== null && (
            <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bf-line">
              <div className="h-full" style={{ width: `${Math.round(stuck.verdict.fraction * 100)}%`, background: goalArea(goal.area)?.color ?? "currentColor" }} />
            </div>
          )}
          {stuck.verdict.forecast && <p className="mt-1.5 text-[13px] font-semibold">{stuck.verdict.forecast}</p>}
          {stuck.putOff > 0 && (
            <p className="mt-1 text-[13px] text-bf-muted">
              You put its steps off {times}
              {why ? `, mostly “${why}”` : ""}.
            </p>
          )}
        </div>
        {stuck.habits && (
          <div className="flex flex-col items-start gap-1.5 text-[13px]">
            <p className="break-words font-bold">
              {stuck.habits.missed
                ? `${stuck.habits.missed.item.label} was done about ${stuck.habits.missed.done} of ${stuck.habits.missed.of} days a week. Start there before you change the goal.`
                : "You kept your habits, but that hasn't been enough. Try changing the plan: one more habit, or more of one."}
            </p>
            <button type="button" onClick={() => (onClose(), onSteps())} className="min-h-9 font-bold underline underline-offset-4">
              Change the habits
            </button>
          </div>
        )}
        <div role="radiogroup" aria-label="What do you want to do?" className="flex flex-col gap-1.5">
          <h3 className="text-base font-black">What do you want to do?</h3>
          {stuck.smaller !== undefined && <Choice on={pick === "smaller"} title={`Make it ${targetLabel(goal, stuck.smaller)}`} note={goal.kind === "habit" ? ((stuck.verdict.reaches ?? 0) >= 1 ? `What you manage in most ${goal.per ?? "week"}s` : "A small start you can build on") : `Your speed now gets you there${goal.by ? ` by ${formatShortDate(goal.by)}` : ""}`} onPick={() => setPick("smaller")} />}
          {stuck.restage && <Choice on={pick === "restage"} title="Give the open stages new dates" note={`Spread from today to ${formatShortDate(goal.by!)}`} onPick={() => setPick("restage")} />}
          {stuck.longer && <Choice on={pick === "longer"} title={`Keep ${target}, give it longer`} note={stuck.verdict.reachedOn === stuck.longer ? `At this speed: about ${monthYear(stuck.longer)}` : `Until ${formatShortDate(stuck.longer)}, ${stuck.longer.slice(0, 4)}`} onPick={() => setPick("longer")} />}
          <Choice on={pick === "keep"} title={goal.by ? `Keep ${target} by ${formatShortDate(goal.by)}` : `Keep ${target}`} note={stuck.minutes > 0 ? `Needs about ${fmtDuration(stuck.minutes)} a week from now on` : "Nothing changes"} onPick={() => setPick("keep")} />
          <Choice on={pick === "pause"} title="Pause it" note="It stops asking until the day you choose" onPick={() => setPick("pause")}>
            <input type="date" min={shiftDate(today, 1)} value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Pause until" className={`${FIELD} bg-bf-bg`} />
          </Choice>
          <Choice on={pick === "go"} title="Let it go" note="Moves to Archived. Nothing is deleted" onPick={() => setPick("go")} />
        </div>
        <div className={`flex gap-2 border-t border-bf-s2 pt-3.5 ${FOOT}`}>
          <button type="button" onClick={wait} className={`${WIDE} bg-bf-s2`}>
            Ask next week
          </button>
          <span className="flex-1" />
          <button type="button" onClick={change} className={`${WIDE} bg-bf-ink text-bf-bg`}>
            {pick === "keep" ? "Keep goal" : "Change goal"}
          </button>
        </div>
      </div>
    </Window>
  );
}
