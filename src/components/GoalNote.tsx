"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { GoalPlan } from "@/lib/todos/goals";

// The Planner goal an app works towards, in one line on that app's home: how far it is, and why it matters. Nothing shows
// without such a goal on this device. The Planner's code loads only here and on demand, and it is asked to sync only when
// there is a goal. A Money goal shows as a percentage, never an amount, so "Hide amounts" has nothing to hide.
export function GoalNote({ source, className = "" }: { source: NonNullable<GoalPlan["source"]>; className?: string }) {
  const [note, setNote] = useState<{ name: string; how: string; why?: string } | null>(null);
  useEffect(() => {
    if (!localStorage.getItem("reel-radar-planner-settings")?.includes(`"${source}"`)) return;
    let on = true;
    void (async () => {
      const [{ measuredGoals, refreshGoalLinks }, { goalStart, judgeGoal }, { fromMoney }, { activeGoals }, { getTodayDate }] = await Promise.all([
        import("@/lib/todos/goalLinks"), import("@/lib/todos/goalProgress"), import("@/lib/todos/goals"), import("@/lib/todos/plannerSettings"), import("@/lib/todos/todos"),
      ]);
      const show = () => {
        if (!on) return;
        const today = getTodayDate();
        const g = activeGoals().find((x) => x.source === source && !x.doneAt && !(x.by && x.by < today));
        const v = g && judgeGoal(g, { logs: {}, items: [], today, measured: measuredGoals()[g.id] });
        const how = !g || !v ? "" : goalStart(g) > today ? "Starts soon" : fromMoney(g) ? (v.fraction === null ? "" : `${Math.round(v.fraction * 100)}% there`) : v.label;
        setNote(g ? { name: g.name, how, why: g.why } : null);
      };
      show();
      await refreshGoalLinks();
      show();
    })().catch((err) => console.error("[GoalNote] Reading the goal failed", err));
    return () => {
      on = false;
    };
  }, [source]);
  if (!note) return null;
  return (
    <Link href="/todos#plans/goals" aria-label={`Your goal: ${note.name}`} className={`block rounded-2xl bg-bf-s1 px-3.5 py-2.5 text-sm ${className}`}>
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <b className="min-w-0 break-words font-extrabold">{note.name}</b>
        {note.how && <span className="shrink-0 font-bold text-gold">{note.how}</span>}
      </span>
      {note.why && <span className="block break-words text-[13px] text-bf-muted">{note.why}</span>}
    </Link>
  );
}
