"use client";

import { forwardRef, useEffect, useId, useMemo, useState } from "react";
import { addWater, getTodayDate, loadAllDayLogs, updateDayLog, WATER_STEP, type DayLog } from "@/lib/todos";
import { habitStreak, waterItem } from "@/lib/plannerHabits";
import { sleepHours } from "@/lib/plannerInsights";
import { useWaterGoal } from "@/lib/plannerSettings";
import { ClockTimePicker, formatClock } from "./ClockTimePicker";
import { Icon } from "./Icon";
import { fmtTime } from "./planner";

const litres = (ml: number) => `${(ml / 1000).toFixed(2).replace(/\.?0+$/, "")} L`;
const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const CELL = "flex min-w-0 flex-col items-start gap-0.5 rounded-xl bg-bf-s1 px-2 py-1.5 text-left";
const LABEL = "font-bfm text-[11px] uppercase tracking-wide text-bf-muted";
const SMALL = "flex-1 rounded-lg bg-bf-s2 px-1.5 py-1 text-[11px] font-bold";

// The last weight logged before `date`, to show the change from it.
export function previousWeight(logs: Record<string, DayLog>, date: string): number | undefined {
  const before = Object.keys(logs)
    .filter((d) => d < date && logs[d].weight !== undefined)
    .sort();
  return before.length ? logs[before[before.length - 1]].weight : undefined;
}

// "▲0.3" / "▼0.5" / "±0" from the last weight logged, in kg.
export function weightChange(now: number | undefined, before: number | undefined): string | null {
  if (now === undefined || before === undefined) return null;
  const d = Math.round((now - before) * 10) / 10;
  return d > 0 ? `▲${d.toFixed(1)}` : d < 0 ? `▼${Math.abs(d).toFixed(1)}` : "±0";
}

