"use client";

// The rows of Record and Past months: a name with a box to type in, one that needs no typing, and the total.

import { rs } from "../format";
import { plus } from "./parts";

export const BOX = "h-[46px] w-full rounded-xl border bg-bf-s2 px-3 text-right text-base font-bold tabular-nums text-bf-ink outline-none placeholder:text-bf-muted focus:border-gold";
export function Amount({ name, sub, value, placeholder, changed, bad, onChange }: { name: string; sub: string; value: string; placeholder?: string; changed: boolean; bad: boolean; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-3">
      <span className="min-w-0 flex-1 text-[15px]"><b className="break-words">{name}</b><span className="block text-[13px] text-bf-muted">{sub}</span></span>
      <input aria-label={name} aria-invalid={bad} inputMode="decimal" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${BOX} !w-[136px] shrink-0 ${bad ? "border-bf-late" : changed ? "border-gold" : value ? "border-bf-line/60" : "border-dashed border-bf-muted"}`} />
    </label>
  );
}
export const Fixed = ({ name, sub, value }: { name: string; sub: string; value: string }) => (
  <div className="flex items-center justify-between gap-3">
    <div className="min-w-0 text-[15px]"><b className="break-words">{name}</b><div className="text-[13px] text-bf-muted">{sub}</div></div>
    <b className="pr-3 tabular-nums text-bf-muted">{value}</b>
  </div>
);
export const Total = ({ value, change, on }: { value: number; change: number; on: string }) => (
  <div className="flex items-center justify-between gap-3 border-t border-bf-line/60 pt-3.5">
    <b>Total</b>
    <div className="text-right"><div className="text-2xl font-black tracking-tight tabular-nums [font-stretch:112%]">{rs(value)}</div><div className={`text-[13px] ${change < 0 ? "text-bf-late" : "text-emerald-300"}`}>{plus(change)} on {on}</div></div>
  </div>
);
