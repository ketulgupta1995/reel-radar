"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { categoryMix, lakh, monthLabel, trendLabel, type GrowthCell, type GrowthTable, type RateBar, type SeriesPoint } from "@/lib/savingsMath";
import { inr } from "../shared";

// Small display pieces shared by the Savings overview and the growth table. Every number comes
// from lib/savingsMath; nothing is worked out here.

const fmtPct = (n: number) => `${Math.abs(n).toFixed(1)}%`;

/** ▲ / ▼ with a %, or "—" when there is nothing to compare with. The arrow carries the meaning, not just the colour. */
export function Pct({ change }: { change: GrowthCell["change"] }) {
  if (!change) return <span className="text-white/45">—</span>;
  if (change.pct === null) return change.amount > 0 ? <span className="text-emerald-300">▲ new</span> : <span className="text-white/45">—</span>;
  if (change.amount === 0) return <span className="text-white/55">0.0%</span>;
  return change.amount > 0 ? <span className="text-emerald-300">▲ {fmtPct(change.pct)}</span> : <span className="text-rose-300">▼ {fmtPct(change.pct)}</span>;
}

/** "▲ ₹47,660 (3.1%) vs Nov" */
export function ChangeLine({ change, prev }: { change: GrowthCell["change"]; prev: string }) {
  if (!change) return <span className="text-white/55">First month recorded</span>;
  const pct = change.pct === null ? "" : ` (${fmtPct(change.pct)})`;
  const vs = ` vs ${monthLabel(prev)}`;
  if (change.amount === 0) return <span className="text-white/55">No change{vs}</span>;
  return change.amount > 0 ? (
    <span className="text-emerald-300">
      ▲ {inr(change.amount)}
      {pct}
      {vs}
    </span>
  ) : (
    <span className="text-rose-300">
      ▼ {inr(-change.amount)}
      {pct}
      {vs}
    </span>
  );
}

/** The dark gradient behind a hero card (the overview total, an FD's value). */
export const HERO_BG = "bg-gradient-to-br from-[#1e1e2d] to-[#0d0d16]";

export const SLOT = "flex min-w-0 flex-col gap-3 rounded-3xl border border-white/10 bg-white/[.04] p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5";

export function Label({ children }: { children: ReactNode }) {
  return <p className="text-[11px] uppercase tracking-[.12em] text-white/55">{children}</p>;
}

// ---------------- Line chart ----------------

const W = 560;
const H = 220;
const PAD = { left: 46, right: 24, top: 30, bottom: 28 };

/** Total by month as a hand-drawn SVG line. A month that fell gets a rose point; tap or hover reads a month's total. */
export function TotalChart({ series }: { series: SeriesPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (series.length === 0) return null;
  const values = series.map((p) => p.total);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(1, max * 0.1);
  const lo = min - span * 0.12;
  const hi = max + span * 0.12;
  const x = (i: number) => (series.length === 1 ? (PAD.left + W - PAD.right) / 2 : PAD.left + (i * (W - PAD.left - PAD.right)) / (series.length - 1));
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const base = H - PAD.bottom;
  const line = series.map((p, i) => `${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join(" ");
  // Enough decimals that neighbouring tick labels differ on a narrow range.
  const decimals = Math.min(3, Math.max(1, Math.ceil(-Math.log10(Math.max(1e-9, (hi - lo) / 100000 / 4)))));
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const step = series.length === 1 ? W : (W - PAD.left - PAD.right) / (series.length - 1);
  const shown = series[hover ?? series.length - 1];
  const last = series.length - 1;
  // A long range labels about eight months, with the year, and draws smaller points.
  const long = series.length > 12;
  const every = long ? Math.ceil(series.length / 8) : 1;
  const tick = (i: number) => !long || (last - i) % every === 0;
  const tickLabel = (month: string) => (long ? `${monthLabel(month)} '${month.slice(2, 4)}` : monthLabel(month));
  const r = series.length > 24 ? 2.5 : 4;

  return (
    <figure className="min-w-0">
      <figcaption aria-live="polite" className="mb-1 text-right text-xs tabular-nums text-white/70" data-testid="month-tip">
        {monthLabel(shown.month, true)} · {inr(shown.total)}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={trendLabel(series)} className="overflow-visible" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t} aria-hidden>
            <line x1={PAD.left - 6} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.08)" />
            <text x={0} y={y(t) + 4} fill="rgba(255,255,255,.5)" fontSize="12">
              {Number((t / 100000).toFixed(decimals))} L
            </text>
          </g>
        ))}
        {series.length > 1 && <polygon aria-hidden points={`${x(0)},${base} ${line} ${x(last)},${base}`} fill="rgba(246,196,83,.12)" />}
        {series.length > 1 && <polyline aria-hidden points={line} fill="none" stroke="#f6c453" strokeWidth="2.5" strokeLinejoin="round" />}
        {series.map((p, i) => (
          <g key={p.month} aria-hidden>
            <circle cx={x(i)} cy={y(p.total)} r={i === last ? r + 1 : r} fill={p.down ? "#fda4af" : "#f6c453"} data-down={p.down ? "true" : undefined} stroke={i === (hover ?? last) ? "#fff" : "none"} strokeWidth="1.5" />
            {tick(i) && (
              <text x={x(i)} y={H - 6} fill="rgba(255,255,255,.6)" fontSize="12" textAnchor="middle">
                {tickLabel(p.month)}
              </text>
            )}
            <rect x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
          </g>
        ))}
        <text aria-hidden x={Math.min(x(last), W - 4)} y={y(series[last].total) - 12} fill="#fff" fontSize="13" textAnchor="end">
          {lakh(series[last].total)}
        </text>
      </svg>
      <ul className="sr-only">
        {series.map((p) => (
          <li key={p.month}>
            {monthLabel(p.month, true)}: {inr(p.total)}
            {p.down ? ", down on the month before" : ""}
          </li>
        ))}
      </ul>
    </figure>
  );
}

