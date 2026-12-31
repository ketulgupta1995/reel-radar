"use client";

import { useMemo, useState } from "react";
import { bestStreak, habitCells, habitRate, habitStreak, habitSummary, targetLabel, waterItem, type HabitCell, type Streak } from "@/lib/todos/plannerHabits";
import { allLogItems, useLogItems, useWaterGoal, type LogItemDef } from "@/lib/todos/plannerSettings";
import { weekStart } from "@/lib/todos/plannerStats";
import { shiftDate, type DayLog } from "@/lib/todos/todos";
import { fmtTime, formatShortDate, useLaptop } from "./planner";
import { Card, Legend, TableToggle, Tiles } from "./StatsParts";
import { Headline, LineChart } from "./StatsInsights";
import { Icon } from "./Icon";

// Stats → Habits: one row per day log item (water first), each with its streaks, its rate over the period
// chosen and the last 30 days; tapping a row opens its 12-month heatmap and, for a number, its trend.

const num = (n: number) => n.toLocaleString("en-IN");
const STRIP_DAYS = 30;
const YEAR_DAYS = 365;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const LOOK: Record<HabitCell["status"], string> = { done: "bg-gold", partial: "bg-gold/40", missed: "bg-bf-s2", off: "bg-bf-s2 opacity-40", none: "bg-bf-s2" };
const look = (item: LogItemDef, c: HabitCell) => (c.status === "missed" && item.target?.kind === "atMost" ? "bg-bf-late" : LOOK[c.status]);
const STATUS_WORD: Partial<Record<HabitCell["status"], string>> = { done: "met", partial: "part way", missed: "missed" };

const streakText = (s: Streak) => `${s.n} ${s.unit}${s.n === 1 ? "" : "s"}`;

export function cellText(item: LogItemDef, c: HabitCell): string {
  if (c.status === "off") return `${item.label}, ${formatShortDate(c.date)}: day off`;
  let what: string;
  if (item.kind === "tick") what = c.value ? (c.at !== undefined ? `done at ${fmtTime(c.at)}` : "done") : "not done";
  else {
    what = c.value ? `${num(c.value)} ${item.unit ?? ""}`.trim() : "nothing logged";
    if (item.target && item.target.kind !== "week" && STATUS_WORD[c.status]) what += ` · ${c.status === "missed" && item.target.kind === "atMost" ? "over the limit" : STATUS_WORD[c.status]}`;
  }
  return `${item.label}, ${formatShortDate(c.date)}: ${what}`;
}

const daysIn = (from: string, to: string) => Math.round((new Date(to + "T00:00:00").getTime() - new Date(from + "T00:00:00").getTime()) / 86400000) + 1;

// Hit rate (against the period before, unless it's all time), perfect days, the longest current run and
// the weakest habit, over the habits that have a target.
function HabitTiles({ logs, items, from, today, compare }: { logs: Record<string, DayLog>; items: LogItemDef[]; from: string; today: string; compare: boolean }) {
  const s = useMemo(() => habitSummary(logs, items, from, today), [logs, items, from, today]);
  const before = useMemo(() => (compare ? habitSummary(logs, items, shiftDate(from, -daysIn(from, today)), shiftDate(from, -1)).rate : null), [logs, items, from, today, compare]);
  const change = s.rate !== null && before !== null ? s.rate - before : null;
  return (
    <Tiles
      label="Habits summary"
      tiles={[
        { label: "Hit rate", value: s.rate === null ? "–" : `${s.rate}%`, sub: change === null ? "habits with a target" : change === 0 ? "same as the period before" : `${change > 0 ? "+" : "−"}${Math.abs(change)} pts vs. the period before` },
        { label: "Perfect days", value: String(s.perfect), sub: `of ${daysIn(from, today)} · every habit met` },
        { label: "Longest run", icon: s.longest ? "flame" : undefined, value: s.longest ? streakText(s.longest.streak) : "–", sub: s.longest ? s.longest.item.label : "no run going" },
        { label: "Weakest", value: s.weakest ? `${s.weakest.rate}%` : "–", sub: s.weakest ? s.weakest.item.label : "needs two habits" },
      ]}
    />
  );
}

