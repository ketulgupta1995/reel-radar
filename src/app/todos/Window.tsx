"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// A window over the page: in the centre on a laptop (a task's details, a new task), a sheet from the bottom on a phone
// (a goal, a plan, a why). It takes the keyboard while it is open (so the page's own keys rest) and gives it back to
// where it was.
export function Window({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = panel.current!;
    if (!el.contains(before)) el.focus();
    return () => {
      if (before?.isConnected && !el.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  // Tab goes round inside the window.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const stops = [...panel.current!.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href]")].filter((x) => !(x as HTMLButtonElement).disabled && !x.classList.contains("hidden"));
    const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
    if (document.activeElement !== edge && !(e.shiftKey && document.activeElement === panel.current)) return;
    e.preventDefault();
    (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
  };
  // Drawn at the top of the planner, or the header would stand over it.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} onKeyDown={onKeyDown} className="fixed inset-0 z-50 grid place-items-center p-6 max-lg:items-end max-lg:p-0">
      <button type="button" tabIndex={-1} aria-label="Close details" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <div ref={panel} tabIndex={-1} className={`relative max-h-full w-full max-w-[880px] overflow-y-auto overscroll-contain rounded-[20px] bg-bf-s1 px-7 pb-5 pt-6 max-lg:max-h-[92dvh] max-lg:rounded-b-none max-lg:px-4 max-lg:pt-4 text-bf-ink shadow-2xl focus:outline-none ${PLAIN}`}>
        {children}
      </div>
    </div>,
    document.querySelector(".bf") ?? document.body
  );
}

// Sections without a phone sheet's dividing lines, and time boxes that show on a white ground.
export const PLAIN = "[&_[data-section]]:border-t-0 [&_[data-section]]:py-0 [&_[data-field]]:bg-bf-s2";
