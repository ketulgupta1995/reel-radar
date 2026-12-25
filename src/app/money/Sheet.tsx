"use client";

import { useEffect, type ReactNode } from "react";
import { MoneyIcon } from "./MoneyIcon";

// A panel that slides up from the bottom on phones and sits centered on wider screens. `footer` stays in view under
// what scrolls, so the button that finishes the job is never below the screen.
export function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div role="dialog" aria-label={title} aria-modal="true" className="relative flex max-h-[96dvh] w-full flex-col rounded-t-3xl border border-bf-line/60 bg-bf-s1 shadow-2xl sm:max-w-[440px] sm:rounded-2xl">
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h2 className="text-xl font-black tracking-tight [font-stretch:112%]">{title}</h2>
          <button onClick={onClose} aria-label={`Close ${title}`} className="flex h-11 w-11 items-center justify-center rounded-xl bg-bf-s2 text-bf-ink hover:text-gold">
            <MoneyIcon name="close" size={18} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 pb-4">{children}</div>
        {footer && <div className="border-t border-bf-line/60 p-3 px-4">{footer}</div>}
      </div>
    </div>
  );
}
