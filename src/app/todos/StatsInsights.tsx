"use client";

import { useMemo } from "react";
import {
  MIN_PATTERN_DAYS,
  MIN_PATTERN_GAP,
  SLEEP_TARGET,
  computeLogTrends,
  computePatterns,
  computeTimeFit,
  FIT_TOLERANCE,
  MIN_FIT_TASKS,
  type Pattern,
  type TimeFit,
  type Trend,
  type TrendPoint,
} from "@/lib/todos/plannerInsights";
import { tagColor, tagLabel, useWaterGoal } from "@/lib/todos/plannerSettings";
import { shiftDate, type DayLog, type TagId, type Todo } from "@/lib/todos/todos";
import { fmtDuration, formatShortDate } from "./planner";
import { Card, Legend, NO_TAG_COLOR, PLANNED, TableToggle, Tiles, Tip } from "./StatsParts";

// The current stats page's day log trends, patterns and planned vs. actual time, restyled.

const litres = (ml: number) => `${(ml / 1000).toFixed(1)} L`;
const sleepText = (h: number) => `${h.toFixed(1)} h`;
const kg = (v: number) => `${v.toFixed(1)} kg`;
export const rangeLabel = (p: TrendPoint) => (p.start === p.end ? formatShortDate(p.start) : `${formatShortDate(p.start)} – ${formatShortDate(p.end)}`);
const signed = (v: number, text: (abs: number) => string) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${text(Math.abs(v))}`;

type Days = Record<string, Todo[]>;

// Stats → Body: sleep, water and weight over the period chosen.
export function BodyTrends({ logs, from, today, compare }: { logs: Record<string, DayLog>; from: string; today: string; compare: boolean }) {
  const trends = useMemo(() => computeLogTrends(logs, from, today, compare), [logs, from, today, compare]);
  const goal = useWaterGoal();
  if (!trends.sleep.points.concat(trends.water.points, trends.weight.points).some((p) => p.value !== null))
    return <p className="rounded-[16px] border-2 border-dashed border-bf-line p-10 text-center text-sm text-bf-muted">Log sleep, water or weight in the day log to see them here.</p>;

  const change = (t: Trend, text: (abs: number) => string) => {
    if (t.previous === null || t.average === null) return "";
    const gap = t.average - t.previous;
    return text(Math.abs(gap)) === text(0) ? "About the same as the period before" : `${signed(gap, text)} vs. the period before`;
  };
  // Days the water goal was met, out of the days water was logged (today counts once it's met).
  let logged = 0;
  let hit = 0;
  let lastWeight: number | null = null;
  for (let d = from; d <= today; d = shiftDate(d, 1)) {
    const water = logs[d]?.water;
    if (logs[d]?.weight) lastWeight = logs[d]!.weight!;
    if (!water || (d === today && water < goal)) continue;
    logged++;
    if (water >= goal) hit++;
  }
  return (
    <>
      <Tiles
        label="Body summary"
        tiles={[
          { label: "Avg sleep", value: trends.sleep.average === null ? "–" : sleepText(trends.sleep.average), sub: `target ${SLEEP_TARGET} h` },
          { label: "Avg water", value: trends.water.average === null ? "–" : litres(trends.water.average), sub: `goal ${litres(goal)}` },
          { label: "Water goal", value: `${hit} ${hit === 1 ? "day" : "days"}`, sub: logged ? `of ${logged} logged` : "nothing logged" },
          { label: "Weight", value: lastWeight === null ? "–" : kg(lastWeight), sub: trends.weightChange === null ? "latest" : `${signed(trends.weightChange, kg)} in this period` },
        ]}
      />
      <div className="grid gap-3 lg:grid-cols-3">
        <BarTrend
          title="Sleep"
          trend={trends.sleep}
          format={sleepText}
          target={SLEEP_TARGET}
          targetLabel={`${SLEEP_TARGET} h`}
          sub={change(trends.sleep, sleepText) || "Hours slept the night before"}
          empty="Log when you went to sleep and woke up to see this."
        />
        <BarTrend
          title="Water"
          trend={trends.water}
          format={litres}
          target={goal}
          targetLabel={`${litres(goal)} goal`}
          sub={change(trends.water, litres) || "Per day, leaving out today"}
          empty="Log your water to see this."
          bar="bg-bf-water-ink"
        />
        <WeightTrend trend={trends.weight} change={trends.weightChange} />
      </div>
    </>
  );
}

// Stats → Tasks: how much you finish set against sleep and water; hidden until either has been logged.
export function PatternsCard({ days, logs, from, today }: { days: Days; logs: Record<string, DayLog>; from: string; today: string }) {
  const goal = useWaterGoal();
  const patterns = useMemo(() => computePatterns(days, logs, from, shiftDate(today, -1), goal), [days, logs, from, today, goal]);
  if (!Object.values(logs).some((l) => l.water || l.sleep || l.wake)) return null;
  return <Patterns patterns={patterns} goal={goal} />;
}

export function Headline({ value, note }: { value: string; note?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <span className="text-[26px] font-black tabular-nums [font-stretch:115%]">{value}</span>
      {note && <span className="shrink-0 font-bfm text-[11px] text-bf-muted">{note}</span>}
    </div>
  );
}

function BarTrend({ title, trend, format, target, targetLabel, sub, empty, bar = "bg-bf-ink" }: { title: string; trend: Trend; format: (v: number) => string; target: number; targetLabel: string; sub: string; empty: string; bar?: string }) {
  const max = Math.max(target * 1.25, ...trend.points.map((p) => p.value ?? 0));
  return (
    <Card title={title} sub={sub}>
      {trend.average === null && trend.points.every((p) => p.value === null) ? (
        <p className="text-sm text-bf-muted">{empty}</p>
      ) : (
        <>
          <Headline value={trend.average === null ? "–" : `${format(trend.average)} avg`} note={`┄ ${targetLabel}`} />
          <div className="relative h-28">
            <div className="pointer-events-none absolute inset-x-0 z-[1] border-t border-dashed border-bf-muted" style={{ bottom: `${(target / max) * 100}%` }} />
            <div className="flex h-full items-end gap-0.5">
              {trend.points.map((p) => (
                <div key={p.start} tabIndex={0} className="group relative flex h-full min-w-0 flex-1 items-end outline-none" aria-label={`${rangeLabel(p)}: ${p.value === null ? "not logged" : format(p.value)}`}>
                  <Tip>
                    <span className="block opacity-70">{rangeLabel(p)}</span>
                    <span className="font-bold">{p.value === null ? "Not logged" : format(p.value)}</span>
                  </Tip>
                  {p.value !== null && <div className={`w-full rounded-t ${bar}`} style={{ height: `${Math.max((p.value / max) * 100, 2)}%` }} />}
                </div>
              ))}
            </div>
          </div>
          <TableToggle head={["Date", title]} rows={trend.points.filter((p) => p.value !== null).map((p) => [rangeLabel(p), format(p.value!)])} />
        </>
      )}
    </Card>
  );
}

// A line on a scale fitted to its own range, not from zero: weight is read by its slope, and so are steps.
export function LineChart({ points, format }: { points: TrendPoint[]; format: (v: number) => string }) {
  const known = points.filter((p) => p.value !== null);
  const values = known.map((p) => p.value!);
  const spread = Math.max(...values) - Math.min(...values);
  const pad = spread ? spread * 0.1 : Math.max(Math.abs(values[0]) * 0.05, 0.5);
  const low = Math.min(...values) - pad;
  const high = Math.max(...values) + pad;
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (v: number) => 100 - ((v - low) / (high - low)) * 100;
  const line = points.flatMap((p, i) => (p.value === null ? [] : [`${x(i)},${y(p.value)}`])).join(" ");
  const last = points.lastIndexOf(known[known.length - 1]);
  return (
    <div className="relative h-28 text-bf-ink">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute inset-0 flex">
        {points.map((p, i) => (
          <div key={p.start} tabIndex={p.value === null ? undefined : 0} className="group relative min-w-0 flex-1 outline-none" aria-label={p.value === null ? undefined : `${rangeLabel(p)}: ${format(p.value)}`}>
            {p.value !== null && (
              <>
                <Tip>
                  <span className="block opacity-70">{rangeLabel(p)}</span>
                  <span className="font-bold">{format(p.value)}</span>
                </Tip>
                <span
                  className="absolute left-1/2 box-content h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bf-s1 bg-bf-ink opacity-0 group-hover:opacity-100 group-focus:opacity-100"
                  style={{ top: `${y(p.value)}%`, opacity: i === last ? 1 : undefined }}
                />
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function WeightTrend({ trend, change }: { trend: Trend; change: number | null }) {
  const known = trend.points.filter((p) => p.value !== null);
  return (
    <Card title="Weight" sub={change === null ? "Your logged weight" : `${signed(change, kg)} over this period`}>
      {!known.length ? (
        <p className="text-sm text-bf-muted">Log your weight to see this.</p>
      ) : (
        <>
          <Headline value={`${kg(known[known.length - 1].value!)} latest`} />
          <LineChart points={trend.points} format={kg} />
          <TableToggle head={["Date", "Weight"]} rows={known.map((p) => [rangeLabel(p), kg(p.value!)])} />
        </>
      )}
    </Card>
  );
}

const patternText = (goal: number): Record<Pattern["id"], { met: string; title: string }> => ({
  sleep: { title: `After ${SLEEP_TARGET}+ hours of sleep`, met: `after ${SLEEP_TARGET}+ hours of sleep` },
  water: { title: `Reaching your ${litres(goal)} water goal`, met: `on days you reached your ${litres(goal)} water goal` },
});

function Patterns({ patterns, goal }: { patterns: Pattern[]; goal: number }) {
  const PATTERN_TEXT = patternText(goal);
  return (
    <Card title="Patterns in your days" sub="How much of your tasks you finish, set against your day log. A pattern, not proof of a cause.">
      <ul className="grid gap-2 md:grid-cols-2">
        {patterns.map((p) => {
          const text = PATTERN_TEXT[p.id];
          return (
            <li key={p.id} className="rounded-[12px] bg-bf-s2 p-3 text-sm">
              <div className="font-extrabold">{text.title}</div>
              {!p.enough ? (
                <p className="mt-1 font-bfm text-[11px] text-bf-muted">
                  Needs at least {MIN_PATTERN_DAYS} days each way, with tasks and a log entry. So far: {p.met.days} and {p.missed.days}.
                </p>
              ) : (
                <>
                  <p className="mt-1">
                    {Math.abs(p.gap) < MIN_PATTERN_GAP ? "No clear difference so far." : `You finish ${p.gap > 0 ? "more" : "less"} of your tasks ${text.met}: ${p.met.rate}% vs. ${p.missed.rate}%.`}
                  </p>
                  <p className="mt-1 font-bfm text-[11px] tabular-nums text-bf-muted">
                    {p.met.days} days that did, {p.missed.days} that didn&apos;t
                  </p>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const tagName = (tag: TagId | null) => (tag ? `${tagLabel(tag)} tasks` : "Untagged tasks");

function fitHeadline(f: TimeFit): string {
  if (Math.abs(f.overBy) < FIT_TOLERANCE) return `${tagName(f.tag)} run about as planned`;
  return `${tagName(f.tag)} run ${Math.abs(f.overBy)}% ${f.overBy > 0 ? "over" : "under"}`;
}

export function TimeFitCard({ days, from, today }: { days: Days; from: string; today: string }) {
  const fits = useMemo(() => computeTimeFit(days, from, today), [days, from, today]);
  const max = Math.max(...fits.flatMap((f) => [f.planned, f.actual]), 1);
  return (
    <Card title="Planned vs. actual time" sub="Finished time blocks with focus-timer time. Sessions under ¼ or over 4× the plan are left out.">
      {!fits.length ? (
        <p className="text-sm text-bf-muted">Finish {MIN_FIT_TASKS} time blocks with the same tag using the focus timer to see how your estimates hold up.</p>
      ) : (
        <>
          <Legend items={[[PLANNED, "Planned"], ["bg-bf-ink", "Actual"]]} />
          <ul className="flex flex-col gap-4">
            {fits.map((f) => (
              <li key={f.tag ?? "none"} className="text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="h-2 w-2 shrink-0 self-center rounded-full" style={{ background: f.tag ? tagColor(f.tag) : NO_TAG_COLOR }} />
                  <span className="font-extrabold">{fitHeadline(f)}</span>
                  <span className="font-bfm text-[11px] text-bf-muted">
                    {f.tasks} tasks
                    {Math.abs(f.overBy) >= FIT_TOLERANCE && f.suggested !== f.typical ? ` · plan about ${fmtDuration(f.suggested)} instead of ${fmtDuration(f.typical)}` : ""}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-col gap-0.5">
                  <div className={`h-2 rounded-r ${PLANNED}`} style={{ width: `${(f.planned / max) * 100}%` }} aria-label={`Planned ${fmtDuration(f.planned)}`} />
                  <div className="h-2 rounded-r bg-bf-ink" style={{ width: `${(f.actual / max) * 100}%` }} aria-label={`Actual ${fmtDuration(f.actual)}`} />
                </div>
              </li>
            ))}
          </ul>
          <TableToggle
            head={["Tag", "Tasks", "Planned", "Actual", "Difference"]}
            rows={fits.map((f) => [f.tag ? tagLabel(f.tag) : "No tag", f.tasks, fmtDuration(f.planned), fmtDuration(f.actual), `${f.overBy > 0 ? "+" : ""}${f.overBy}%`])}
          />
        </>
      )}
    </Card>
  );
}
