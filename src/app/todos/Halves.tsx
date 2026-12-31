"use client";

import { useEffect, useRef } from "react";

// A laptop's Plans: rows to pick from on the left, everything about the picked one on the right. The right half stays
// in view while a long left half scrolls. `open` names what's shown there, so a new pick starts at its top.
export function Halves({ label, open, left, children }: { label: string; open?: string; left: React.ReactNode; children: React.ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [open]);
  return (
    <div className="grid grid-cols-2 items-start gap-[18px]">
      <div className="flex min-w-0 flex-col gap-2.5">{left}</div>
      <section ref={panel} aria-label={label} className="sticky top-[72px] max-h-[calc(100vh-88px)] min-h-[min(480px,calc(100vh-88px))] min-w-0 overflow-y-auto rounded-2xl bg-bf-s1 px-6 py-5">
        {children}
      </section>
    </div>
  );
}

export function HalfRow({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-current={on || undefined} className={`flex min-h-[52px] w-full items-center gap-4 rounded-xl bg-bf-s1 px-4 py-2 text-left ${on ? "ring-2 ring-bf-ink" : ""}`}>
      {children}
    </button>
  );
}
