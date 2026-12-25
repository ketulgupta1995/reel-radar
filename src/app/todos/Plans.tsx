"use client";

import { useEffect, useState } from "react";
import { getTodayDate, loadDayLog, weekday } from "@/lib/todos/todos";
import { reviewWeek } from "@/lib/todos/plannerInsights";
import { formatShortDate, useLaptop } from "./planner";
import { Goals } from "./Goals";
import { Lists } from "./Lists";
import { Events } from "./Events";
import { Review } from "./Review";

export type PlansView = "all" | "goals" | "lists" | "events" | "review";
const SECTIONS = ["all", "goals", "lists", "events"] as const;

// The Plans tab: everything bigger than a day. A phone shows one section at a time (or all three
// stacked); a laptop shows Goals | Lists | the review banner and Coming up side by side. On a Sunday,
// until the week is reviewed, a gold banner opens the weekly review; otherwise a small link does.
export function Plans({
  view,
  onView,
  onOpenDay,
  onOpenWeek,
  onMessage,
  initialList,
  initialItem,
  initialArchived,
}: {
  view: PlansView;
  onView: (v: PlansView) => void;
  onOpenDay: (date: string) => void;
  onOpenWeek: () => void;
  onMessage: (text: string) => void;
  initialList?: string;
  initialItem?: string;
  initialArchived?: boolean; // open Goals with its Archived fold open (an archived goal picked in Search)
}) {
  const laptop = useLaptop();
  const [reviewDue, setReviewDue] = useState(false);
  const [week, setWeek] = useState<{ start: string; end: string } | null>(null);
  useEffect(() => {
    const today = getTodayDate();
    setReviewDue(weekday(today) === 0 && !loadDayLog(today).reviewedAt);
    setWeek(reviewWeek(today));
  }, [view]);

  if (view === "review")
    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-36 pt-3 lg:px-6 lg:pb-12">
        <button onClick={() => onView("all")} className="self-start font-bfm text-xs text-bf-muted">
          ‹ Plans
        </button>
        <Review onDone={() => onView("all")} onOpenWeek={onOpenWeek} />
      </div>
    );

  const review =
    reviewDue && week ? (
      <section aria-label="Weekly review" className="flex flex-wrap items-center gap-3.5 rounded-[16px] bg-gold p-3.5 text-bf-ontag">
        <div className="min-w-[160px] flex-1">
          <h3 className="text-lg font-black leading-tight [font-stretch:115%]">Weekly review is ready</h3>
          <div className="mt-0.5 font-bfm text-[11.5px]">
            Look back on {formatShortDate(week.start)} – {formatShortDate(week.end)} · 3 steps · about 10 minutes
          </div>
        </div>
        <button onClick={() => onView("review")} className="rounded-[10px] bg-bf-ontag px-4 py-2.5 text-sm font-extrabold text-white">
          Start review
        </button>
      </section>
    ) : (
      <button onClick={() => onView("review")} className="self-start font-bfm text-xs font-bold underline">
        Weekly review →
      </button>
    );
  const heading = (text: string) => <h3 className="px-0.5 text-[15px] font-black uppercase [font-stretch:115%]">{text}</h3>;
  const goals = <Goals onOpenDay={onOpenDay} onMessage={onMessage} initialArchived={initialArchived} />;
  const lists = <Lists initialList={initialList} initialItem={initialItem} />;

  if (laptop)
    return (
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-6 pb-12 pt-3">
        <h2 className="text-[26px] font-black uppercase [font-stretch:125%]">Plans</h2>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-5">
          <section aria-label="Goals" className="flex min-w-0 flex-col gap-2">
            {heading("Goals")}
            {goals}
          </section>
          <section aria-label="Lists" className="flex min-w-0 flex-col gap-2">
            {heading("Lists")}
            {lists}
          </section>
          <section aria-label="Coming up" className="flex min-w-0 flex-col gap-3">
            {review}
            {heading("Coming up")}
            <Events />
          </section>
        </div>
      </div>
    );

  const all = view === "all";
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-36 pt-3">
      <h2 className="text-[26px] font-black uppercase [font-stretch:125%]">Plans</h2>
      <div role="group" aria-label="Plans view" className="flex max-w-md gap-1.5">
        {SECTIONS.map((v) => (
          <button key={v} onClick={() => onView(v)} aria-pressed={view === v} className={`flex-1 rounded-xl py-2.5 text-[13px] font-extrabold uppercase [font-stretch:115%] ${view === v ? "bg-bf-ink text-bf-bg" : "bg-bf-s1 text-bf-muted"}`}>
            {v}
          </button>
        ))}
      </div>
      {review}
      {(all || view === "goals") && (
        <section aria-label="Goals" className="flex flex-col gap-2">
          {all && heading("Goals")}
          {goals}
        </section>
      )}
      {(all || view === "lists") && (
        <section aria-label="Lists" className="flex flex-col gap-2">
          {all && heading("Lists")}
          {lists}
        </section>
      )}
      {(all || view === "events") && (
        <section aria-label="Coming up" className="flex flex-col gap-2">
          {all && heading("Coming up")}
          <Events />
        </section>
      )}
    </div>
  );
}
