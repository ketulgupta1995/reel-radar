"use client";

import { forwardRef, useLayoutEffect, useRef } from "react";
import { updateDayLog, type DayLog } from "@/lib/todos/todos";

const FIELD = "block min-h-12 w-full resize-none overflow-hidden border-t border-bf-s2 bg-transparent py-3 text-[15px] leading-6 text-bf-ink placeholder-bf-muted focus:border-bf-ink focus:outline-none";

// A one-line box that grows with what's typed in it.
function Note({ value, label, hint, onChange }: { value: string; label: string; hint: string; onChange: (value: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return <textarea ref={ref} aria-label={label} rows={1} placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD} />;
}

// The wrap-up, the last thing on the day's timeline: what went well, what went badly, what to improve. Once the last block
// is over it says how many tasks are still open.
export const WrapUp = forwardRef<HTMLElement, { date: string; log: DayLog; open?: number; onChange: (log: DayLog) => void }>(function WrapUp({ date, log, open, onChange }, ref) {
  const note = (field: "well" | "bad" | "improve", label: string, hint: string) => <Note value={log[field] ?? ""} label={label} hint={hint} onChange={(v) => onChange(updateDayLog(date, { [field]: v }))} />;
  return (
    <section aria-label="Wrap-up" ref={ref} className="rounded-[14px] border-2 border-dashed border-bf-line px-3.5 pb-1 pt-0.5">
      <h3 className="flex items-baseline gap-2 py-2.5 text-[15px] font-extrabold">
        Wrap-up
        {open ? <span className="font-bfm text-[11px] font-medium text-bf-muted">{open} still open</span> : null}
      </h3>
      <div className="lg:grid lg:grid-cols-3 lg:gap-4">
      {note("well", "What went well", "What went well")}
      {note("bad", "What went badly", "What went badly")}
      {note("improve", "What to improve", "What to improve")}
      </div>
    </section>
  );
});
