"use client";

import { useEffect, useMemo, useState } from "react";
import { PREP_PREFIX } from "@/lib/todos/eventPrep";
import { holidaysIn, holidaysKnown, longWeekends } from "@/lib/todos/holidays";
import { activeGoals, loadEvents } from "@/lib/todos/plannerSettings";
import { getTodayDate, loadAllTodos, shiftDate, syncPlanner, weekday } from "@/lib/todos/todos";
import { MARK_KINDS, yearMarks, type Mark, type MarkKind } from "@/lib/todos/yearView";
import { SYNC_EVENT } from "@/lib/sync";
import { DAY_NAMES, formatShortDate, useLaptop } from "./planner";

// Which kinds are hidden, on this device.
const HIDE_KEY = "reel-radar-planner-year-hide";
const STYLE: Record<MarkKind, string> = {
  event: "bg-gold text-bf-ontag",
  holiday: "bg-bf-water text-bf-water-ink",
  deadline: "bg-bf-late text-white",
  goal: "bg-bf-ink text-bf-bg",
};
const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const LONG = new Intl.DateTimeFormat("en-US", { month: "long" });
const readHidden = (): MarkKind[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDE_KEY) ?? "[]");
    return MARK_KINDS.map((k) => k.id).filter((k) => Array.isArray(raw) && raw.includes(k));
  } catch {
    return [];
  }
};

