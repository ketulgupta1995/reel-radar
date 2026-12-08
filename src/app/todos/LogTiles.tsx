"use client";

import { useMemo, useState } from "react";
import { addWater, getTodayDate, loadAllDayLogs, setLogCount, setLogTick, WATER_STEP, type DayLog } from "@/lib/todos";
import { dayStatus, habitProgress, habitStreak, waterItem, type Streak } from "@/lib/plannerHabits";
import { useLogItems, useWaterGoal, type LogItemDef } from "@/lib/plannerSettings";
import { fmtTime } from "./planner";

const litres = (ml: number) => `${(ml / 1000).toFixed(2).replace(/\.?0+$/, "")} L`;
const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
// A run this long or longer shows as "🔥n" on the tile ("🔥nw" for weeks).
const STREAK_FROM = 2;
const TILE = "flex h-[50px] w-[78px] shrink-0 [&_small]:max-w-full [&_small]:truncate flex-col items-start justify-between rounded-[10px] px-[7px] py-1.5 text-left text-[11.5px] font-extrabold leading-tight transition lg:w-auto";

// The day log as one row of small tiles: + Glass, then each log item, ticked in one tap or, for a
// number (steps), typed in place. Ticks made on the day itself keep their time. An item with a target
// shows how it's going: "6,000 / 10,000", "2/5 this week", red once over an at-most limit.
export function LogTiles({ date, log, onChange, onMore, moreOpen }: { date: string; log: DayLog; onChange: (log: DayLog) => void; onMore: () => void; moreOpen: boolean }) {
  const items = useLogItems();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const onDay = date === getTodayDate();
  const done = items.filter((i) => (i.kind === "tick" ? log.ticks?.[i.id] : log.counts?.[i.id])).length;
  const water = log.water ?? 0;
  const goal = useWaterGoal();
  const waterHabit = useMemo(() => waterItem(goal), [goal]);
  // Re-read the stored logs when this day's log changes, so a tick extends the streak at once.
  const logs = useMemo(() => ({ ...loadAllDayLogs(), [date]: log }), [date, log]);
  const streaks = useMemo(() => Object.fromEntries([...items, waterHabit].map((i) => [i.id, habitStreak(logs, i, date)])), [items, waterHabit, logs, date]);
  const save = (id: string) => {
    const n = parseInt(text.replace(/[^\d]/g, ""), 10);
    onChange(setLogCount(date, id, Number.isFinite(n) ? n : undefined));
    setEditing(null);
  };

  return (
    <section aria-label="Day log">
      <div className="flex items-baseline justify-between px-0.5 font-bfm text-[11px] uppercase tracking-[.08em] text-bf-muted">
        <span aria-label={`${done} of ${items.length} logged`}>
          Day log · {done}/{items.length}
        </span>
        <button onClick={onMore} aria-expanded={moreOpen} className="uppercase tracking-[.08em] text-bf-ink">
          {moreOpen ? "Less" : "Sleep, weight, notes"}
        </button>
      </div>
      <div role="group" aria-label="Log items" className="mt-2 flex gap-[5px] overflow-x-auto [scrollbar-width:none] lg:grid lg:grid-cols-4">
        <button
          onClick={() => onChange(addWater(date, WATER_STEP, onDay ? minuteNow() : undefined))}
          aria-label="More water"
          className={`${TILE} bg-bf-water text-bf-water-ink active:scale-95`}
        >
          <TileTop icon="💧" item={waterHabit} streak={streaks[waterHabit.id]} />
          <span>
            + Glass
            <small className="block font-bfm text-[9px] font-medium opacity-80">
              {litres(water)} / {litres(goal)}
            </small>
          </span>
        </button>
        {items.map((i) => {
          const status = dayStatus(log, i, date);
          const progress = habitProgress(logs, i, date);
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
                <TileTop icon={tick ? "✓" : "○"} item={i} streak={streaks[i.id]} />
                <span>
                  {i.label}
                  <small className={`block font-bfm text-[9px] font-medium ${tick ? "opacity-70" : "text-bf-muted"}`}>
                    {progress ? `${tick ? `${when} · ` : ""}${progress.value}/${progress.of} this week` : when}
                  </small>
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
          const of = progress && progress.of ? ` / ${progress.of.toLocaleString("en-IN")}` : "";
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
              <TileTop icon={over ? "!" : status === "done" && n ? "✓" : "#"} item={i} streak={streaks[i.id]} />
              <span>
                {n ? n.toLocaleString("en-IN") : i.label}
                <small className={`block font-bfm text-[9px] font-medium ${n ? "opacity-70" : "text-bf-muted"}`}>{n ? `${i.label}${of}` : progress?.of ? `${i.target?.kind === "atMost" ? "max" : "goal"} ${progress.of.toLocaleString("en-IN")}` : i.unit ?? "tap to add"}</small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// The tile's top line: its tick mark, and the streak once it reaches STREAK_FROM days (or weeks).
function TileTop({ icon, item, streak }: { icon: string; item: LogItemDef; streak: Streak }) {
  return (
    <span className="flex w-full items-center justify-between text-[11px]">
      <span aria-hidden>{icon}</span>
      {streak.n >= STREAK_FROM && (
        <span aria-label={`${item.label}: ${streak.n} ${streak.unit}s in a row`} className="font-bfm text-[10px] font-bold">
          🔥{streak.n}
          {streak.unit === "week" ? "w" : ""}
        </span>
      )}
    </span>
  );
}