// A glass that fills with the day's water, up to the goal.
function Glass({ share }: { share: number }) {
  const clip = useId();
  return (
    <svg aria-hidden data-testid="water-glass" viewBox="0 0 20 28" className="h-8 w-[22px] shrink-0">
      <defs>
        <clipPath id={clip}>
          <path d="M2.5 2h15l-2.2 23.5h-10.6z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y="0" width="20" height="28" className="fill-current opacity-10" />
        <rect x="0" y="0" width="20" height="28" className="fill-current opacity-70 transition-transform duration-500 ease-out" style={{ transform: `scaleY(${share})`, transformOrigin: "bottom", transformBox: "fill-box" }} />
      </g>
      <path d="M2.5 2h15l-2.2 23.5h-10.6z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

// The check-in: woke up, slept, weight and water in one row, always on Today. Woke and slept open the clock
// picker. Slept shows the hours as Stats counts them with the bedtime under it. Water adds a glass in a tap;
// its litres open − glass, + bottle and the times of the day's drinks. `bar`: the laptop's place in the header's date
// row, four to a row at every width, with the water details dropping over the page instead of pushing the header down.
export const CheckIn = forwardRef<HTMLDivElement, { date: string; log: DayLog; onChange: (log: DayLog) => void; bar?: boolean }>(function CheckIn({ date, log, onChange, bar }, ref) {
  const [weight, setWeight] = useState("");
  const [waterOpen, setWaterOpen] = useState(false);
  // Follow the stored weight when it arrives or changes elsewhere, but not while it's being typed (the same number).
  useEffect(() => {
    setWeight((w) => ((Number.isFinite(parseFloat(w)) ? parseFloat(w) : undefined) === log.weight ? w : log.weight !== undefined ? String(log.weight) : ""));
  }, [date, log.weight]);
  useEffect(() => setWaterOpen(false), [date]);
  const goal = useWaterGoal();
  const water = log.water ?? 0;
  const onDay = date === getTodayDate();
  // Re-read the stored logs when this day's log changes, so the hours and the streak follow at once.
  const logs = useMemo(() => ({ ...loadAllDayLogs(), [date]: log }), [date, log]);
  const slept = sleepHours(logs, date);
  const change = weightChange(log.weight, previousWeight(logs, date));
  const streak = useMemo(() => habitStreak(logs, waterItem(goal), date), [logs, goal, date]);

  return (
    <section aria-label="Check-in" ref={ref} tabIndex={-1} className={`focus:outline-none ${bar ? "relative" : ""}`}>
      <div className={`grid grid-cols-4 gap-1.5 ${bar ? "" : "xl:grid-cols-2"}`}>
        <ClockTimePicker label="Woke up" value={log.wake ?? ""} fallback="07:00" compact onChange={(v) => onChange(updateDayLog(date, { wake: v || undefined }))} />
        <ClockTimePicker
          label="Went to sleep"
          title="Slept"
          main={slept !== null ? `${slept.toFixed(1).replace(/\.0$/, "")} h` : "—"}
          sub={log.sleep ? `bed ${formatClock(log.sleep).replace(" ", "")}` : "set bedtime"}
          value={log.sleep ?? ""}
          fallback="22:30"
          bedtime
          compact
          onChange={(v) => onChange(updateDayLog(date, { sleep: v || undefined }))}
        />
        <label className={CELL}>
          <span className={LABEL}>Weight</span>
          <span className="flex w-full items-baseline gap-1 text-sm font-semibold tabular-nums">
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="0.1"
              aria-label="Weight in kg"
              placeholder="0.0"
              value={weight}
              onChange={(e) => {
                setWeight(e.target.value);
                const kg = parseFloat(e.target.value);
                onChange(updateDayLog(date, { weight: Number.isFinite(kg) ? kg : undefined }));
              }}
              className="w-full min-w-0 bg-transparent placeholder-bf-muted focus:outline-none"
            />
            <span className="text-[11px] font-normal text-bf-muted">kg</span>
          </span>
          {change && (
            <span aria-label={`Change since the last weight: ${change}`} className="font-bfm text-[11px] text-bf-muted tabular-nums">
              {change}
            </span>
          )}
        </label>
        <div className={`${CELL} bg-bf-water text-bf-water-ink`}>
          <span className="flex w-full items-center justify-between">
            <span className="font-bfm text-[11px] uppercase tracking-wide opacity-75">Water</span>
            {streak.n >= 2 && (
              <span aria-label={`Water: ${streak.n} ${streak.unit}s in a row`} className="inline-flex items-center gap-0.5 font-bfm text-[11px] font-bold">
                <Icon name="flame" className="text-orange-500" />
                {streak.n}
                {streak.unit === "week" ? "w" : ""}
              </span>
            )}
          </span>
          <span className="flex w-full items-end justify-between gap-1">
            <span className="flex min-w-0 flex-col items-start gap-0.5">
              <button onClick={() => setWaterOpen((o) => !o)} aria-expanded={waterOpen} aria-label="Water details" className="text-left text-sm font-semibold tabular-nums">
                <b data-testid="water-total">{litres(water)}</b>
                <span className="text-[11px] opacity-75"> / {litres(goal)}</span>
              </button>
              <button onClick={() => onChange(addWater(date, WATER_STEP, onDay ? minuteNow() : undefined))} aria-label="More water" className="rounded-lg bg-bf-water-ink px-1.5 py-0.5 text-[11px] font-extrabold text-bf-water active:scale-95">
                + Glass
              </button>
            </span>
            <Glass share={goal ? Math.min(1, water / goal) : 0} />
          </span>
        </div>
      </div>
      {waterOpen && (
        <div className={`mt-1.5 flex flex-col gap-1.5 rounded-xl bg-bf-s1 px-2.5 py-2 ${bar ? "absolute right-0 z-50 w-72 border border-bf-line shadow-2xl" : ""}`}>
          <div className="flex gap-1">
            <button aria-label="Less water" onClick={() => onChange(addWater(date, -WATER_STEP))} className={SMALL}>
              − Glass
            </button>
            <button aria-label="Add a bottle" onClick={() => onChange(addWater(date, WATER_STEP * 2, onDay ? minuteNow() : undefined))} className={SMALL}>
              + Bottle
            </button>
          </div>
          <p aria-label="Drink times" className="font-bfm text-[11px] text-bf-muted">
            {log.drinks?.length ? `Drinks: ${log.drinks.map((d) => `${fmtTime(d.at)} ${d.ml} ml`).join(" · ")}` : "No drink times yet. They're noted when you add water on the day itself."}
          </p>
        </div>
      )}
    </section>
  );
});
