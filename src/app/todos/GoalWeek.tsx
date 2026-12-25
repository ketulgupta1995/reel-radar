"use client";

import { useEffect, useMemo, useState } from "react";
import { dayWindow } from "@/lib/todos/autoSchedule";
import type { CalEvent } from "@/lib/todos/calendarIcs";
import { goalArea, type GoalWork } from "@/lib/todos/goals";
import { addGoalTask, answerWeek, goalContext, weekSessions } from "@/lib/todos/goalSteps";
import { busyOf, firstFree, planWeek, usualStart, type PlacedSession, type PlanDay, type Session } from "@/lib/todos/goalWork";
import { activeGoals, type Goal } from "@/lib/todos/plannerSettings";
import { DEFAULT_DURATION, weekOf } from "@/lib/todos/reminders";
import { loadAllDayLogs, previewTodosWithDaily, syncPlanner } from "@/lib/todos/todos";
import { eventsOnDays } from "./CalendarLink";
import { Icon } from "./Icon";
import { clampStart, DAY_NAMES, fmtDuration, fmtTime, fromInputTime, toInputTime, useLaptop } from "./planner";
import { BTN, FIELD, FOOT, PRIMARY, WIDE } from "./TaskDetails";
import { Window } from "./Window";

const SHORT = 10; // minutes "Shorten" gives a step that doesn't fit
const colour = (g: Goal) => goalArea(g.area)?.color ?? "#e66767";
const dayName = (d: string) => DAY_NAMES[new Date(`${d}T00:00:00`).getDay()];
const group = (s: Session) => `${s.goal.id}:${s.work.id}`;

type Loaded = { days: PlanDay[]; notes: Record<string, string[]>; sessions: Session[]; usual: Record<string, number> };

// Reads the rest of the week: its tasks (repeats too), its calendar events, and what the goals still need.
async function read(today: string): Promise<Loaded> {
  const dates = weekOf(today).filter((d) => d >= today);
  const [events] = await Promise.all([eventsOnDays(dates), syncPlanner(dates)]);
  const now = new Date();
  const logs = loadAllDayLogs();
  const notes: Record<string, string[]> = {};
  const days = dates.map((date): PlanDay => {
    const window = dayWindow(logs, date);
    const todos = previewTodosWithDaily(date).filter((t) => !t.completed);
    const made = new Set(todos.map((t) => t.calendarId));
    const day0 = new Date(`${date}T00:00`).getTime();
    const minute = (ms: number) => Math.max(0, Math.min(24 * 60, (ms - day0) / 60000));
    const others = (events[date] ?? []).filter((e: CalEvent) => e.allDay || !e.id || !made.has(e.id));
    const timed = others.filter((e) => !e.allDay).map((e) => ({ from: minute(e.start), to: minute(e.end), title: e.title })).filter((e) => e.to > e.from);
    const blocks = todos.filter((t) => t.start !== undefined).sort((a, b) => a.start! - b.start!);
    notes[date] = [
      ...others.filter((e) => e.allDay).map((e) => `${e.title}, all day`),
      ...[...timed.map((e) => ({ at: e.from, text: `${e.title} ${fmtTime(Math.round(e.from))}` })), ...blocks.map((t) => ({ at: t.start!, text: `${t.text} ${fmtTime(t.start!)}` }))].sort((a, b) => a.at - b.at).map((x) => x.text),
    ];
    return {
      date,
      from: date === today ? Math.max(window.from, now.getHours() * 60 + now.getMinutes()) : window.from,
      to: window.to,
      busy: [...busyOf(todos), ...timed],
      untimed: todos.filter((t) => t.start === undefined).reduce((n, t) => n + (t.duration ?? DEFAULT_DURATION), 0),
    };
  });
  const ctx = goalContext(today);
  const usual: Record<string, number> = {};
  for (const g of activeGoals()) {
    const at = usualStart(g, ctx);
    if (at !== undefined) usual[g.id] = at;
  }
  return { days, notes, sessions: weekSessions(ctx, today), usual };
}

