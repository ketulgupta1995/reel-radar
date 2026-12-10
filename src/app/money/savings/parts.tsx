"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { monthLabel, type GrowthCell, type RateBar } from "@/lib/savingsMath";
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
