"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { Holding, SavingsCategory, Snapshot } from "@/lib/savings";
import {
  analyticsSeries,
  bankBreakdown,
  blendedReturn,
  CHART_COLORS,
  fdLadder,
  headline,
  holdingRows,
  lastMonths,
  liquidity,
  monthlyChanges,
  movers,
  type GroupBy,
  type Series,
} from "@/lib/savingsAnalytics";
import { monthLabel } from "@/lib/savingsMath";
import { inr } from "../shared";

// The Savings overview's analysis: range and group-by filters, headline tiles, the stacked total,
// the bank split, monthly changes, what moved, how quickly money can be used, FD maturities and
// every holding. Numbers come from lib/savingsAnalytics; this file only draws them.

const PANEL = "min-w-0 rounded-3xl border border-white/10 bg-white/[.04] p-4 sm:p-5";
const UP = CHART_COLORS[0];
const DOWN = CHART_COLORS[1];
const UP_TEXT = "text-sky-300";
const DOWN_TEXT = "text-orange-300";
const AXIS = { fill: "rgba(255,255,255,.6)", fontSize: 12 };

const RANGES = [
  { label: "6M", months: 6 },
  { label: "1Y", months: 12 },
  { label: "All", months: Infinity },
];
const GROUPS: { id: GroupBy; label: string }[] = [
  { id: "category", label: "Category" },
  { id: "bank", label: "Bank" },
  { id: "holding", label: "Holding" },
];

/** 12.4 L / 1.2 Cr: short rupees for axes and tiles. */
export const short = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e7 ? `${(a / 1e7).toFixed(2)} Cr` : a >= 1e5 ? `${(a / 1e5).toFixed(a >= 1e6 ? 1 : 2)} L` : a >= 1e3 ? `${(a / 1e3).toFixed(0)}k` : `${Math.round(a)}`;
  return `${n < 0 ? "−" : ""}₹${s}`;
};
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${inr(Math.abs(n))}`;
const pctText = (n: number) => `${Math.abs(n).toFixed(1)}%`;
const label = (month: string, withYear: boolean) => (withYear ? `${monthLabel(month)} '${month.slice(2, 4)}` : monthLabel(month));

/** A box's width, kept up to date (0 until measured, so charts never render on the server or before layout). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function Seg<T extends string | number>({ label: name, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={name} className="flex overflow-hidden rounded-xl border border-white/15">
      {options.map((o) => (
        <button
          key={String(o.id)}
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
          className={`min-h-10 px-3.5 text-[13px] ${o.id === value ? "bg-gold font-semibold text-ink" : "text-white/80 hover:text-white"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Tile({ name, value, note, testId }: { name: string; value: ReactNode; note: ReactNode; testId: string }) {
  return (
    <div data-testid={testId} className="min-w-0 rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3">
      <p className="text-[11px] uppercase tracking-[.1em] text-white/60">{name}</p>
      <p className="mt-1 text-xl font-bold tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-white/65">{note}</p>
    </div>
  );
}

function Swatch({ color }: { color: string }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />;
}

type TipProps = { active?: boolean; label?: string; payload?: { dataKey?: string | number; value?: number }[] };

/** The stacked chart's hover box: each group that month (top of the stack first) and the total. */
export function AreaTip({ active, label: month, payload, groups }: TipProps & { groups: Series["groups"] }) {
  if (!active || !payload?.length || !month) return null;
  const rows = groups.map((g) => ({ ...g, value: Number(payload.find((p) => p.dataKey === g.id)?.value ?? 0) })).filter((g) => g.value !== 0);
  return (
    <div className="min-w-48 rounded-xl border border-white/15 bg-[#1c1c28] px-3 py-2.5 text-xs shadow-xl shadow-black/40">
      <p className="mb-1.5 font-semibold">{monthLabel(month, true)}</p>
      {rows.map((g) => (
        <p key={g.id} className="flex items-center justify-between gap-4 py-px">
          <span className="flex items-center gap-1.5 text-white/80">
            <Swatch color={g.color} />
            {g.name}
          </span>
          <span className="tabular-nums">{inr(g.value)}</span>
        </p>
      ))}
      <p className="mt-1.5 flex justify-between border-t border-white/10 pt-1.5 font-semibold">
        <span>Total</span>
        <span className="tabular-nums">{inr(rows.reduce((n, g) => n + g.value, 0))}</span>
      </p>
    </div>
  );
}

