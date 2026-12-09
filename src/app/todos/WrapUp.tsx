"use client";

import { forwardRef, useLayoutEffect, useRef } from "react";
import { updateDayLog, type DayLog } from "@/lib/todos";

const FIELD = "block w-full resize-none overflow-hidden rounded-lg bg-bf-s1 px-2.5 py-1.5 text-sm lg:min-h-[3.6rem] text-bf-ink placeholder-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";

// A one-line box (two lines on a laptop) that grows with what's typed in it.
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

// The wrap-up: what went well, what went badly, what to improve. Always on Today, three one-line fields.
export const WrapUp = forwardRef<HTMLElement, { date: string; log: DayLog; onChange: (log: DayLog) => void }>(function WrapUp({ date, log, onChange }, ref) {
  const note = (field: "well" | "bad" | "improve", label: string, hint: string) => <Note value={log[field] ?? ""} label={label} hint={hint} onChange={(v) => onChange(updateDayLog(date, { [field]: v }))} />;
  return (
    <section aria-label="Wrap-up" ref={ref} className="flex flex-col gap-1.5">
      <h3 className="px-0.5 font-bfm text-[11px] uppercase tracking-[.08em] text-bf-muted">Wrap-up</h3>
      {note("well", "What went well", "What went well")}
      {note("bad", "What went badly", "What went badly")}
      {note("improve", "What to improve", "What to improve")}
    </section>
  );
});
