"use client";

// Pieces shared by the Money app's pages.

import type { ReactNode } from "react";
import { AppFrame, BackLink, FrameTab } from "@/components/AppFrame";
import { AddButton } from "./AddPayment";

export { Sheet } from "./Sheet";

export const FIELD =
  "rounded-xl border border-bf-line/60 bg-bf-ink/[.06] px-3 py-2 text-sm text-bf-ink outline-none transition placeholder:text-bf-ink/35 focus:border-gold/50 focus:bg-bf-ink/[.09]";
export const CARD = "rounded-2xl bg-bf-s1 p-4 sm:p-5";

const TABS = [
  { id: "now", label: "Now", href: "/money", icon: "clock" },
  { id: "month", label: "Spending", href: "/money/month", icon: "calendar" },
  { id: "future", label: "Money", href: "/money/savings", icon: "wallet" },
  { id: "more", label: "More", href: "/money/more", icon: "more", phone: true },
] as const;
const MORE = [
  { id: "suggestions", label: "Suggestions", href: "/money/suggestions", icon: "target" },
  { id: "import", label: "Import", href: "/money/import", icon: "import" },
  { id: "payments", label: "Payments", href: "/money/payments", icon: "file" },
  { id: "bills", label: "Bills", href: "/money/bills", icon: "bills" },
  { id: "accounts", label: "Accounts", href: "/money/accounts", icon: "savings" },
  { id: "settings", label: "Settings", href: "/money/settings", icon: "settings" },
] as const;
export type Section = (typeof TABS)[number]["id"] | (typeof MORE)[number]["id"];
// The way back from a page of its own in the laptop's rail; on a phone it hangs under More.
export const TO_MORE = { href: "/money/more", label: "More", phone: true };

// The page frame: the shared rail (laptop) or bottom tab bar (phone), with the page's title row and column, and
// on a phone the + that adds a payment. Pages in the rail are under More on a phone. `back`: the page this one hangs under.
export function MoneyShell({ active, title, kicker, back, right, children, wide = true }: { active: Section; title?: ReactNode; kicker?: string; back?: { href: string; label: string; phone?: boolean }; right?: ReactNode; children?: ReactNode; wide?: boolean }) {
  const inBar = TABS.some((t) => t.id === active) ? active : "more";
  const tab = (t: (typeof TABS)[number] | (typeof MORE)[number], on: string): FrameTab => ({ href: t.href, label: t.label, icon: t.icon, match: () => t.id === on, ...("phone" in t && { phone: true }) });
  return (
    <AppFrame app="money" label="Money" tabs={TABS.map((t) => tab(t, inBar))} more={MORE.map((t) => tab(t, active))} action={<AddButton bar />}>
      <main className={`mx-auto ${wide ? "max-w-[1240px]" : "max-w-3xl"} space-y-4 px-4 pb-6 pt-3 lg:space-y-5 lg:px-8 lg:pb-10 lg:pt-7`}>
        {title && (
          <header className="space-y-2">
            {back && <div className={back.phone ? "lg:hidden" : ""}><BackLink href={back.href}>{back.label}</BackLink></div>}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                {kicker && <p className="mb-1 text-[13px] text-bf-muted lg:text-base">{kicker}</p>}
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
