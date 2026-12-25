"use client";

import { useMemo, useState } from "react";
import { getTodayDate, setLogCount, setLogTick, type DayLog } from "@/lib/todos/todos";
import { dayStatus, habitProgress, habitStreak, type Streak } from "@/lib/todos/plannerHabits";
import { useLogItems, type LogItemDef } from "@/lib/todos/plannerSettings";
import { useLogs } from "./CheckIn";
import { Icon } from "./Icon";
import { fmtTime } from "./planner";

const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
// A run this long or longer shows as a flame and n (n then "w" for weeks).
const STREAK_FROM = 2;
const MIN_ACROSS = 4; // rings never spread wider than four across,
const MAX_ACROSS = 5; // and a sixth goes on a second row
// 4800 -> "4.8k", 8000 -> "8k"
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));
const RING = 2 * Math.PI * 20;

// What a habit shows, whichever way it's drawn: its state, how full it is and the small text.
// `at`: its reminder time, until something's logged that day.
type Look = { state: "open" | "done" | "over" | "off"; share: number; sub: string; streak: Streak; at?: string };

// The habits (day log items). On a phone, a row of rings: the ones still to do, each with an arc for how far along it is,
// then one solid "n done" ring that opens the finished ones, so they can still be undone. On a laptop, pills: a bar along
// the bottom shows the progress and a finished one is solid. A tick item ticks in one tap; a number item takes its count
// in place. Ticks made on the day itself keep their time.
export function Habits({ date, log, onChange, laptop }: { date: string; log: DayLog; onChange: (log: DayLog) => void; laptop: boolean }) {
  const items = useLogItems();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [foldOpen, setFoldOpen] = useState(false);
  const onDay = date === getTodayDate();
  const logs = useLogs(date, log);
  const streaks = useMemo(() => Object.fromEntries(items.map((i) => [i.id, habitStreak(logs, i, date)])), [items, logs, date]);
  if (!items.length) return null;

  const save = (id: string) => {
    const n = parseInt(text.replace(/[^\d]/g, ""), 10);
    onChange(setLogCount(date, id, Number.isFinite(n) ? n : undefined));
    setEditing(null);
  };
  const look = (i: LogItemDef): Look => {
    const status = dayStatus(log, i, date);
    const progress = habitProgress(logs, i, date);
    const streak = streaks[i.id];
    const at = i.remindAt === undefined ? undefined : fmtTime(i.remindAt);
    const share = progress?.of ? Math.min(1, progress.value / progress.of) : 0;
    if (i.kind === "tick") {
      const tick = log.ticks?.[i.id];
      const week = progress ? `${progress.value}/${progress.of} wk` : "";
      const sub = tick ? [tick.at !== undefined ? fmtTime(tick.at) : "done", week].filter(Boolean).join(" · ") : status === "off" ? "rest day" : week || "tap";
      return { state: tick || status === "done" ? "done" : status === "off" ? "off" : "open", share, sub, streak, at: tick || status === "off" ? undefined : at };
    }
    const n = log.counts?.[i.id];
    const unit = i.unit === "min" ? "m" : "";
    const sub = progress?.of ? `${short(n ?? 0)}/${short(progress.of)}${unit}${i.target?.kind === "atMost" ? " max" : ""}` : n ? `${n.toLocaleString("en-IN")}${unit}` : (i.unit ?? "add");
    return { state: progress?.over ? "over" : status === "done" ? "done" : status === "off" ? "off" : "open", share, sub, streak, at: n || status !== "missed" ? undefined : at };
  };
  const tap = (i: LogItemDef) => {
    if (i.kind === "tick") return onChange(setLogTick(date, i.id, !log.ticks?.[i.id], onDay ? minuteNow() : undefined));
    const n = log.counts?.[i.id];
    setText(n ? String(n) : "");
    setEditing(i.id);
  };
  const name = (i: LogItemDef) => {
    const p = i.kind === "number" ? habitProgress(logs, i, date) : null;
    return p ? `${i.label}: ${p.value} of ${i.target?.kind === "atMost" ? "at most " : ""}${p.of}${p.over ? ", over the limit" : ""}` : undefined;
  };
  const input = (i: LogItemDef, className: string) => (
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
      className={`font-bfm font-bold focus:outline-none ${className}`}
    />
  );

  const pill = (i: LogItemDef) => {
    const l = look(i);
    if (editing === i.id)
      return (
        <label key={i.id} className="flex min-h-[34px] items-center gap-2 rounded-[10px] bg-bf-s1 px-2.5 text-[13px] font-extrabold ring-2 ring-bf-ink">
          {i.label}
          {input(i, "w-16 bg-transparent text-[13px]")}
        </label>
      );
    const solid = l.state === "done" ? "bg-bf-ink text-bf-bg" : l.state === "over" ? "bg-bf-late text-white" : `bg-bf-s1 ${l.state === "off" ? "opacity-60" : ""}`;
    return (
      <button key={i.id} onClick={() => tap(i)} aria-pressed={i.kind === "tick" ? !!log.ticks?.[i.id] : undefined} aria-label={name(i)} title={l.state === "done" ? l.sub : undefined} className={`relative flex min-h-[34px] items-center gap-1.5 overflow-hidden rounded-[10px] px-2.5 text-[13px] font-extrabold active:scale-95 ${solid}`}>
        {l.state === "done" && <Icon name="check" />}
        <span>{i.label}</span>
        {l.state !== "done" && <span className={`font-bfm text-[11px] font-medium ${l.state === "over" ? "" : "text-bf-muted"}`}>{[l.sub === "tap" ? "" : l.sub, l.at].filter(Boolean).join(" · ")}</span>}
        <Flame item={i} streak={l.streak} />
        {l.state === "open" && l.share > 0 && <span aria-hidden className="absolute bottom-0 left-0 h-1 bg-bf-ink" style={{ width: `${l.share * 100}%` }} />}
      </button>
    );
  };

  const ring = (i: LogItemDef) => {
    const l = look(i);
    if (editing === i.id)
      return (
        <label key={i.id} className="flex min-w-0 flex-col items-center gap-[5px]">
          {input(i, "h-12 w-full max-w-[4.5rem] rounded-xl bg-bf-s1 text-center text-sm ring-2 ring-bf-ink")}
          <span className="max-w-full truncate text-xs font-extrabold">{i.label}</span>
        </label>
      );
    return (
      <button key={i.id} onClick={() => tap(i)} aria-pressed={i.kind === "tick" ? !!log.ticks?.[i.id] : undefined} aria-label={name(i)} className={`flex min-w-0 flex-col items-center gap-[5px] active:scale-95 ${l.state === "off" ? "opacity-60" : ""}`}>
        <span className="relative">
          <Circle state={l.state} share={l.share} />
          {l.state !== "done" && (
            <span className="absolute inset-0 grid place-items-center">
              <Flame item={i} streak={l.streak} />
            </span>
          )}
        </span>
        <span className="max-w-full truncate text-xs font-extrabold">{i.label}</span>
        <span className={`max-w-full truncate font-bfm text-[11px] ${l.state === "over" ? "text-bf-late" : "text-bf-muted"}`}>{l.at ?? l.sub}</span>
        {l.state === "done" && <Flame item={i} streak={l.streak} />}
      </button>
    );
  };

  const isDone = (i: LogItemDef) => dayStatus(log, i, date) === "done";
  const open = items.filter((i) => !isDone(i));
  const done = items.filter(isDone);
  if (laptop)
    return (
      <section aria-label="Habits" className="flex flex-col gap-2">
        <h2 className="text-[13px] font-black uppercase tracking-tight [font-stretch:115%]">Habits</h2>
        <div role="group" aria-label="Log items" className="flex flex-wrap gap-1.5">
          {[...open, ...done].map(pill)}
        </div>
      </section>
    );
  const across = Math.min(MAX_ACROSS, Math.max(MIN_ACROSS, open.length + (done.length ? 1 : 0)));
  return (
    <section aria-label="Habits">
      <div role="group" aria-label="Log items" className="grid gap-x-1 gap-y-3" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
        {open.map(ring)}
        {done.length > 0 && (
          <button onClick={() => setFoldOpen((o) => !o)} aria-expanded={foldOpen} className="flex min-w-0 flex-col items-center gap-[5px] active:scale-95">
            <Circle state="done" share={1} />
            <span className="text-xs font-extrabold">{done.length} done</span>
            <span className="font-bfm text-[11px] text-bf-muted">{foldOpen ? "fold" : "see all"}</span>
          </button>
        )}
        {foldOpen && done.map(ring)}
      </div>
    </section>
  );
}

// A habit's ring: an arc for its progress, solid with a tick once it's done, red over a limit.
function Circle({ state, share }: { state: Look["state"]; share: number }) {
  const full = state === "done";
  return (
    <svg aria-hidden viewBox="0 0 48 48" className={`block h-12 w-12 ${state === "over" ? "text-bf-late" : "text-bf-ink"}`} data-share={full ? 1 : Number(share.toFixed(2))}>
      <circle cx="24" cy="24" r="20" strokeWidth="5" className={full ? "fill-current stroke-current" : "fill-none stroke-bf-s2"} />
      {!full && share > 0 && <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${RING * share} ${RING}`} transform="rotate(-90 24 24)" />}
      {full && <path d="m16 24 6 6 11-12" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="stroke-bf-bg" />}
    </svg>
  );
}

function Flame({ item, streak }: { item: LogItemDef; streak: Streak }) {
  if (streak.n < STREAK_FROM) return null;
  return (
    <span aria-label={`${item.label}: ${streak.n} ${streak.unit}s in a row`} className="inline-flex items-center gap-0.5 font-bfm text-[11px] font-bold">
      <Icon name="flame" className="text-orange-500" />
      {streak.n}
      {streak.unit === "week" ? "w" : ""}
    </span>
  );
}