// The week's steps from the goals, put into the free time that calendar events and tasks leave. Any step can be taken
// out or moved; nothing is saved until it's added.
export function GoalWeek({ today, onClose, onAdded }: { today: string; onClose: () => void; onAdded: (message: string, added: { id: string; date: string }[]) => void }) {
  const laptop = useLaptop();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [out, setOut] = useState<Set<string>>(new Set()); // steps taken out, by goal and step
  const [short, setShort] = useState(false);
  const [left, setLeft] = useState(false); // "Leave them out" was picked
  const [moved, setMoved] = useState<Record<string, { date: string; start: number } | null>>({}); // changed by hand; null = this one is out
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let on = true;
    read(today).then((l) => on && setLoaded(l));
    return () => {
      on = false;
    };
  }, [today]);

  const plan = useMemo(() => {
    if (!loaded) return null;
    const wanted = loaded.sessions.filter((s) => !out.has(group(s)));
    const first = planWeek(wanted, loaded.days, loaded.usual);
    if (!short || !first.unplaced.length) return first;
    // The ones that didn't fit try again in 10 minutes, around what did.
    const days = loaded.days.map((d) => ({ ...d, busy: [...d.busy, ...first.placed.filter((p) => p.date === d.date).map((p) => ({ from: p.start, to: p.start + p.minutes }))] }));
    const again = planWeek(first.unplaced.map((s) => ({ ...s, minutes: Math.min(SHORT, s.minutes) })), days, loaded.usual);
    return { placed: [...first.placed, ...again.placed], unplaced: again.unplaced };
  }, [loaded, out, short]);

  const steps = new Map<string, { goal: Goal; work: GoalWork; n: number }>();
  for (const s of loaded?.sessions ?? []) steps.set(group(s), { goal: s.goal, work: s.work, n: (steps.get(group(s))?.n ?? 0) + 1 });
  const placed = (plan?.placed ?? []).flatMap((p): PlacedSession[] => (moved[p.key] === null ? [] : [{ ...p, ...moved[p.key] }])).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const unplaced = plan?.unplaced ?? [];
  const status = (key: string) => {
    if (out.has(key)) return "You took it out this week";
    const mine = placed.filter((p) => group(p) === key);
    const no = unplaced.filter((p) => group(p) === key).length;
    if (!mine.length) return no ? (no === 1 ? "Doesn't fit" : `None of the ${no} fit`) : "Taken out";
    if (no) return `${mine.length} placed, ${no} ${no === 1 ? "doesn't" : "don't"} fit`;
    return mine.length === 1 ? `Placed on ${dayName(mine[0].date)}` : `All ${mine.length} placed`;
  };
  const toggle = (key: string) =>
    setOut((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const move = (key: string, to: { date?: string; start?: number }) => {
    const p = placed.find((x) => x.key === key);
    if (!p) return;
    const day = loaded!.days.find((d) => d.date === (to.date ?? p.date))!;
    // On another day: the same time when that's free, else the nearest time after it, else the first free one.
    const busy = [...day.busy, ...placed.filter((x) => x.key !== key && x.date === day.date).map((x) => ({ from: x.start, to: x.start + x.minutes }))];
    const free = () => firstFree(busy, p.minutes, Math.max(day.from, p.start), day.to) ?? firstFree(busy, p.minutes, day.from, day.to) ?? p.start;
    setMoved((m) => ({ ...m, [key]: { date: day.date, start: clampStart(to.start ?? (to.date && to.date !== p.date ? free() : p.start), p.minutes) } }));
  };
  const notNow = () => {
    answerWeek(today);
    onClose();
  };
  const add = () => {
    if (saving || !placed.length) return;
    setSaving(true);
    const added = placed.map((p) => ({ id: addGoalTask(p.date, p.goal, p.work, p.minutes, p.start), date: p.date }));
    answerWeek(today);
    onAdded(`Added ${added.length} ${added.length === 1 ? "step" : "steps"} to your week`, added);
    onClose();
  };
  const missed = new Map<string, number>();
  for (const s of unplaced) missed.set(s.work.text, (missed.get(s.work.text) ?? 0) + 1);
  const opened = placed.find((p) => p.key === open);

  const chip = (p: PlacedSession) => (
    <button
      key={p.key}
      draggable={laptop}
      onDragStart={(e) => e.dataTransfer.setData("text/goal-step", p.key)}
      onClick={() => setOpen((o) => (o === p.key ? null : p.key))}
      aria-expanded={open === p.key}
      aria-label={`${p.work.text}, ${dayName(p.date)} ${fmtTime(p.start)}`}
      className={`min-h-10 min-w-0 max-w-full rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-extrabold text-bf-ontag ${open === p.key ? "ring-2 ring-bf-ink" : ""}`}
      style={{ background: colour(p.goal) }}
    >
      <span className="break-words">{p.work.text}</span> <span className="whitespace-nowrap font-bfm text-[11px] font-medium lg:block">{fmtTime(p.start)}</span>
    </button>
  );
  const editor = opened && (
    <div role="group" aria-label={`Change “${opened.work.text}”`} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-bf-s2 p-2.5">
      <span className="min-w-0 flex-1 basis-32 break-words text-sm font-bold">
        {opened.work.text}
        <small className="block text-xs font-normal text-bf-muted">{opened.goal.name}</small>
      </span>
      <select value={opened.date} onChange={(e) => move(opened.key, { date: e.target.value })} aria-label="Day" className={`${FIELD} bg-bf-bg`}>
        {loaded!.days.map((d) => (
          <option key={d.date} value={d.date}>
            {dayName(d.date)} {Number(d.date.slice(8))}
          </option>
        ))}
      </select>
      <input type="time" step={900} value={toInputTime(opened.start)} onChange={(e) => move(opened.key, { start: fromInputTime(e.target.value) ?? opened.start })} aria-label="Time" className={`${FIELD} bg-bf-bg`} />
      <button
        onClick={() => {
          setMoved((m) => ({ ...m, [opened.key]: null }));
          setOpen(null);
        }}
        className={`${BTN} bg-bf-bg`}
      >
        Take it out
      </button>
    </div>
  );

  return (
    <Window label="This week, from your goals" onClose={onClose}>
      <div className="flex flex-col gap-3.5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-black leading-tight [font-stretch:110%]">This week, from your goals</h2>
            <p className="mt-1 text-[13px] text-bf-muted">Calendar events and tasks you already have come first. Goals only use what&apos;s left.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>
        {!loaded ? (
          <p className="text-sm text-bf-muted">Looking for free time…</p>
        ) : !steps.size ? (
          <p className="text-sm text-bf-muted">Nothing left to plan for your goals this week.</p>
        ) : (
          <>
            <ul aria-label="Steps this week" className="grid gap-1.5 lg:grid-cols-3">
              {[...steps].map(([key, { goal, work, n }]) => (
                <li key={key}>
                  <button role="checkbox" aria-checked={!out.has(key)} onClick={() => toggle(key)} aria-label={`${work.text}, ${goal.name}`} className={`flex min-h-12 w-full items-center gap-3 rounded-xl bg-bf-s2 px-3 py-2 text-left ${out.has(key) ? "opacity-60" : ""}`}>
                    <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 ${out.has(key) ? "border-bf-muted" : "border-bf-ink bg-bf-ink text-bf-bg"}`}>{!out.has(key) && <Icon name="check" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-extrabold">
                        <span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-[3px]" style={{ background: colour(goal) }} />
                        {work.text}: {n > 1 ? `${n} × ` : ""}
                        {fmtDuration(work.minutes)}
                      </span>
                      <span className="block text-xs text-bf-muted">{status(key)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <ol aria-label="Days" className="flex flex-col lg:grid lg:gap-1.5" style={laptop ? { gridTemplateColumns: `repeat(${loaded.days.length}, minmax(0, 1fr))` } : undefined}>
              {loaded.days.map((d) => {
                const mine = placed.filter((p) => p.date === d.date);
                return (
                  <li
                    key={d.date}
                    aria-label={`${dayName(d.date)} ${Number(d.date.slice(8))}`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      move(e.dataTransfer.getData("text/goal-step"), { date: d.date });
                    }}
                    className="flex gap-3 border-t border-bf-line py-2 lg:flex-col lg:gap-1.5 lg:rounded-xl lg:border-0 lg:bg-bf-s2 lg:p-2"
                  >
                    <p className="w-9 shrink-0 text-[13px] font-black lg:w-auto">
                      {dayName(d.date)} <span className="block font-bfm text-[11px] font-medium text-bf-muted lg:inline">{Number(d.date.slice(8))}</span>
                    </p>
                    <div className="min-w-0 flex-1">
                      {loaded.notes[d.date].length > 0 && <p className="break-words font-bfm text-[11px] text-bf-muted">{loaded.notes[d.date].slice(0, 4).join(" · ")}{loaded.notes[d.date].length > 4 ? ` · +${loaded.notes[d.date].length - 4}` : ""}</p>}
                      {mine.length > 0 ? <div className="mt-1 flex flex-wrap gap-1.5 lg:flex-col">{mine.map(chip)}</div> : <p className="text-xs text-bf-muted">No goal steps</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {editor}
            {unplaced.length > 0 && !left && (
              <section aria-label="Doesn't fit" className="rounded-[14px] border-2 border-bf-ink p-3.5">
                <h3 className="text-[15px] font-black">{unplaced.length === 1 ? "1 doesn't fit this week" : `${unplaced.length} don't fit this week`}</h3>
                <p className="mt-1 break-words text-[13px] text-bf-muted">{[...missed].map(([text, n]) => `${text} ${n === 1 ? "once" : `${n} times`}`).join(", ")}. Leaving {unplaced.length === 1 ? "it" : "them"} out is fine.</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button onClick={() => setLeft(true)} className={PRIMARY}>
                    {unplaced.length === 1 ? "Leave it out" : "Leave them out"}
                  </button>
                  {!short && unplaced.some((s) => s.minutes > SHORT) && (
                    <button onClick={() => setShort(true)} className={BTN}>
                      Shorten to {SHORT} min
                    </button>
                  )}
                </div>
              </section>
            )}
          </>
        )}
        <div className={`flex gap-2 border-t border-bf-s2 pt-3.5 ${FOOT}`}>
          <button onClick={add} disabled={!placed.length || saving} className={`${WIDE} flex-1 justify-center bg-bf-ink text-bf-bg disabled:opacity-40 lg:flex-none`}>
            Add {placed.length} to my week
          </button>
          <button onClick={notNow} className={`${WIDE} bg-bf-s2`}>
            Not now
          </button>
        </div>
      </div>
    </Window>
  );
}