export function HabitsSection({ logs, from, today, periodLabel, compare = false }: { logs: Record<string, DayLog>; from: string; today: string; periodLabel: string; compare?: boolean }) {
  const laptop = useLaptop();
  const active = useLogItems();
  const goal = useWaterGoal();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  // Removed items only appear in the full list, which isn't kept live; it's read when shown.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => [waterItem(goal), ...(all ? allLogItems() : active)], [all, active, goal]);
  const hasRemoved = all || allLogItems().some((i) => i.removed);
  const earliest = useMemo(() => Object.keys(logs).filter((d) => d <= today).sort()[0] ?? today, [logs, today]);
  // A laptop shows the chosen habit's year above the table (the first one until another is picked);
  // a phone opens it under its row.
  const selected = laptop ? (items.find((i) => i.id === open) ?? items[0]) : null;

  return (
    <>
      <HabitTiles logs={logs} items={items} from={from} today={today} compare={compare} />
      {selected && (
        <Card title={selected.label} sub="The last 12 months. Pick another habit in the table below.">
          <HabitYear item={selected} logs={logs} today={today} cells={habitCells(logs, selected, from, today)} />
        </Card>
      )}
      <Card title="Habits" sub={`Every day log item against its target. A day counts when the target is met. ${laptop ? "Pick" : "Tap"} one for its year.`}>
        {hasRemoved && (
          <div role="group" aria-label="Which items" className="-mt-1 mb-3 flex gap-1 text-xs font-extrabold">
            {(["Shown", "All"] as const).map((label) => (
              <button key={label} onClick={() => setAll(label === "All")} aria-pressed={all === (label === "All")} className={`rounded-lg px-2.5 py-1 ${all === (label === "All") ? "bg-bf-ink text-bf-bg" : "bg-bf-s2 text-bf-muted"}`}>
                {label === "All" ? "All, with removed" : label}
              </button>
            ))}
          </div>
        )}
        <ul className="flex flex-col divide-y divide-bf-line">
          {items.map((item) => (
            <HabitRow
              key={item.id}
              item={item}
              logs={logs}
              from={from}
              today={today}
              earliest={earliest}
              periodLabel={periodLabel}
              open={selected ? selected.id === item.id : open === item.id}
              inline={!selected}
              onToggle={() => setOpen(selected ? item.id : open === item.id ? null : item.id)}
            />
          ))}
        </ul>
      </Card>
    </>
  );
}

function HabitRow({ item, logs, from, today, earliest, periodLabel, open, inline, onToggle }: { item: LogItemDef; logs: Record<string, DayLog>; from: string; today: string; earliest: string; periodLabel: string; open: boolean; inline: boolean; onToggle: () => void }) {
  const row = useMemo(() => {
    const cells = habitCells(logs, item, from, today);
    const counted = cells.filter((c) => c.value);
    return {
      streak: habitStreak(logs, item, today),
      best: bestStreak(logs, item, earliest < from ? earliest : from, today),
      rate: habitRate(logs, item, from, today),
      average: item.kind === "number" && counted.length ? Math.round(counted.reduce((n, c) => n + c.value!, 0) / counted.length) : null,
      cells,
      strip: habitCells(logs, item, shiftDate(today, -(STRIP_DAYS - 1)), today),
    };
  }, [logs, item, from, today, earliest]);
  const target = targetLabel(item);
  const unit = item.target?.kind === "week" ? "weeks" : "days";
  const met = row.strip.filter((c) => c.status === "done").length;

  return (
    <li className={`py-2.5 first:pt-0 last:pb-0 ${open && !inline ? "-mx-2 rounded-lg bg-bf-s2/60 px-2" : ""}`}>
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className={`block text-[13px] font-extrabold ${item.removed ? "text-bf-muted line-through" : ""}`}>{item.label}</span>
          <span className="block text-xs text-bf-muted">{target || (item.kind === "tick" ? "any day ticked" : "any day logged")}</span>
        </span>
        <span className="shrink-0 text-right font-bfm text-[11px] tabular-nums">
          <span className="block font-bold">
            {row.streak.n > 0 && <Icon name="flame" className="mr-1 text-orange-500" />}
            {row.streak.n > 0 ? streakText(row.streak) : "No streak"} · best {streakText(row.best)}
          </span>
          <span className="block text-bf-muted">
            {row.rate === null ? "–" : `${row.rate}% of ${unit}`}
            {row.average !== null && ` · ${num(row.average)}${item.unit ? ` ${item.unit}` : ""} avg`} · {periodLabel}
          </span>
        </span>
      </button>
      <div role="img" aria-label={`${item.label}, last ${STRIP_DAYS} days: ${met} met`} className="mt-1.5 grid grid-cols-[repeat(30,minmax(0,1fr))] gap-[2px]">
        {row.strip.map((c) => (
          <span key={c.date} title={cellText(item, c)} className={`h-3 rounded-sm ${look(item, c)}`} />
        ))}
      </div>
      {open && inline && <HabitYear item={item} logs={logs} today={today} cells={row.cells} />}
    </li>
  );
}

