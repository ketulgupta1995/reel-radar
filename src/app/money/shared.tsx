"use client";

// Pieces shared by the Money app's pages.

import { useEffect, type ReactNode } from "react";
import { AppFrame, BackLink, FrameTab } from "@/components/AppFrame";
import { MoneyIcon } from "./MoneyIcon";

export const FIELD =
  "rounded-xl border border-bf-line/60 bg-bf-ink/[.06] px-3 py-2 text-sm text-bf-ink outline-none transition placeholder:text-bf-ink/35 focus:border-gold/50 focus:bg-bf-ink/[.09]";
export const CARD = "rounded-2xl bg-bf-s1 p-4 sm:p-5";

const TABS = [
  { id: "now", label: "Now", href: "/money", icon: "clock" },
  { id: "month", label: "Month", href: "/money/month", icon: "calendar" },
  { id: "future", label: "Future", href: "/money/savings", icon: "savings" },
] as const;
const MORE = [
  { id: "payments", label: "Payments", href: "/money/payments", icon: "file" },
  { id: "accounts", label: "Accounts", href: "/money/accounts", icon: "wallet" },
  { id: "settings", label: "Settings", href: "/money/settings", icon: "settings" },
] as const;
export type Section = (typeof TABS)[number]["id"] | (typeof MORE)[number]["id"];

// The page frame: the shared rail (laptop) or bottom tab bar (phone), with the page's title row and column. Pages that
// are only in the rail count as part of Now on a phone. `back`: the page this one hangs under.
export function MoneyShell({ active, title, kicker, back, right, children, wide = true }: { active: Section; title?: ReactNode; kicker?: string; back?: { href: string; label: string }; right?: ReactNode; children?: ReactNode; wide?: boolean }) {
  const inBar = TABS.some((t) => t.id === active) ? active : "now";
  const tab = (t: (typeof TABS)[number] | (typeof MORE)[number], on: string): FrameTab => ({ href: t.href, label: t.label, icon: t.icon, match: () => t.id === on });
  return (
    <AppFrame app="money" label="Money" tabs={TABS.map((t) => tab(t, inBar))} more={MORE.map((t) => tab(t, active))}>
      <main className={`mx-auto ${wide ? "max-w-[1240px]" : "max-w-3xl"} space-y-4 px-4 pb-24 pt-3 lg:space-y-5 lg:px-8 lg:pb-10 lg:pt-7`}>
        {title && (
          <header className="space-y-2">
            {back && <BackLink href={back.href}>{back.label}</BackLink>}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                {kicker && <p className="mb-1.5 font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-muted">{kicker}</p>}
                <h1 className="break-words text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">{title}</h1>
              </div>
              {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
            </div>
          </header>
        )}
        {children}
      </main>
    </AppFrame>
  );
}

// A progress bar; amber near `limit`, red past it.
export function Meter({ value, limit, label, thick = false, warnOver = true }: { value: number; limit: number; label: string; thick?: boolean; warnOver?: boolean }) {
  const pct = limit > 0 ? Math.min(100, Math.max(0, (value / limit) * 100)) : 0;
  const over = warnOver && value > limit;
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={Math.round(limit)}
      className={`${thick ? "h-2.5" : "h-1.5"} overflow-hidden rounded-full bg-bf-ink/10`}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-500 ${over ? "bg-red-500" : warnOver && pct > 85 ? "bg-amber-400" : "bg-gradient-to-r from-gold/70 to-gold"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// A panel that slides up from the bottom on phones and sits centered on wider screens.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60" />
      <div role="dialog" aria-label={title} aria-modal="true" className="relative max-h-[94dvh] w-full overflow-y-auto rounded-t-3xl border border-bf-line/60 bg-bf-s1 p-5 shadow-2xl sm:max-w-[440px] sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-black tracking-tight [font-stretch:112%]">{title}</h2>
          <button onClick={onClose} aria-label={`Close ${title}`} className="flex h-11 w-11 items-center justify-center rounded-xl bg-bf-s2 text-bf-ink hover:text-gold">
            <MoneyIcon name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
