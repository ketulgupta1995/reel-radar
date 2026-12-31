"use client";

import { useEffect, useMemo, useState } from "react";
import { loadAllDayLogs, loadAllTodos, syncAllPlanner, getTodayDate, shiftDate, type DayLog, type Todo } from "@/lib/todos/todos";
import { tagColor, tagLabel, useTags } from "@/lib/todos/plannerSettings";
import { computePlannerStats, computeUnscheduled, type PlannerStats } from "@/lib/todos/plannerStats";
import { countWhys } from "@/lib/todos/postpone";
import { bucketDate, usageByDay, type UsageBucket } from "@/lib/todos/usageStats";
import { DAY_NAMES, fmtDuration, formatShortDate } from "./planner";
import { Card, Legend, NO_TAG_COLOR, PLANNED, TableToggle, Tiles, Tip } from "./StatsParts";
import { BodyTrends, PatternsCard, TimeFitCard } from "./StatsInsights";
import { HabitsSection } from "./StatsHabits";
import { YearSection } from "./StatsYear";
import { AttachmentsCard } from "./StatsAttachments";
import { Icon } from "./Icon";

type Range = "7" | "30" | "90" | "all";
const RANGES: { id: Range; label: string }[] = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All time" },
];

type Section = "habits" | "body" | "tasks" | "year" | "app";
const SECTIONS: { id: Section; label: string }[] = [
  { id: "habits", label: "Habits" },
  { id: "body", label: "Body" },
  { id: "tasks", label: "Tasks" },
  { id: "year", label: "Year" },
  { id: "app", label: "App" },
];