// The expanded row: the last 12 months as a heatmap (a column per week, Monday at the top), their rate,
// and, for a number, a trend over the period chosen.
function HabitYear({ item, logs, today, cells }: { item: LogItemDef; logs: Record<string, DayLog>; today: string; cells: HabitCell[] }) {
  const start = weekStart(shiftDate(today, -(YEAR_DAYS - 1)));
  const year = useMemo(() => habitCells(logs, item, start, today), [logs, item, start, today]);
  const rate = useMemo(() => habitRate(logs, item, shiftDate(today, -(YEAR_DAYS - 1)), today), [logs, item, today]);
  const weeks = Math.ceil(year.length / 7);
  const months = Array.from({ length: weeks }, (_, w) => {
    const d = year[w * 7].date;
    const prev = w ? year[(w - 1) * 7].date : "";
    // A year ends in the month it began in, and the first column is often the tail of one: neither leaves room for its name.
    if (w === 0 && year[Math.min(weeks - 1, 2) * 7].date.slice(5, 7) !== d.slice(5, 7)) return "";
    return d.slice(5, 7) !== prev.slice(5, 7) ? MONTHS[Number(d.slice(5, 7)) - 1] : "";
  });
  const unit = item.target?.kind === "week" ? "weeks" : "days";
  const counted = cells.filter((c) => c.value);
  const format = (v: number) => `${num(v)} ${item.unit ?? ""}`.trim();

  return (
    <div className="mt-3 rounded-xl bg-bf-s2/50 p-3">
      <Headline value={rate === null ? "Nothing to rate yet" : `${rate}% of ${unit}`} note="last 12 months" />
      <Legend items={[["bg-gold", "Met"], ["bg-gold/40", "Part way"], [item.target?.kind === "atMost" ? "bg-bf-late" : "bg-bf-s2", item.target?.kind === "atMost" ? "Over" : "Missed"], ["bg-bf-s2 opacity-40", "Day off"]]} />
      <div className="overflow-x-auto">
        <div className="mb-1 grid w-max gap-[2px]" style={{ gridTemplateColumns: `repeat(${weeks}, 10px)` }}>
          {months.map((m, w) => (
            <span key={w} className="h-4 w-0 overflow-visible whitespace-nowrap font-bfm text-[11px] text-bf-muted">
              {m}
            </span>
          ))}
        </div>
        <div role="img" aria-label={`${item.label}, last 12 months: ${rate === null ? "nothing to rate yet" : `${rate}% of ${unit} met`}`} className="grid w-max grid-flow-col grid-rows-7 gap-[2px]" style={{ gridTemplateColumns: `repeat(${weeks}, 10px)` }}>
          {year.map((c) => (
            <span key={c.date} title={cellText(item, c)} className={`h-[10px] w-[10px] rounded-sm ${look(item, c)}`} />
          ))}
        </div>
      </div>
      {item.kind === "number" && counted.length > 0 && (
        <div className="mt-3">
          <Headline value={`${format(Math.round(counted.reduce((n, c) => n + c.value!, 0) / counted.length))} avg`} note={`${counted.length} days logged`} />
          <LineChart points={cells.map((c) => ({ start: c.date, end: c.date, value: c.value ?? null }))} format={format} />
          <TableToggle head={["Date", item.label]} rows={counted.map((c) => [formatShortDate(c.date), format(c.value!)])} />
        </div>
      )}
    </div>
  );
}