/** The monthly-change chart's hover box. */
export function ChangeTip({ active, label: month, payload }: TipProps) {
  if (!active || !payload?.length || !month) return null;
  const amount = Number(payload[0].value ?? 0);
  return (
    <div className="rounded-xl border border-white/15 bg-[#1c1c28] px-3 py-2 text-xs shadow-xl shadow-black/40">
      <p className="font-semibold">{monthLabel(month, true)}</p>
      <p className={`tabular-nums ${amount < 0 ? DOWN_TEXT : UP_TEXT}`}>{signed(amount)}</p>
    </div>
  );
}

function StackedTotal({ series, by }: { series: Series; by: GroupBy }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const long = series.months.length > 12;
  const data = series.months.map((month, i) => Object.fromEntries([["month", month], ...series.groups.map((g) => [g.id, g.values[i]])]));
  const first = series.months[0];
  const last = series.months.at(-1)!;
  return (
    <section aria-label="Savings over time" className={`${PANEL} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Total by {by}</h2>
        <span className="text-xs text-white/60">Hover or tap a month</span>
      </div>
      <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-white/80">
        {series.groups.map((g) => (
          <li key={g.id} className="flex items-center gap-1.5">
            <Swatch color={g.color} />
            {g.name}
          </li>
        ))}
      </ul>
      <div ref={ref} className="h-64 sm:h-72" role="img" aria-label={`Total savings by ${by}, ${monthLabel(first, true)} to ${monthLabel(last, true)}: ${inr(series.totals[0])} to ${inr(series.totals.at(-1)!)}`}>
        {width > 0 && (
          <AreaChart width={width} height={width < 500 ? 256 : 288} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,.07)" vertical={false} />
            <XAxis dataKey="month" tickFormatter={(m: string) => label(m, long)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tickFormatter={short} tick={AXIS} tickLine={false} axisLine={false} width={64} />
            <Tooltip content={<AreaTip groups={[...series.groups].reverse()} />} cursor={{ stroke: "#f2f2f5", strokeDasharray: "3 3" }} />
            {series.groups.map((g) => (
              <Area key={g.id} dataKey={g.id} name={g.name} stackId="total" type="linear" stroke="#11111a" strokeWidth={1.5} fill={g.color} fillOpacity={0.9} isAnimationActive={false} />
            ))}
          </AreaChart>
        )}
      </div>
    </section>
  );
}

function Banks({ rows }: { rows: ReturnType<typeof bankBreakdown> }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section aria-label="By bank or institution" className={`${PANEL} flex flex-col gap-3`}>
      <h2 className="text-[15px] font-semibold">By bank / institution</h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.name} data-testid={`bank-${r.name}`} className="flex flex-col gap-1.5">
            <p className="flex justify-between gap-2 text-[13px]">
              <span className="min-w-0 truncate">
                {r.name} <span className="text-white/55">· {Math.round(r.share * 100)}%</span>
              </span>
              <span className="shrink-0 tabular-nums">
                {inr(r.value)}{" "}
                {r.change !== 0 && <span className={`text-xs ${r.change > 0 ? UP_TEXT : DOWN_TEXT}`}>{r.change > 0 ? "▲" : "▼"} {inr(Math.abs(r.change))}</span>}
              </span>
            </p>
            <div className="h-2 rounded bg-white/[.06]">
              <div className="h-2 rounded" style={{ width: `${(r.value / max) * 100}%`, background: r.color }} />
            </div>
            {r.uninsured > 0 && (
              <p className="text-xs text-amber-300">
                <span aria-hidden>⚠ </span>
                {inr(r.uninsured)} of deposits here is above the ₹5 L insurance cover
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MonthlyChange({ changes }: { changes: ReturnType<typeof monthlyChanges> }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const average = changes.reduce((n, c) => n + c.amount, 0) / changes.length;
  const fell = changes.filter((c) => c.amount < 0).length;
  return (
    <section aria-label="Change each month" className={`${PANEL} flex flex-col gap-2`}>
      <h2 className="text-[15px] font-semibold">Change each month</h2>
      <p className="text-xs text-white/65">
        Average {signed(Math.round(average))} a month · {fell} of {changes.length} fell
      </p>
      <div ref={ref} className="h-44" role="img" aria-label={`Monthly change: ${changes.map((c) => `${monthLabel(c.month, true)} ${signed(c.amount)}`).join(", ")}`}>
        {width > 0 && (
          <BarChart width={width} height={176} data={changes} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <XAxis dataKey="month" tickFormatter={(m: string) => label(m, changes.length > 12)} tick={AXIS} tickLine={false} axisLine={false} minTickGap={16} />
            <YAxis tickFormatter={short} tick={AXIS} tickLine={false} axisLine={false} width={58} />
            <Tooltip content={<ChangeTip />} cursor={{ fill: "rgba(255,255,255,.05)" }} />
            <ReferenceLine y={0} stroke="rgba(255,255,255,.25)" />
            <ReferenceLine y={average} stroke="#f2f2f5" strokeDasharray="4 4" label={{ value: "avg", position: "insideTopRight", fill: "rgba(255,255,255,.75)", fontSize: 11 }} />
            <Bar dataKey="amount" radius={[3, 3, 3, 3]} maxBarSize={22} isAnimationActive={false}>
              {changes.map((c) => (
                <Cell key={c.month} fill={c.amount < 0 ? DOWN : UP} />
              ))}
            </Bar>
          </BarChart>
        )}
      </div>
      <p className="flex gap-4 text-xs text-white/75">
        <span className="flex items-center gap-1.5">
          <Swatch color={UP} />
          Grew
        </span>
        <span className="flex items-center gap-1.5">
          <Swatch color={DOWN} />
          Fell
        </span>
      </p>
    </section>
  );
}

function Movers({ list, by, month, total }: { list: ReturnType<typeof movers>; by: GroupBy; month: string; total: number }) {
  const max = Math.max(1, ...list.map((m) => Math.abs(m.amount)));
  return (
    <section aria-label="What moved" className={`${PANEL} flex flex-col gap-2.5`}>
      <h2 className="text-[15px] font-semibold">What moved in {monthLabel(month)}</h2>
      <p className="text-xs text-white/65">
        Each {by}&apos;s part of the {signed(total)} change
      </p>
      {list.length === 0 && <p className="text-sm text-white/60">Nothing changed.</p>}
      <ul className="flex flex-col gap-2">
        {list.map((m) => {
          const w = `${(Math.abs(m.amount) / max) * 100}%`;
          return (
            <li key={m.id} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_5.5rem] items-center gap-2 text-[13px]">
              <span className="truncate">{m.name}</span>
              <span aria-hidden className="grid h-3.5 grid-cols-2">
                <span className="flex justify-end border-r border-white/25">{m.amount < 0 && <span className="rounded-l" style={{ width: w, background: DOWN }} />}</span>
                <span className="flex">{m.amount > 0 && <span className="rounded-r" style={{ width: w, background: UP }} />}</span>
              </span>
              <span className={`text-right tabular-nums ${m.amount < 0 ? DOWN_TEXT : UP_TEXT}`}>{signed(m.amount)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Liquidity({ buckets, ladder }: { buckets: ReturnType<typeof liquidity>; ladder: ReturnType<typeof fdLadder> }) {
  const max = Math.max(1, ...ladder.map((l) => l.amount));
  const maturing = ladder.reduce((n, l) => n + l.amount, 0);
  return (
    <section aria-label="How quickly you can use it" className={`${PANEL} flex flex-col gap-2.5`}>
      <h2 className="text-[15px] font-semibold">How quickly you can use it</h2>
      <div aria-hidden className="flex h-3.5 gap-0.5">
        {buckets
          .filter((b) => b.value > 0)
          .map((b) => (
            <span key={b.id} className="rounded-[3px]" style={{ width: `${b.share * 100}%`, background: b.color }} />
          ))}
      </div>
      <ul className="flex flex-col gap-1">
        {buckets.map((b) => (
          <li key={b.id} data-testid={`bucket-${b.id}`} className="flex justify-between gap-2 text-[13px]">
            <span className="flex items-center gap-1.5">
              <Swatch color={b.color} />
              {b.name}
            </span>
            <span className="tabular-nums">
              {inr(b.value)} <span className="text-white/55">{Math.round(b.share * 100)}%</span>
            </span>
          </li>
        ))}
      </ul>
      <h3 className="mt-1.5 text-[13px] font-semibold">FDs maturing in the next 12 months</h3>
      {maturing === 0 ? (
        <p className="text-xs text-white/60">None. Auto-renewing FDs keep going, so they aren&apos;t counted here.</p>
      ) : (
        <ol aria-label="FD maturities by month" className="grid h-24 grid-cols-12 items-end gap-1">
          {ladder.map((l) => (
            <li key={l.month} className="flex h-full flex-col items-center justify-end gap-0.5" title={l.amount ? `${monthLabel(l.month, true)}: ${inr(l.amount)} (${l.names.join(", ")})` : undefined}>
              {l.amount > 0 && <span className="text-[10px] tabular-nums text-white/85">{short(l.amount).replace("₹", "")}</span>}
              {l.amount > 0 && <span className="w-full rounded-t-[3px]" style={{ height: `${(l.amount / max) * 52}px`, background: UP }} />}
              <span className="text-[10px] text-white/60">{monthLabel(l.month).slice(0, 1)}</span>
              {l.amount > 0 && (
                <span className="sr-only">
                  {monthLabel(l.month, true)}: {inr(l.amount)}, {l.names.join(", ")}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((v, i) => `${((i * 80) / (values.length - 1)).toFixed(1)},${(22 - ((v - min) / span) * 20).toFixed(1)}`).join(" ");
  return (
    <svg aria-hidden viewBox="0 0 80 24" width="80" height="24">
      <polyline points={points} fill="none" stroke={CHART_COLORS[6]} strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function Change({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-white/55">new</span>;
  if (Math.abs(pct) < 0.05) return <span className="text-white/55">—</span>;
  return <span className={pct > 0 ? UP_TEXT : DOWN_TEXT}>{`${pct > 0 ? "▲" : "▼"} ${pctText(pct)}`}</span>;
}

function Holdings({ rows }: { rows: ReturnType<typeof holdingRows> }) {
  const TH = "px-2 py-1.5 font-medium";
  return (
    <section aria-label="Every holding" className={`${PANEL} flex flex-col gap-2`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold">Every holding</h2>
        <Link href="/money/savings/table" className="-my-3 inline-flex min-h-11 items-center text-sm text-gold">
          Month by month →
        </Link>
      </div>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Every holding, scrolls sideways">
        <table className="w-full min-w-[44rem] border-collapse text-[13px] tabular-nums">
          <thead>
            <tr className="text-right text-[11px] text-white/60">
              <th scope="col" className={`${TH} text-left`}>
                Holding
              </th>
              <th scope="col" className={`${TH} text-left`}>
                Bank
              </th>
              <th scope="col" className={TH}>
                Value
              </th>
              <th scope="col" className={TH}>
                Share
              </th>
              <th scope="col" className={TH}>
                1 month
              </th>
              <th scope="col" className={TH}>
                12 months
              </th>
              <th scope="col" className={TH}>
                After tax
              </th>
              <th scope="col" className={TH}>
                <span className="sr-only">Trend, last 12 months</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-row={r.id} className="border-t border-white/[.07] text-right">
                <th scope="row" className="px-2 py-2 text-left font-normal">
                  <Link href={`/money/savings/holding/${r.id}`} className="flex items-center gap-2 hover:text-gold">
                    <Swatch color={r.color} />
                    {r.name}
                  </Link>
                </th>
                <td className="px-2 py-2 text-left text-white/75">{r.bank}</td>
                <td className="px-2 py-2">{inr(r.value)}</td>
                <td className="px-2 py-2 text-white/75">{(r.share * 100).toFixed(1)}%</td>
                <td className="px-2 py-2">
                  <Change pct={r.month} />
                </td>
                <td className="px-2 py-2">
                  <Change pct={r.year} />
                </td>
                <td className="px-2 py-2 text-white/75">{r.rate === null ? "—" : `${r.rate.toFixed(1)}%`}</td>
                <td className="px-2 py-2">
                  <Spark values={r.spark} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Analytics({
  holdings,
  snapshots,
  categories,
  today,
  rateOfTax,
  inflation,
}: {
  holdings: Holding[];
  snapshots: Snapshot[];
  categories: SavingsCategory[];
  today: string;
  rateOfTax: number;
  inflation: number;
}) {
  const [range, setRange] = useState(12);
  const [by, setBy] = useState<GroupBy>("category");
  const full = useMemo(() => analyticsSeries(holdings, snapshots, categories, today, by), [holdings, snapshots, categories, today, by]);
  const banks = useMemo(() => bankBreakdown(holdings, snapshots, categories, today), [holdings, snapshots, categories, today]);
  const rows = useMemo(() => holdingRows(holdings, snapshots, categories, today, rateOfTax), [holdings, snapshots, categories, today, rateOfTax]);
  if (full.months.length === 0) return null;

  const series = lastMonths(full, range);
  const changes = monthlyChanges(series, full);
  const head = headline(series, full);
  const month = full.months.at(-1)!;
  const buckets = liquidity(holdings, snapshots, categories, month);
  const ladder = fdLadder(holdings, today.slice(0, 7), today);
  const blended = blendedReturn(holdings, snapshots, today, rateOfTax);
  const moved = movers(full);
  const totalChange = full.totals.length > 1 ? full.totals.at(-1)! - full.totals.at(-2)! : 0;
  const ranges = RANGES.filter((r) => r.months === Infinity || r.months < full.months.length).map((r) => ({ id: r.months, label: r.label }));
  const now = buckets[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Analysis</h2>
        <div className="flex flex-wrap gap-2">
          {ranges.length > 1 && <Seg label="Range" options={ranges} value={ranges.some((r) => r.id === range) ? range : Infinity} onChange={setRange} />}
          <Seg label="Group by" options={GROUPS} value={by} onChange={setBy} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          name={head.growth ? `Growth since ${monthLabel(head.growth.since, true)}` : "Growth"}
          testId="kpi-growth"
          value={head.growth ? signed(head.growth.amount) : "—"}
          note={head.growth?.pct != null ? <span className={head.growth.amount < 0 ? DOWN_TEXT : UP_TEXT}>{`${head.growth.amount < 0 ? "▼" : "▲"} ${pctText(head.growth.pct)}`}</span> : "Needs two months"}
        />
        <Tile
          name="Average month"
          testId="kpi-average"
          value={head.average === null ? "—" : signed(Math.round(head.average))}
          note={head.months ? `${head.fell} of ${head.months} months fell` : "Needs two months"}
        />
        <Tile
          name="Return after tax"
          testId="kpi-return"
          value={blended ? `${blended.after.toFixed(1)}%` : "—"}
          note={
            blended ? (
              <>
                <span className={blended.after < inflation ? DOWN_TEXT : UP_TEXT}>
                  {pctText(blended.after - inflation)} {blended.after < inflation ? "below" : "above"} {inflation}% inflation
                </span>{" "}
                · on {Math.round(blended.covered * 100)}% with a rate
              </>
            ) : (
              "Add a rate to a holding"
            )
          }
        />
        <Tile name="Available now" testId="kpi-now" value={inr(now.value)} note={`${Math.round(now.share * 100)}% of the total, in bank accounts`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <StackedTotal series={series} by={by} />
        <Banks rows={banks} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {changes.length > 0 && <MonthlyChange changes={changes} />}
        <Movers list={moved} by={by} month={month} total={totalChange} />
        <Liquidity buckets={buckets} ladder={ladder} />
      </div>

      <Holdings rows={rows} />
    </div>
  );
}
