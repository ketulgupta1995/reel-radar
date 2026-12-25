"use client";

import { forwardRef, useEffect, useId, useMemo, useState } from "react";
import { addWater, getTodayDate, loadAllDayLogs, loadDayLog, updateDayLog, WATER_STEP, type DayLog } from "@/lib/todos/todos";
import { habitStreak, waterItem } from "@/lib/todos/plannerHabits";
import { sleepHours } from "@/lib/todos/plannerInsights";
import { bedtimeDay, checkInLeft } from "@/lib/todos/plannerToday";
import { useWaterGoal } from "@/lib/todos/plannerSettings";
import { ClockTimePicker, formatClock } from "./ClockTimePicker";
import { Icon } from "./Icon";
import { fmtTime } from "./planner";

const litres = (ml: number) => `${(ml / 1000).toFixed(2).replace(/\.?0+$/, "")} L`;
const minuteNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
const NAME = "text-xs text-bf-muted";
const VALUE = "whitespace-nowrap text-base font-extrabold leading-tight tabular-nums";
const NOTE = "font-bfm text-[11px] tracking-tight text-bf-muted";
const BOX = "flex min-h-16 items-center justify-between gap-1 rounded-xl py-2 pl-3 pr-2 text-left";
const SMALL = "flex-1 rounded-lg bg-bf-s2 px-1.5 py-2 text-xs font-bold";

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
    <svg aria-hidden data-testid="water-glass" viewBox="0 0 20 28" className="h-8 w-[22px] shrink-0 text-bf-water-ink">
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

// This day's logs with the one on screen, re-read when it changes, so the hours and the streak follow at once.
export const useLogs = (date: string, log: DayLog) => useMemo(() => ({ ...loadAllDayLogs(), [date]: log }), [date, log]);

