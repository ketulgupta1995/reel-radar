"use client";

import { useMemo, useState } from "react";
import { getTodayDate, loadAllDayLogs, setLogCount, setLogTick, type DayLog } from "@/lib/todos";
import { dayStatus, habitProgress, habitStreak, type Streak } from "@/lib/plannerHabits";
import { useLogItems, type LogItemDef } from "@/lib/plannerSettings";
import { Icon } from "./Icon";
import { fmtTime } from "./planner";

const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
// A run this long or longer shows as a flame and n on the tile (n then "w" for weeks).
const STREAK_FROM = 2;
const TILE = "flex min-h-[58px] shrink-0 basis-[31%] flex-col items-start justify-between gap-1 rounded-lg px-2 py-1.5 text-left text-xs font-extrabold leading-tight transition [&_small]:max-w-full [&_small]:truncate xl:basis-auto xl:min-h-[48px] xl:w-auto";
// 4800 -> "4.8k", 8000 -> "8k"
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

// The habits (day log items) as one row of tiles, still-to-do ones first. The ones that met today's target
// fold into one "✓ n done" tile at the end, which opens them so they can still be unticked. A tile shows the
// habit, its progress and its streak; a tick item ticks in one tap, a number item takes its count in place.
// Ticks made on the day itself keep their time. More than three still to do and the row scrolls sideways.
export function Habits({ date, log, onChange }: { date: string; log: DayLog; onChange: (log: DayLog) => void }) {
  const items = useLogItems();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [foldOpen, setFoldOpen] = useState(false);
  const onDay = date === getTodayDate();
  // Re-read the stored logs when this day's log changes, so a tick extends the streak at once.
  const logs = useMemo(() => ({ ...loadAllDayLogs(), [date]: log }), [date, log]);
  const streaks = useMemo(() => Object.fromEntries(items.map((i) => [i.id, habitStreak(logs, i, date)])), [items, logs, date]);
  const save = (id: string) => {
    const n = parseInt(text.replace(/[^\d]/g, ""), 10);
    onChange(setLogCount(date, id, Number.isFinite(n) ? n : undefined));
    setEditing(null);
  };
  if (!items.length) return null;
  // Met today's target (a habit without one counts once ticked or counted).
  const met = (i: LogItemDef) => dayStatus(log, i, date) === "done";
  const todo = items.filter((i) => !met(i));
  const done = items.filter(met);

  const tile = (i: LogItemDef) => {
    const status = dayStatus(log, i, date);
    const progress = habitProgress(logs, i, date);
    const streak = streaks[i.id];
    if (i.kind === "tick") {
      const tick = log.ticks?.[i.id];
      const when = tick ? (tick.at !== undefined ? fmtTime(tick.at) : "done") : status === "off" ? "rest day" : "tap to tick";
      return (
        <button
          key={i.id}
          aria-pressed={!!tick}
          onClick={() => onChange(setLogTick(date, i.id, !tick, onDay ? minuteNow() : undefined))}
          className={`${TILE} active:scale-95 ${tick ? "bg-gold text-bf-ontag" : status === "off" ? "bg-bf-s1 opacity-60" : "bg-bf-s1"}`}
        >
          <Top icon={tick ? "✓" : "○"} item={i} streak={streak} />
          <span className="w-full">
            {i.label}
            <small className={`block font-bfm text-[11px] font-medium ${tick ? "opacity-70" : "text-bf-muted"}`}>{progress ? `${tick ? `${when} · ` : ""}${progress.value}/${progress.of} this week` : when}</small>
            {progress && <Bar value={progress.value} of={progress.of} />}
          </span>
        </button>
      );
    }
    const n = log.counts?.[i.id];
    if (editing === i.id)
      return (
        <label key={i.id} className={`${TILE} bg-gold text-bf-ontag`}>
          <span>{i.label}</span>
          <input
            autoFocus
            inputMode="numeric"
            aria-label={`${i.label}${i.unit ? `, ${i.unit}` : ""}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => save(i.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save(i.id);
              if (e.key === "Escape") setEditing(null);
            }}
            className="w-full rounded bg-white/70 px-1 font-bfm text-[11px] text-bf-ontag focus:outline-none"
          />
        </label>
      );
    const over = progress?.over;
    const look = over ? "bg-bf-late text-bf-bg" : status === "done" && n ? "bg-gold text-bf-ontag" : status === "partial" ? "bg-gold/40" : status === "off" ? "bg-bf-s1 opacity-60" : "bg-bf-s1";
    return (
      <button
        key={i.id}
        onClick={() => {
          setText(n ? String(n) : "");
          setEditing(i.id);
        }}
        aria-label={progress ? `${i.label}: ${progress.value} of ${i.target?.kind === "atMost" ? "at most " : ""}${progress.of}${over ? ", over the limit" : ""}` : undefined}
        className={`${TILE} ${look}`}
      >
        <Top icon={over ? "!" : status === "done" && n ? "✓" : "#"} item={i} streak={streak} />
        <span className="w-full">
          {i.label}
          <small className={`block font-bfm text-[11px] font-medium ${n ? "opacity-70" : "text-bf-muted"}`}>
            {progress?.of ? `${short(n ?? 0)}/${short(progress.of)}${i.target?.kind === "atMost" ? " max" : ""}` : n ? n.toLocaleString("en-IN") : (i.unit ?? "tap to add")}
          </small>
          {progress?.of ? <Bar value={progress.value} of={progress.of} over={over} /> : null}
        </span>
      </button>
    );
  };

  return (
    <section aria-label="Habits">
      <div role="group" aria-label="Log items" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] xl:grid xl:grid-cols-2 xl:overflow-visible">
        {todo.map(tile)}
        {done.length > 0 && (
          <button onClick={() => setFoldOpen((o) => !o)} aria-expanded={foldOpen} className={`${TILE} justify-center bg-bf-ink text-bf-bg`}>
            <span className="inline-flex items-center gap-1">
              <Icon name="check" />
              {done.length} done
            </span>
            <small className="font-bfm text-[11px] font-medium opacity-70">{foldOpen ? "tap to fold" : "tap to open"}</small>
          </button>
        )}
        {foldOpen && done.map(tile)}
      </div>
    </section>
  );
}

function Bar({ value, of, over }: { value: number; of: number; over?: boolean }) {
  return (
    <span aria-hidden className="mt-1 block h-[3px] w-full overflow-hidden rounded-full bg-bf-muted/25">
      <span className={`block h-full rounded-full ${over ? "bg-bf-bg" : "bg-current opacity-60"}`} style={{ width: `${of ? Math.min(100, (value / of) * 100) : 0}%` }} />
    </span>
  );
}

// The tile's top line: its tick mark, and the streak once it reaches STREAK_FROM days (or weeks).
function Top({ icon, item, streak }: { icon: string; item: LogItemDef; streak: Streak }) {
  return (
    <span className="flex w-full items-center justify-between text-[11px]">
      <span aria-hidden className="inline-flex">
        {icon === "✓" ? <Icon name="check" /> : icon === "○" ? <Icon name="circle" /> : icon}
      </span>
      {streak.n >= STREAK_FROM && (
        <span aria-label={`${item.label}: ${streak.n} ${streak.unit}s in a row`} className="inline-flex items-center gap-0.5 font-bfm text-[11px] font-bold">
          <Icon name="flame" className="text-orange-500" />
          {streak.n}
          {streak.unit === "week" ? "w" : ""}
        </span>
      )}
    </span>
  );
}
