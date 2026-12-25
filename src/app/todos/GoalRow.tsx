"use client";

import { goalArea } from "@/lib/todos/goals";
import type { PlacedNudge } from "@/lib/todos/goalWork";
import { fmtDuration } from "./planner";

// A goal's step offered in the day's free time: a dashed line in the goal's colour, until it's added. `more`: how many
// other goals need time too, which a tap shows.
export function GoalRow({ nudge: n, more, onMore, onAdd }: { nudge: PlacedNudge; more: number; onMore: () => void; onAdd: () => void }) {
  return (
    <section aria-label={`Offer: ${n.goal.name}`} className="flex min-h-[54px] items-center gap-1.5 rounded-[14px] border-2 border-dashed py-1 pl-3 pr-1.5 lg:min-h-11 lg:rounded-xl" style={{ borderColor: goalArea(n.goal.area)?.color ?? "currentColor" }}>
      <p className="min-w-0 flex-1 lg:flex lg:flex-wrap lg:items-center lg:gap-x-3">
        <span className="block break-words text-[15px] font-extrabold leading-tight">
          {n.work.text}, {fmtDuration(n.minutes)}?
        </span>
        <span className="block break-words font-bfm text-[11px] text-bf-muted">{n.work.times === 0 || n.why.startsWith("due") ? `${n.goal.name} · ${n.why}` : n.why}</span>
      </p>
      {more > 0 && (
        <button onClick={onMore} aria-label={`${more} more ${more === 1 ? "goal needs" : "goals need"} time`} className="grid h-11 min-w-10 shrink-0 place-items-center text-[13px] font-extrabold lg:h-9">
          <span className="rounded-lg bg-bf-s2 px-2 py-1">+{more}</span>
        </button>
      )}
      <button onClick={onAdd} aria-label={`Add “${n.work.text}”`} className="min-h-10 shrink-0 rounded-[10px] bg-bf-ink px-3.5 text-[13px] font-extrabold text-bf-bg lg:min-h-8">
        Add
      </button>
    </section>
  );
}