// Calendar › Year: twelve small months, each with its events, holidays, deadlines and goal dates listed beside it, and
// the year's long weekends. A line opens its day, a month's name opens that month. This year's past months are folded.
export function Year({ year, onOpenDay, onOpenMonth }: { year: number; onOpenDay: (date: string) => void; onOpenMonth: (date: string) => void }) {
  const laptop = useLaptop();
  const [marks, setMarks] = useState<Mark[] | null>(null);
  const [hidden, setHidden] = useState<MarkKind[]>([]);
  const today = getTodayDate();
  useEffect(() => setHidden(readHidden()), []);
  useEffect(() => {
    // An event's own "get ready" tasks are due on its day, so they'd only repeat it.
    const read = () => setMarks(yearMarks(year, { events: loadEvents(), days: loadAllTodos(), goals: activeGoals(), skip: (id) => id.startsWith(PREP_PREFIX) }));
    read();
    // The year's months are read once, without those fetched a moment ago, and not kept in sync after that.
    void syncPlanner(Array.from({ length: 12 }, (_, m) => `${year}-${String(m + 1).padStart(2, "0")}-01`));
    window.addEventListener(SYNC_EVENT, read);
    return () => window.removeEventListener(SYNC_EVENT, read);
  }, [year]);
  const breaks = useMemo(() => longWeekends(holidaysIn(year)), [year]);
  if (!marks) return null;

  const toggle = (k: MarkKind) => {
    const next = hidden.includes(k) ? hidden.filter((h) => h !== k) : [...hidden, k];
    setHidden(next);
    localStorage.setItem(HIDE_KEY, JSON.stringify(next));
  };
  const shown = marks.filter((m) => !hidden.includes(m.kind));
  const months = Array.from({ length: 12 }, (_, m) => `${year}-${String(m + 1).padStart(2, "0")}`);
  const past = today.startsWith(`${year}-`) ? months.filter((m) => m < today.slice(0, 7)) : [];
  const ahead = breaks.filter((b) => b.to >= today);
  const grid = (list: string[]) => (
    <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {list.map((m) => (
        <MonthCard key={m} month={m} today={today} marks={shown.filter((x) => x.date.startsWith(m))} onOpenDay={onOpenDay} onOpenMonth={onOpenMonth} />
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Show on the year" className="flex flex-wrap gap-1.5">
        {MARK_KINDS.map((k) => {
          const on = !hidden.includes(k.id);
          return (
            <button key={k.id} onClick={() => toggle(k.id)} aria-pressed={on} className={`flex min-h-9 items-center gap-1.5 rounded-lg bg-bf-s1 px-2.5 text-xs font-bold ${on ? "" : "text-bf-muted line-through"}`}>
              <span aria-hidden className={`h-3 w-3 rounded ${on ? STYLE[k.id] : "border border-bf-line"}`} />
              {k.label}
            </button>
          );
        })}
      </div>
      {!holidaysKnown(year) && <p className="font-bfm text-[11px] text-bf-muted">Only the holidays with a fixed date are known for {year}.</p>}
      {ahead.length > 0 && !hidden.includes("holiday") && (
        <details open={laptop} className="rounded-[16px] bg-bf-s1 px-3.5 py-3">
          <summary className="cursor-pointer select-none text-sm font-extrabold">Long weekends · {ahead.length}</summary>
          <ul aria-label="Long weekends" className="mt-2 grid gap-x-5 gap-y-1 md:grid-cols-2 xl:grid-cols-3">
            {ahead.map((b) => (
              <li key={`${b.from}${b.takeOff ?? ""}`}>
                <button onClick={() => onOpenDay(b.from)} className="flex min-h-11 w-full items-center gap-2.5 text-left text-sm">
                  <span className="w-8 shrink-0 font-bfm text-lg font-black">{b.days}d</span>
                  <span className="min-w-0">
                    <b className="block truncate">{b.names.join(", ")}</b>
                    <span className="block font-bfm text-[11px] text-bf-muted">
                      {formatShortDate(b.from)} – {formatShortDate(b.to)}
                      {b.takeOff && ` · take ${DAY_NAMES[weekday(b.takeOff)]} ${formatShortDate(b.takeOff)} off`}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {past.length > 0 && (
        <details>
          <summary className="cursor-pointer select-none font-bfm text-[11px] uppercase tracking-[.06em] text-bf-muted">Earlier this year · {past.length}</summary>
          <div className="mt-2">{grid(past)}</div>
        </details>
      )}
      {grid(months.filter((m) => !past.includes(m)))}
      {!hidden.includes("holiday") && <p className="font-bfm text-[11px] text-bf-muted">Holidays are the central government&apos;s list for Delhi. Your state or office may differ, and Eid, Muharram and Milad can move by a day.</p>}
    </div>
  );
}

function MonthCard({ month, today, marks, onOpenDay, onOpenMonth }: { month: string; today: string; marks: Mark[]; onOpenDay: (date: string) => void; onOpenMonth: (date: string) => void }) {
  const first = `${month}-01`;
  const name = LONG.format(new Date(first + "T00:00:00"));
  const length = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  return (
    <section aria-label={`${name} ${month.slice(0, 4)}`} className="flex gap-3.5 rounded-[16px] bg-bf-s1 p-3">
      <div className="shrink-0">
        <button onClick={() => onOpenMonth(first)} aria-label={`Open ${name}`} className="mb-1 min-h-8 text-left text-[15px] font-black uppercase [font-stretch:115%]">
          {name} ›
        </button>
        <div aria-hidden className="grid grid-cols-[repeat(7,20px)] gap-px text-center font-bfm text-[10px] leading-5">
          {LETTERS.map((l, i) => (
            <span key={i} className="text-bf-muted">
              {l}
            </span>
          ))}
          {Array.from({ length: (weekday(first) + 6) % 7 }, (_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {Array.from({ length }, (_, i) => {
            const date = shiftDate(first, i);
            const mark = marks.find((m) => m.date === date);
            return (
              <span key={date} className={`rounded-[5px] ${mark ? `font-bold ${STYLE[mark.kind]}` : date < today ? "text-bf-muted" : ""} ${date === today ? "outline outline-2 outline-bf-ink" : ""}`}>
                {i + 1}
              </span>
            );
          })}
        </div>
      </div>
      {marks.length ? (
        <ul className="flex min-w-0 flex-1 flex-col">
          {marks.map((m) => (
            <li key={m.key}>
              <button onClick={() => onOpenDay(m.date)} aria-label={`${m.text}, ${formatShortDate(m.date)}, ${m.kind}`} className={`flex min-h-9 w-full items-center gap-1.5 text-left text-[13px] font-semibold ${m.date < today ? "opacity-60" : ""}`}>
                <span className={`w-6 shrink-0 rounded-[5px] text-center font-bfm text-[11px] font-bold leading-5 ${STYLE[m.kind]}`}>{Number(m.date.slice(8))}</span>
                <span className="line-clamp-2 min-w-0 break-words leading-tight">
                  {m.emoji ? `${m.emoji} ` : ""}
                  {m.text}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="self-center text-xs text-bf-muted">Nothing marked</p>
      )}
    </section>
  );
}
