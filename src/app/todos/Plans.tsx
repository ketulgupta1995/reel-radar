"use client";

import { useEffect, useState } from "react";
import { getTodayDate, loadDayLog, weekday } from "@/lib/todos/todos";
import { reviewWeek } from "@/lib/todos/plannerInsights";
import { activeLists, useListsSync } from "@/lib/todos/lists";
import { upcoming } from "@/lib/todos/plannerEvents";
import { useEvents, useGoals } from "@/lib/todos/plannerSettings";
import { formatShortDate, useLaptop } from "./planner";
import { Goals } from "./Goals";
import { Lists } from "./Lists";
import { Events } from "./Events";
import { Review } from "./Review";

export type PlansView = "all" | "goals" | "lists" | "events" | "review";
const SECTIONS = ["all", "goals", "lists", "events"] as const;

// The Plans tab: everything bigger than a day. A phone shows one section at a time (or all three
// stacked); a laptop shows one at a time in two halves, rows and the picked one (Goals first, for "all"). On a Sunday,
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
        <button onClick={() => onView("all")} className="self-start text-xs text-bf-muted">
          ‹ Plans
        </button>
        <Review onDone={() => onView("all")} onOpenWeek={onOpenWeek} />
      </div>
    );

  const review =
    reviewDue && week ? (
      <section aria-label="Weekly review" className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-bf-s1 p-3.5">
        <div className="min-w-[160px] flex-1">
          <h3 className="text-lg font-black leading-tight [font-stretch:115%]">Weekly review is ready</h3>
          <div className="mt-0.5 text-xs">
            Look back on {formatShortDate(week.start)} – {formatShortDate(week.end)} · 3 steps · about 10 minutes
          </div>
        </div>
        <button onClick={() => onView("review")} className="rounded-lg bg-gold px-4 py-2.5 text-sm font-extrabold text-bf-ontag">
          Start review
        </button>
      </section>
    ) : (
      <button onClick={() => onView("review")} className="self-start text-xs font-bold underline">
        Weekly review →
      </button>
    );
  const heading = (text: string) => <h3 className="px-0.5 text-[15px] font-black uppercase [font-stretch:115%]">{text}</h3>;
  const goals = <Goals onOpenDay={onOpenDay} onMessage={onMessage} initialArchived={initialArchived} />;
  const lists = <Lists initialList={initialList} initialItem={initialItem} />;

  if (laptop) return <LaptopPlans view={view === "all" ? "goals" : view} onView={onView} banner={reviewDue && week ? review : null} onOpenDay={onOpenDay} onMessage={onMessage} initialList={initialList} initialItem={initialItem} initialArchived={initialArchived} />;

  const all = view === "all";
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-36 pt-3">
      <h2 className="text-[26px] font-black uppercase [font-stretch:125%]">Plans</h2>
      <div role="group" aria-label="Plans view" className="flex max-w-md gap-1.5">
        {SECTIONS.map((v) => (
          <button key={v} onClick={() => onView(v)} aria-pressed={view === v} className={`flex-1 rounded-xl py-2.5 text-[13px] font-extrabold capitalize ${view === v ? "bg-bf-ink text-bf-bg" : "bg-bf-s1 text-bf-muted"}`}>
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

type Section = "goals" | "lists" | "events";
const NEW: Record<Section, string> = { goals: "New goal", lists: "New list", events: "New event" };

function LaptopPlans({ view, onView, banner, onOpenDay, onMessage, initialList, initialItem, initialArchived }: { view: Section; onView: (v: PlansView) => void; banner: React.ReactNode; onOpenDay: (date: string) => void; onMessage: (text: string) => void; initialList?: string; initialItem?: string; initialArchived?: boolean }) {
  const [adding, setAdding] = useState(false); // the header's New button, for the section shown
  const [lists, setLists] = useState(0);
  const goals = useGoals().filter((g) => !g.doneAt && !g.archivedAt).length;
  const coming = upcoming(useEvents(), getTodayDate());
  const countLists = () => setLists(activeLists().length);
  useEffect(countLists, []);
  useListsSync(countLists);
  const next = coming[0];
  const go = (v: PlansView) => {
    setAdding(false);
    onView(v);
  };
  const button = "min-h-9 rounded-lg bg-bf-s2 px-3 text-[13px] font-extrabold";
  const count = { goals, lists, events: coming.length };
  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-6 pb-12 pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-[26px] font-black uppercase [font-stretch:125%]">Plans</h2>
        <div role="group" aria-label="Plans view" className="flex gap-1.5">
          {(["goals", "lists", "events"] as const).map((v) => (
            <button key={v} onClick={() => go(v)} aria-pressed={view === v} className={`min-h-9 rounded-xl px-5 text-[13px] font-extrabold ${view === v ? "bg-bf-ink text-bf-bg" : "bg-bf-s1 text-bf-muted"}`}>
              <span className="capitalize">{v}</span> <span className="font-semibold opacity-80">{count[v]}</span>
            </button>
          ))}
        </div>
        <span className="ml-auto flex gap-2">
          {!banner && (
            <button onClick={() => go("review")} className={button}>
              Weekly review
            </button>
          )}
          <button onClick={() => setAdding(true)} className={button}>
            {NEW[view]}
          </button>
        </span>
      </div>
      {banner}
      {view === "goals" ? (
        <Goals
          split
          adding={adding}
          onAdding={setAdding}
          onOpenDay={onOpenDay}
          onMessage={onMessage}
          initialArchived={initialArchived}
          nextEvent={
            next && (
              <button onClick={() => go("events")} className="min-h-9 text-left text-sm text-bf-muted">
                Next event: <b className="text-bf-ink underline underline-offset-2">{next.event.name}</b>, {next.days === 0 ? "today" : next.days === 1 ? "tomorrow" : `${next.days} days`}
              </button>
            )
          }
        />
      ) : view === "lists" ? (
        <Lists split adding={adding} onAdding={setAdding} onCount={setLists} initialList={initialList} initialItem={initialItem} />
      ) : (
        <Events split adding={adding} onAdding={setAdding} />
      )}
    </div>
  );
}
