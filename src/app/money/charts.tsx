"use client";

// Money's ring and its line over the months. Drawn as SVG, with the numbers in words for a screen reader.

import type { ReactNode } from "react";
import { rs } from "./format";

export type Slice = { label: string; value: number; ink: string }; // ink: a text colour, which the ring draws with

const R = 42;
const AROUND = 2 * Math.PI * R;
const GAP = 2.4; // between two slices, in the ring's own units

// Parts of a whole around a ring, from the top, clockwise. What is in the middle is `children`.
export function Ring({ label, slices, children }: { label: string; slices: Slice[]; children: ReactNode }) {
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((n, s) => n + s.value, 0);
  const gap = shown.length > 1 ? GAP : 0;
  let from = 0;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[252px]">
      <svg viewBox="0 0 100 100" role="img" aria-label={`${label}: ${shown.map((s) => `${s.label} ${rs(s.value)}`).join(", ") || "nothing yet"}`} className="h-full w-full -rotate-90">
        {!shown.length && <circle cx="50" cy="50" r={R} fill="none" strokeWidth="8" className="stroke-bf-s2" />}
        {shown.map((s) => {
          const long = (s.value / total) * AROUND;
          const at = from;
          from += long;
          return <circle key={s.label} cx="50" cy="50" r={R} fill="none" stroke="currentColor" strokeWidth="8" strokeDasharray={`${Math.max(0.6, long - gap)} ${AROUND}`} strokeDashoffset={-at} className={s.ink} />;
        })}
      </svg>
      <div className="absolute inset-[13%] flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

// A line through each month's total, its last point marked. It starts a little above the lowest, so a small rise still shows.
export function LineGraph({ values, label, className = "h-24" }: { values: number[]; label: string; className?: string }) {
  if (values.length < 2) return null;
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const y = (v: number) => (high === low ? 50 : 88 - ((v - low) / (high - low)) * 76);
  const line = values.map((v, i) => `${(i / (values.length - 1)) * 100},${y(v)}`).join(" ");
  return (
    <div role="img" aria-label={label} className={`relative mr-1.5 ${className}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="h-full w-full overflow-visible">
        <polygon points={`0,100 ${line} 100,100`} className="fill-mn-note" />
        <polyline points={line} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" className="stroke-gold" />
      </svg>
      <span aria-hidden className="absolute right-0 h-2.5 w-2.5 -translate-y-1/2 translate-x-1/2 rounded-full bg-gold" style={{ top: `${y(values.at(-1)!)}%` }} />
    </div>
  );
}