// The check-in, on the day's timeline: woke up, last night's bedtime, weight and water. `look`: "line" is a phone's folded
// line (the hours slept and the weight, or how much is left to fill in) where water still takes one tap; "boxes" is the
// phone's open card; "columns" the laptop's, all on one line. `onFold` puts the open card or line the other way.
// Slept shows the hours as Stats counts them with the bedtime under it. The litres open − glass, + bottle and drink times.
export const CheckIn = forwardRef<HTMLDivElement, { date: string; now: number; log: DayLog; onChange: (log: DayLog) => void; look: "line" | "boxes" | "columns"; onFold?: () => void; onTyping?: (typing: boolean) => void }>(function CheckIn(
  { date, now, log, onChange, look, onFold, onTyping },
  ref
) {
  const [weight, setWeight] = useState("");
  const [waterOpen, setWaterOpen] = useState(false);
  // Follow the stored weight when it arrives or changes elsewhere, but not while it's being typed (the same number).
  useEffect(() => {
    setWeight((w) => ((Number.isFinite(parseFloat(w)) ? parseFloat(w) : undefined) === log.weight ? w : log.weight !== undefined ? String(log.weight) : ""));
  }, [date, log.weight]);
  useEffect(() => setWaterOpen(false), [date, look]);
  const goal = useWaterGoal();
  const water = log.water ?? 0;
  const today = getTodayDate();
  const logs = useLogs(date, log);
  const slept = sleepHours(logs, date);
  const hours = slept === null ? null : `${slept.toFixed(1).replace(/\.0$/, "")} h`;
  const change = weightChange(log.weight, previousWeight(logs, date));
  const streak = useMemo(() => habitStreak(logs, waterItem(goal), date), [logs, goal, date]);
  const drink = (ml: number) => onChange(addWater(date, ml, date === today && ml > 0 ? minuteNow() : undefined));

  if (look === "line") {
    const left = checkInLeft(logs, date);
    return (
      <section aria-label="Check-in" ref={ref} tabIndex={-1} className="-mt-1 flex min-h-11 items-center whitespace-nowrap text-sm font-extrabold focus:outline-none">
        <button onClick={onFold} aria-expanded={false} aria-label="Open the check-in" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
          {left > 0 ? (
            <span>
              Check-in <span className="font-semibold text-bf-muted">· {left} left</span>
            </span>
          ) : (
            <>
              <span>
                <span className="font-semibold text-bf-muted">Slept </span>
                {hours ?? "—"}
              </span>
              <span>{log.weight} kg</span>
            </>
          )}
        </button>
        <button onClick={() => drink(WATER_STEP)} aria-label="More water" className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-bf-water px-2.5 text-bf-water-ink active:scale-95">
          <Icon name="drop" />
          <span data-testid="water-total">{litres(water)}</span>
          <Icon name="plus" className="text-base" />
        </button>
      </section>
    );
  }

  const boxes = look === "boxes";
  const bedDay = bedtimeDay(logs, date, today, now);
  const bed = logs[bedDay]?.sleep;
  const value = boxes ? VALUE : `${VALUE} !text-sm`;
  return (
    <section aria-label="Check-in" ref={ref} tabIndex={-1} className={`flex flex-col gap-3 bg-bf-s1 focus:outline-none ${boxes ? "rounded-[20px] p-3.5" : "rounded-xl px-3 py-1"}`}>
      {boxes && (
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-black leading-none tracking-tight [font-stretch:112%]">Check-in</h2>
          {onFold && (
            <button onClick={onFold} aria-expanded aria-label="Fold the check-in" className="-my-3 -mr-2 grid h-11 w-11 place-items-center text-bf-muted">
              <Icon name="chevronUp" className="text-lg" />
            </button>
          )}
        </div>
      )}
      <div className={boxes ? "grid grid-cols-2 gap-2" : "flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1 min-[1400px]:gap-x-[18px]"}>
        <div>
          <ClockTimePicker look={boxes ? "box" : "column"} label="Woke up" value={log.wake ?? ""} fallback="07:00" onChange={(v) => onChange(updateDayLog(date, { wake: v || undefined }))} />
        </div>
        <div>
          <ClockTimePicker
            look={boxes ? "box" : "column"}
            label="Went to sleep"
            title={hours ? "Slept" : "Bedtime"}
            main={hours ?? undefined}
            sub={hours ? (bed ? `bed ${formatClock(bed).replace(" ", "")}` : "set bedtime") : bedDay !== date ? "last night" : date === today ? "tonight" : undefined}
            value={bed ?? ""}
            fallback="22:30"
            bedtime
            popoverRight
            onChange={(v) => {
              const next = updateDayLog(bedDay, { sleep: v || undefined });
              onChange(bedDay === date ? next : { ...loadDayLog(date) });
            }}
          />
        </div>
        <label className={boxes ? `${BOX} bg-bf-s2` : "flex items-center"}>
          <span className={boxes ? "flex min-w-0 flex-col gap-[3px]" : "flex items-baseline gap-1.5"}>
            <span className={NAME}>Weight</span>
            <span className={`flex items-baseline gap-1 ${value}`}>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                aria-label="Weight in kg"
                placeholder="Add kg"
                value={weight}
                onFocus={() => onTyping?.(true)}
                onBlur={() => onTyping?.(false)}
                onChange={(e) => {
                  setWeight(e.target.value);
                  const kg = parseFloat(e.target.value);
                  onChange(updateDayLog(date, { weight: Number.isFinite(kg) ? kg : undefined }));
                }}
                className="min-w-0 bg-transparent font-extrabold [appearance:textfield] placeholder:text-bf-ink focus:outline-none [&::-webkit-inner-spin-button]:appearance-none"
                style={{ width: weight ? `${weight.length + 0.5}ch` : "4.5em" }}
              />
              {weight && "kg"}
            </span>
            {change && (
              <span aria-label={`Change since the last weight: ${change}`} className={NOTE}>
                {change}
              </span>
            )}
          </span>
          {boxes && !weight && <Icon name="chevronRight" className="text-lg" />}
        </label>
        <div className={boxes ? `${BOX} bg-bf-water text-bf-water-ink` : "ml-auto flex items-center gap-1"}>
          <button onClick={() => setWaterOpen((o) => !o)} aria-expanded={waterOpen} aria-label="Water details" className={`flex min-w-0 text-left ${boxes ? "flex-col items-start gap-[3px]" : "items-baseline gap-1.5"}`}>
            <span className={boxes ? "text-xs" : NAME}>
              Water
              {streak.n >= 2 && (
                <span aria-label={`Water: ${streak.n} ${streak.unit}s in a row`} className="ml-1.5 font-bfm text-[11px] font-bold">
                  <Icon name="flame" className="text-orange-500" />
                  {streak.n}
                </span>
              )}
            </span>
            <b data-testid="water-total" className={value}>
              {litres(water)}
            </b>
            {(water > 0 || !boxes) && <span className={boxes ? "font-bfm text-[11px] tracking-tight opacity-75" : `${NOTE} hidden min-[1400px]:inline`}>of {litres(goal)}</span>}
          </button>
          <button onClick={() => drink(WATER_STEP)} aria-label="More water" className={`grid shrink-0 place-items-center text-lg active:scale-95 ${boxes ? "-mr-1 h-11 w-9" : "h-8 w-8 rounded-lg hover:bg-bf-s2"}`}>
            <Icon name="plus" />
          </button>
        </div>
      </div>
      {waterOpen && (
        <div className="flex items-center gap-3 border-t border-bf-s2 pt-3">
          <Glass share={goal ? Math.min(1, water / goal) : 0} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex gap-1.5">
              <button aria-label="Less water" onClick={() => drink(-WATER_STEP)} className={SMALL}>
                − Glass
              </button>
              <button aria-label="Add a bottle" onClick={() => drink(WATER_STEP * 2)} className={SMALL}>
                + Bottle
              </button>
            </div>
            <p aria-label="Drink times" className={NOTE}>
              {log.drinks?.length ? `Drinks: ${log.drinks.map((d) => `${fmtTime(d.at)} ${d.ml} ml`).join(" · ")}` : "No drink times yet. They're noted when you add water on the day itself."}
            </p>
          </div>
        </div>
      )}
    </section>
  );
});