// ---------------- Category mix ----------------

/** The mix of the last few months as stacked bars (phone). */
export function MixBars({ table, count = 4 }: { table: GrowthTable; count?: number }) {
  const from = Math.max(0, table.months.length - count);
  const idx = table.months.map((_, i) => i).slice(from);
  const max = Math.max(1, ...idx.map((i) => table.total.cells[i].value));
  return (
    <figure aria-label={`Category mix, ${monthLabel(table.months[from])} to ${monthLabel(table.months.at(-1)!)}`}>
      <div className="grid h-[150px] items-end gap-3.5 px-2" style={{ gridTemplateColumns: `repeat(${idx.length}, minmax(0, 1fr))` }}>
        {idx.map((i) => {
          const mix = categoryMix(table, i);
          return (
            <div
              key={i}
              role="img"
              aria-label={`${monthLabel(table.months[i])}: ${mix.map((s) => `${s.name} ${Math.round(s.pct)}%`).join(", ")}`}
              className="flex flex-col-reverse overflow-hidden rounded-md"
              style={{ height: `${(Math.max(0, table.total.cells[i].value) / max) * 125}px` }}
            >
              {mix.map((s) => (
                <div key={s.id} style={{ flexGrow: s.value, flexBasis: 0, background: s.color }} />
              ))}
            </div>
          );
        })}
      </div>
      <div aria-hidden className="grid gap-3.5 px-2 pt-1.5 text-center text-[11px] text-white/60" style={{ gridTemplateColumns: `repeat(${idx.length}, minmax(0, 1fr))` }}>
        {idx.map((i) => (
          <span key={i}>{monthLabel(table.months[i])}</span>
        ))}
      </div>
    </figure>
  );
}

/** One bar of the latest month's mix, with each category's share (laptop). */
export function MixBar({ table }: { table: GrowthTable }) {
  const last = table.months.length - 1;
  const mix = categoryMix(table, last);
  return (
    <figure aria-label={`Category mix, ${monthLabel(table.months[last])}`}>
      <div className="flex h-3.5 overflow-hidden rounded-[7px]">
        {mix.map((s) => (
          <div key={s.id} style={{ flexGrow: s.value, flexBasis: 0, background: s.color }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/60">
        {mix.map((s) => (
          <li key={s.id}>
            <span aria-hidden style={{ color: s.color }}>
              ■
            </span>{" "}
            {s.name} {Math.round(s.pct)}%
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** "14 Dec 2026" from YYYY-MM-DD. */
export const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// ---------------- After-tax rates vs inflation (spec §7.3) ----------------

/** A bar for every holding's after-tax rate, each with a dashed line at inflation; the one in `highlight` is outlined. */
export function RatesCard({ bars, inflation, slab, highlight, className = "" }: { bars: RateBar[]; inflation: number; slab: number; highlight?: string; className?: string }) {
  const scale = Math.max(inflation, ...bars.map((b) => b.after), 1) * 1.15;
  return (
    <section aria-label="After-tax rate vs inflation" className={`${SLOT} ${className}`}>
      <Label>After-tax rate vs inflation</Label>
      {bars.length === 0 ? (
        <p className="text-sm text-white/60">Add a rate to a holding to compare it with inflation.</p>
      ) : (
        <ul className="space-y-3.5 text-[13px]">
          {bars.map((b) => (
            <li key={b.id} className={b.id === highlight ? "font-semibold" : ""}>
              <div className="mb-1 flex justify-between gap-2 tabular-nums">
                <Link href={`/money/savings/holding/${b.id}`} className="min-w-0 truncate hover:text-gold">
                  {b.name}
                </Link>
                <span>
                  {b.after.toFixed(2)}% {b.taxFree && <span className="font-normal text-white/60">tax-free</span>}
                </span>
              </div>
              <div className="relative h-2.5 rounded-full bg-white/[.06]">
                <div
                  aria-hidden
                  className={`h-full rounded-full ${b.taxFree ? "bg-emerald-400" : "bg-gold"} ${b.id === highlight ? "outline outline-2 outline-offset-2 outline-gold/40" : ""}`}
                  style={{ width: `${(b.after / scale) * 100}%` }}
                />
                <div aria-hidden className="absolute -bottom-1 -top-1 border-l-[1.5px] border-dashed border-rose-300" style={{ left: `${(inflation / scale) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-white/60">
        <span aria-hidden className="text-rose-300">┆</span> Inflation {inflation}% · {slab}% slab + 4% cess. Change both in{" "}
        <Link href="/money/settings" className="text-gold">
          Money settings
        </Link>
        .
      </p>
    </section>
  );
}