const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);
const hours = (mins: number) => (mins ? fmtDuration(mins) : "0h");
const num = (n: number) => n.toLocaleString("en-US");
// Stats in five sections: Habits (day log items), Body (sleep, water, weight), Tasks, Year (a look back) and App (database use).
// The period switch applies to every section but Year; the habit heatmaps always cover the last 12 months.
export function Stats({ onOpenReview, onOpenToday, onOpenGoals }: { onOpenReview: () => void; onOpenToday: () => void; onOpenGoals: () => void }) {
  const [days, setDays] = useState<Record<string, Todo[]> | null>(null);
  const [logs, setLogs] = useState<Record<string, DayLog>>({});
  const [range, setRange] = useState<Range>("30");
  const [section, setSection] = useState<Section>("habits");
  const [usage, setUsage] = useState<UsageBucket[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [today, setToday] = useState<string | null>(null);
  useTags(); // redraw when a tag's name changes

  // Show this browser's copy at once, then every month from the server (mostly unchanged, so cheap).
  useEffect(() => {
    setToday(getTodayDate());
    setDays(loadAllTodos());
    setLogs(loadAllDayLogs());
    syncAllPlanner().then((changed) => {
      if (changed) {
        setDays(loadAllTodos());
        setLogs(loadAllDayLogs());
      }
      setOffline(changed === null);
    });
  }, []);
  // The usage counts are a database read of their own, so they're only fetched once App is opened.
  const wantUsage = section === "app";
  useEffect(() => {
    if (!wantUsage || usage) return;
    fetch("/api/usage")
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => setUsage(Array.isArray(body?.buckets) ? body.buckets : []))
      .catch(() => setUsage([]));
  }, [wantUsage, usage]);

  const from = useMemo(() => {
    if (!today) return null;
    if (range !== "all") return shiftDate(today, -(Number(range) - 1));
    const earliest = [...Object.keys(days ?? {}), ...Object.keys(logs)].filter((d) => d <= today).sort()[0];
    return earliest ?? today;
  }, [range, days, logs, today]);
  const stats = useMemo(() => (days && from && today ? computePlannerStats(days, from, today) : null), [days, from, today]);
  if (!today || !from || !days) return null;

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Section" className="grid grid-cols-5 rounded-2xl bg-bf-s1 p-1 text-sm font-extrabold">
        {SECTIONS.map((s) => (
          <button key={s.id} onClick={() => setSection(s.id)} aria-pressed={section === s.id} className={`rounded-lg py-2 ${section === s.id ? "bg-bf-ink text-bf-bg" : "text-bf-muted"}`}>
            {s.label}
          </button>
        ))}
      </div>
      {section === "year" && <YearSection days={days} logs={logs} today={today} onOpenGoals={onOpenGoals} />}
      {section !== "year" && <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-xs text-bf-muted">
          {formatShortDate(from)} – {formatShortDate(today)} · {offline ? "this browser's copy (couldn't reach the server)" : "across all your devices"}
        </p>
        <div role="group" aria-label="Period" className="flex rounded-xl bg-bf-s1 p-1 text-xs font-extrabold">
          {RANGES.map((r) => (
            <button key={r.id} onClick={() => setRange(r.id)} aria-pressed={range === r.id} className={`rounded-lg px-2.5 py-1.5 ${range === r.id ? "bg-bf-ink text-bf-bg" : "text-bf-muted"}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>}

      {section === "habits" && <HabitsSection logs={logs} from={from} today={today} periodLabel={range === "all" ? "all time" : `${range} days`} compare={range !== "all"} />}
      {section === "body" && <BodyTrends logs={logs} from={from} today={today} compare={range !== "all"} />}
      {section === "tasks" && (
        <>
          {!stats ? null : stats.total === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-bf-line p-10 text-center text-sm text-bf-muted">
              No tasks in this period yet.{" "}
              <button onClick={onOpenToday} className="font-bold text-bf-ink underline">
                Plan your day
              </button>
            </div>
          ) : (
            <TaskStats stats={stats} onOpenReview={onOpenReview} unscheduled={<UnscheduledChart days={days} from={from} today={today} />} />
          )}
          <WhyCard days={days} from={from} to={today} />
          <PatternsCard days={days} logs={logs} from={from} today={today} />
          <TimeFitCard days={days} from={from} today={today} />
        </>
      )}
      {section === "app" && (
        <>
          {usage ? <UsageChart buckets={usage} range={range} today={today} /> : <p className="p-6 text-center text-xs text-bf-muted">Loading…</p>}
          <AttachmentsCard />
        </>
      )}
    </div>
  );
}

function TaskStats({ stats, onOpenReview, unscheduled }: { stats: PlannerStats; onOpenReview: () => void; unscheduled: React.ReactNode }) {
  const tiles = [
    { label: "Completion", value: `${pct(stats.done, stats.total)}%`, sub: `${stats.done} of ${stats.total} tasks done` },
    { label: "Planned", value: hours(stats.plannedMinutes), sub: "in time blocks" },
    { label: "Done", value: hours(stats.doneMinutes), sub: `${pct(stats.doneMinutes, stats.plannedMinutes)}% of planned time` },
    { label: "Focused", value: hours(stats.focusedMinutes), sub: "with the focus timer" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <Tiles label="Tasks summary" tiles={tiles} />
      <div className="grid gap-3 lg:grid-cols-2">
        <WeekdayChart stats={stats} />
        <TagChart stats={stats} />
      </div>
      <HoursChart stats={stats} />
      {unscheduled}
      <CarriedList stats={stats} onOpenReview={onOpenReview} />
    </div>
  );
}

function WeekdayChart({ stats }: { stats: PlannerStats }) {
  return (
    <Card title="Completion by weekday" sub="Share of each weekday's tasks that got done">
      <div className="flex h-44 items-end gap-0.5">
        {stats.byWeekday.map((w) => {
          const rate = pct(w.done, w.total);
          return (
            <div key={w.day} tabIndex={0} className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none" aria-label={`${DAY_NAMES[w.day]}: ${w.total ? `${rate}%, ${w.done} of ${w.total} done` : "no tasks"}`}>
              <Tip>
                <span className="block font-bold">{w.total ? `${rate}%` : "No tasks"}</span>
                {DAY_NAMES[w.day]}
                {w.total ? ` · ${w.done} of ${w.total} done` : ""}
              </Tip>
              <span className="mb-1 font-bfm text-[11px] tabular-nums text-bf-muted">{w.total ? `${rate}%` : "–"}</span>
              <div className="flex h-28 w-full max-w-[2.5rem] items-end rounded-t bg-bf-s2">{w.total > 0 && <div className="w-full rounded-t bg-bf-ink" style={{ height: `${Math.max(rate, 1)}%` }} />}</div>
              <span className="mt-1.5 font-bfm text-[11px] text-bf-muted">{DAY_NAMES[w.day]}</span>
            </div>
          );
        })}
      </div>
      <TableToggle head={["Day", "Done", "Tasks", "Rate"]} rows={stats.byWeekday.map((w) => [DAY_NAMES[w.day], w.done, w.total, w.total ? `${pct(w.done, w.total)}%` : "–"])} />
    </Card>
  );
}

function TagChart({ stats }: { stats: PlannerStats }) {
  const max = Math.max(...stats.byTag.map((t) => t.total), 1);
  return (
    <Card title="Tasks by tag" sub="Bar length is tasks; the filled part is how many got done">
      <ul className="flex flex-col gap-2.5">
        {stats.byTag.map((t) => {
          const color = t.tag ? tagColor(t.tag) : NO_TAG_COLOR;
          const label = t.tag ? tagLabel(t.tag) : "No tag";
          return (
            <li key={t.tag ?? "none"} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5 truncate font-bold">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
                {label}
              </span>
              <div tabIndex={0} className="group relative h-3 outline-none" aria-label={`${label}: ${t.done} of ${t.total} done`}>
                <Tip>
                  <span className="block font-bold">
                    {t.done} of {t.total} done
                  </span>
                  {label} · {pct(t.done, t.total)}%
                </Tip>
                <div className="absolute inset-y-0 left-0 rounded-r border-2" style={{ width: `${(t.total / max) * 100}%`, borderColor: color }} />
                <div className="absolute inset-y-0 left-0 rounded-r" style={{ width: `${(t.done / max) * 100}%`, background: color }} />
              </div>
              <span className="text-right font-bfm tabular-nums text-bf-muted">
                {t.done}/{t.total}
              </span>
            </li>
          );
        })}
      </ul>
      <TableToggle head={["Tag", "Done", "Tasks", "Rate"]} rows={stats.byTag.map((t) => [t.tag ? tagLabel(t.tag) : "No tag", t.done, t.total, `${pct(t.done, t.total)}%`])} />
    </Card>
  );
}

function HoursChart({ stats }: { stats: PlannerStats }) {
  const max = Math.max(...stats.buckets.map((b) => b.plannedMinutes), 60);
  const weekly = stats.buckets.length > 0 && stats.buckets[0].start !== stats.buckets[0].end;
  const labelEvery = Math.ceil(stats.buckets.length / 10);
  const label = (b: (typeof stats.buckets)[number]) => (b.start === b.end ? formatShortDate(b.start) : `${formatShortDate(b.start)} – ${formatShortDate(b.end)}`);
  return (
    <Card title="Planned vs. done hours" sub={`Time blocks per ${weekly ? "week" : "day"}`}>
      <Legend items={[[PLANNED, "Planned"], ["bg-bf-ink", "Done"]]} />
      <div className="flex h-44 items-end gap-0.5">
        {stats.buckets.map((b, i) => (
          <div key={b.start} tabIndex={0} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end outline-none" aria-label={`${label(b)}: ${hours(b.doneMinutes)} done of ${hours(b.plannedMinutes)} planned`}>
            <Tip>
              <span className="block opacity-70">{label(b)}</span>
              <span className="font-bold">{hours(b.plannedMinutes)}</span> planned
              <br />
              <span className="font-bold">{hours(b.doneMinutes)}</span> done
            </Tip>
            <div className="relative flex h-36 w-full max-w-[2.5rem] items-end">
              {b.plannedMinutes > 0 && <div className={`absolute inset-x-0 bottom-0 rounded-t border-b-0 ${PLANNED}`} style={{ height: `${(b.plannedMinutes / max) * 100}%` }} />}
              {b.doneMinutes > 0 && <div className="absolute inset-x-[3px] bottom-0 rounded-t bg-bf-ink" style={{ height: `${(b.doneMinutes / max) * 100}%` }} />}
            </div>
            <span className="mt-1.5 h-3 whitespace-nowrap font-bfm text-[11px] text-bf-muted">{i % labelEvery === 0 ? formatShortDate(b.start) : ""}</span>
          </div>
        ))}
      </div>
      <TableToggle head={[weekly ? "Week" : "Day", "Planned", "Done"]} rows={stats.buckets.map((b) => [label(b), hours(b.plannedMinutes), hours(b.doneMinutes)])} />
    </Card>
  );
}

// Database reads and writes per day for the whole app (planner, library and history), from /api/usage.
function UsageChart({ buckets, range, today }: { buckets: UsageBucket[]; range: Range; today: string }) {
  const days = useMemo(() => {
    const dates = buckets.map((b) => bucketDate(b.t)).sort();
    const from = range === "all" ? (dates[0] ?? today) : shiftDate(today, -(Number(range) - 1));
    return usageByDay(buckets, from, today);
  }, [buckets, range, today]);
  const reads = days.reduce((n, d) => n + d.reads, 0);
  const writes = days.reduce((n, d) => n + d.writes, 0);
  const max = Math.max(...days.map((d) => Math.max(d.reads, d.writes)), 1);
  const labelEvery = Math.ceil(days.length / 10);
  const busiest = days.reduce<(typeof days)[number] | null>((b, d) => (d.reads + d.writes > 0 && (!b || d.reads + d.writes > b.reads + b.writes) ? d : b), null);
  const perDay = (n: number) => num(Math.round(n / Math.max(days.length, 1)));
  return (
    <>
      <Tiles
        label="App summary"
        tiles={[
          { label: "Reads", value: num(reads), sub: `${perDay(reads)} a day` },
          { label: "Writes", value: num(writes), sub: `${perDay(writes)} a day` },
          { label: "Busiest day", value: busiest ? formatShortDate(busiest.date) : "–", sub: busiest ? `${num(busiest.reads + busiest.writes)} queries` : "nothing counted yet" },
          { label: "Days counted", value: String(days.length), sub: `${formatShortDate(days[0]?.date ?? today)} – ${formatShortDate(today)}` },
        ]}
      />
      <Card title="Database reads and writes" sub="Every database query the app made, per day. It counts from when this was added, and the last few queries may be missing.">
        <Legend items={[["bg-bf-ink", `Reads · ${num(reads)}`], ["bg-bf-water-ink", `Writes · ${num(writes)}`]]} />
        <div className="flex h-44 items-end gap-0.5">
          {days.map((d, i) => (
            <div key={d.date} tabIndex={0} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end outline-none" aria-label={`${formatShortDate(d.date)}: ${num(d.reads)} reads, ${num(d.writes)} writes`}>
              <Tip>
                <span className="block opacity-70">{formatShortDate(d.date)}</span>
                <span className="font-bold">{num(d.reads)}</span> reads
                <br />
                <span className="font-bold">{num(d.writes)}</span> writes
              </Tip>
              <div className="flex h-36 w-full max-w-[2.5rem] items-end justify-center gap-px">
                <div className="w-1/2 rounded-t bg-bf-ink" style={{ height: `${(d.reads / max) * 100}%` }} />
                <div className="w-1/2 rounded-t bg-bf-water-ink" style={{ height: `${(d.writes / max) * 100}%` }} />
              </div>
              <span className="mt-1.5 h-3 whitespace-nowrap font-bfm text-[11px] text-bf-muted">{i % labelEvery === 0 ? formatShortDate(d.date) : ""}</span>
            </div>
          ))}
        </div>
        <TableToggle head={["Day", "Reads", "Writes"]} rows={[...days].reverse().map((d) => [formatShortDate(d.date), num(d.reads), num(d.writes)])} />
      </Card>
    </>
  );
}

// Tasks with no time, ticked per day (green) against the ones left open on a past day (grey), with the
// average as a dashed line. Today's bar is the day so far.
function UnscheduledChart({ days, from, today }: { days: Record<string, Todo[]>; from: string; today: string }) {
  const u = useMemo(() => computeUnscheduled(days, from, today, today), [days, from, today]);
  const max = Math.max(...u.days.map((d) => d.done + d.open), 1);
  const labelEvery = Math.ceil(u.days.length / 10);
  const span = u.days.length === 1 ? "today" : `${u.days.length} days`;
  const sub = `${num(u.total)} in ${span}${u.best ? ` · best ${weekdayDate(u.best.date)} (${u.best.done})` : ""}`;
  const label = (d: (typeof u.days)[number]) => `${formatShortDate(d.date)}${d.date === today ? " (so far)" : ""}: ${d.done} done, ${d.open} left open`;
  return (
    <Card title="Unscheduled tasks done" sub={sub}>
      <Legend items={[["bg-emerald-500", "Done"], ["bg-bf-s2", "Left open"], ["border-t-2 border-dashed border-bf-muted", `Average · ${u.average.toFixed(1)} a day`]]} />
      <div className="relative h-36">
        {u.average > 0 && <div className="pointer-events-none absolute inset-x-0 z-[1] border-t-2 border-dashed border-bf-muted" style={{ bottom: `${(u.average / max) * 100}%` }} />}
        <div className="flex h-full items-end gap-0.5">
          {u.days.map((d) => (
            <div key={d.date} tabIndex={0} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end outline-none" aria-label={label(d)}>
              <Tip>
                <span className="block opacity-70">
                  {formatShortDate(d.date)}
                  {d.date === today ? " · so far" : ""}
                </span>
                <span className="font-bold">{d.done}</span> done
                <br />
                <span className="font-bold">{d.open}</span> left open
              </Tip>
              {d.open > 0 && <div className="w-full rounded-t bg-bf-s2" style={{ height: `${(d.open / max) * 100}%` }} />}
              {d.done > 0 && <div className={`w-full bg-emerald-500 ${d.open ? "" : "rounded-t"} ${d.date === today ? "opacity-60" : ""}`} style={{ height: `${(d.done / max) * 100}%` }} />}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1.5 flex gap-0.5">
        {u.days.map((d, i) => (
          <span key={d.date} className="h-3 min-w-0 flex-1 whitespace-nowrap font-bfm text-[11px] text-bf-muted">
            {i % labelEvery === 0 ? formatShortDate(d.date) : ""}
          </span>
        ))}
      </div>
      <TableToggle head={["Day", "Done", "Left open"]} rows={[...u.days].reverse().map((d) => [`${formatShortDate(d.date)}${d.date === today ? " (so far)" : ""}`, d.done, d.open])} />
    </Card>
  );
}

const weekdayDate = (date: string) => `${DAY_NAMES[new Date(date + "T00:00:00").getDay()]} ${Number(date.slice(8))} ${new Date(date + "T00:00:00").toLocaleDateString("en-US", { month: "short" })}`;

// The reasons given when tasks were put off, and what helps against the most common one.
function WhyCard({ days, from, to }: { days: Record<string, Todo[]>; from: string; to: string }) {
  const whys = countWhys(days, from, to);
  return (
    <Card title="What gets in the way" sub="The reasons you gave when a task was put off">
      {whys.length === 0 ? (
        <p className="text-sm text-bf-muted">No reasons yet. The planner asks each time a task moves to a later day.</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 text-sm">
            {whys.map((w) => (
              <li key={w.id} className="flex items-center gap-3">
                <span className="w-36 shrink-0 font-semibold">{w.label}</span>
                <span aria-hidden className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-bf-s2">
                  <span className="block h-full rounded-full bg-bf-ink" style={{ width: `${(w.n / whys[0].n) * 100}%` }} />
                </span>
                <span className="w-8 text-right font-bfm text-xs tabular-nums">{w.n}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm font-bold">
            Mostly “{whys[0].label.toLowerCase()}”: <span className="font-normal">{whys[0].tip}</span>
          </p>
        </>
      )}
    </Card>
  );
}

function CarriedList({ stats, onOpenReview }: { stats: PlannerStats; onOpenReview: () => void }) {
  return (
    <Card title="Most postponed" sub="Tasks brought over from an earlier day, by how many days they were pushed">
      <button onClick={onOpenReview} className="-mt-1 mb-3 text-xs font-bold underline">
        Reschedule or drop them in the weekly review →
      </button>
      {stats.carried.length === 0 ? (
        <p className="text-sm text-bf-muted">Nothing was carried over in this period.</p>
      ) : (
        <ul className="divide-y divide-bf-line">
          {stats.carried.map((c) => (
            <li key={c.id + c.to} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="min-w-0 flex-1 break-words font-semibold">{c.text}</span>
              <span className="font-bfm text-[11px] text-bf-muted">
                {formatShortDate(c.from)} → {formatShortDate(c.to)}
              </span>
              <span className="rounded-full bg-bf-s2 px-2 py-0.5 font-bfm text-[11px] tabular-nums">
                {c.days} {c.days === 1 ? "day" : "days"}
              </span>
              {c.times > 1 && <span className="rounded-full bg-bf-s2 px-2 py-0.5 font-bfm text-[11px] tabular-nums">{c.times} times</span>}
              <span className={`font-bfm text-[11px] font-bold ${c.completed ? "" : "text-bf-muted"}`}>{c.completed && <Icon name="check" className="mr-1" />}{c.completed ? "Done" : "Open"}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
