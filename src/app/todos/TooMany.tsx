"use client";

import { goalArea } from "@/lib/todos/goals";
import { smaller, targetLabel, weeklyNeed, type Load } from "@/lib/todos/goalWork";
import type { Goal } from "@/lib/todos/plannerSettings";
import { getTodayDate } from "@/lib/todos/todos";
import { Choice } from "./GoalSource";
import { fmtDuration, formatShortDate } from "./planner";

export type Fit = "later" | "smaller" | "asis";

const round = (n: number) => fmtDuration(Math.max(5, Math.round(n / 5) * 5));

// Before a new goal is saved: all goals together ask for more than usually gets done. What to do about the new one.
export function TooMany({ goal, load, later, fit, onFit }: { goal: Goal; load: Load; later: string | null; fit: Fit; onFit: (f: Fit) => void }) {
  const today = getTodayDate();
  const most = Math.max(...load.rows.map((r) => r.minutes));
  const mine = weeklyNeed(goal, today);
  const less = smaller(goal);
  const others = load.rows.length - 1;
  return (
    <>
      <section aria-label="Time goals need" className="rounded-[14px] bg-bf-s2 p-3.5">
        <div className="flex gap-6">
          <p className="flex-1">
            <span className="block font-bfm text-[11px] text-bf-muted">All goals need</span>
            <span className="text-2xl font-black [font-stretch:110%]">{round(load.total)}</span>
          </p>
          {load.usual !== null && (
            <p className="flex-1">
              <span className="block font-bfm text-[11px] text-bf-muted">You usually do</span>
              <span className="text-2xl font-black [font-stretch:110%]">{round(load.usual)}</span>
            </p>
          )}
        </div>
        <p className="mt-1 text-xs text-bf-muted">{load.usual !== null ? "A week, from what you finished for your goals in the last 8 weeks" : "A week. That's more than an hour a day, which is a lot to start with"}</p>
        <ul className="mt-2.5 flex flex-col gap-1.5">
          {load.rows.map((r) => (
            <li key={r.goal.id} className={`flex items-center gap-2 text-[13px] ${r.goal.id === goal.id ? "font-black" : "font-semibold"}`}>
              <span className="w-28 shrink-0 truncate sm:w-44">
                {r.goal.name}
                {r.goal.id === goal.id && " (new)"}
              </span>
              <span aria-hidden className="flex-1">
                <span className="block h-4 rounded" style={{ width: `${(r.minutes / most) * 100}%`, background: goalArea(r.goal.area)?.color ?? "#f6c453" }} />
              </span>
              <span className="w-16 shrink-0 text-right font-bfm text-[11px]">{round(r.minutes)}</span>
            </li>
          ))}
        </ul>
      </section>
      <div role="radiogroup" aria-label="What about the new one?" className="flex flex-col gap-1.5">
        <h3 className="text-base font-black">What about the new one?</h3>
        {later && <Choice on={fit === "later"} title={`Start it on ${formatShortDate(later)}`} note={`${others} ${others === 1 ? "goal" : "goals"} until then: ${round(load.total - mine)} a week`} onPick={() => onFit("later")} />}
        <Choice on={fit === "smaller"} title="Make it smaller" note={`${less.target && less.target !== goal.target ? `${targetLabel(less, less.target)}, ` : "Half as often, "}${round(load.total - mine + weeklyNeed(less, today))} a week in all`} onPick={() => onFit("smaller")} />
        <Choice on={fit === "asis"} title="Add it as it is" note="You can change it any time" onPick={() => onFit("asis")} />
      </div>
    </>
  );
}
