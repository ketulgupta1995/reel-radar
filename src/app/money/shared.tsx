"use client";

// Pieces shared by the Money app's pages.

import type { ReactNode } from "react";
import Link from "next/link";
import { AppFrame, type FrameTab } from "@/components/AppFrame";
import { AddButton } from "./AddPayment";
import { MoneyIcon } from "./MoneyIcon";

export { Sheet } from "./Sheet";

const TABS = [
  { id: "now", label: "Now", href: "/money", icon: "home" },
  { id: "month", label: "Spending", href: "/money/month", icon: "calendar" },
  { id: "future", label: "Money", href: "/money/savings", icon: "wallet" },
  { id: "more", label: "More", href: "/money/more", icon: "more", phone: true },
] as const;
const MORE = [
  { id: "update", label: "Update", href: "/money/update", icon: "import" },
  { id: "plan", label: "Your plan", href: "/money/plan", icon: "target" },
  { id: "payments", label: "Payments", href: "/money/payments", icon: "file" },
  { id: "bills", label: "Bills", href: "/money/bills", icon: "bills" },
  { id: "accounts", label: "Accounts", href: "/money/accounts", icon: "savings" },
  { id: "family", label: "Family", href: "/money/family", icon: "people" },
  { id: "suggestions", label: "Suggestions", href: "/money/suggestions", icon: "shield" },
  { id: "settings", label: "Settings", href: "/money/settings", icon: "settings" },
] as const;
export type Section = (typeof TABS)[number]["id"] | (typeof MORE)[number]["id"];
type Back = { href: string; label: string; phone?: boolean };
// The way back from a page of its own in the laptop's rail; on a phone it hangs under More.
export const TO_MORE: Back = { href: "/money/more", label: "More", phone: true };

// The page frame: the shared rail (laptop) or bottom tab bar (phone), with the page's title row and column, and
// on a phone the + that adds a payment. Pages in the rail are under More on a phone. `back`: the page this one hangs under.
// `head` takes the title row's place.
export function MoneyShell({ active, title, kicker, back, right, head, children, wide = true }: { active: Section; title?: ReactNode; kicker?: ReactNode; back?: Back; right?: ReactNode; head?: ReactNode; children?: ReactNode; wide?: boolean }) {
  const inBar = TABS.some((t) => t.id === active) ? active : "more";
  const tab = (t: (typeof TABS)[number] | (typeof MORE)[number], on: string): FrameTab => ({ href: t.href, label: t.label, icon: t.icon, match: () => t.id === on, ...("phone" in t && { phone: true }) });
  return (
    <AppFrame app="money" label="Money" solid tabs={TABS.map((t) => tab(t, inBar))} more={MORE.map((t) => tab(t, active))} action={<AddButton bar />}>
      <main className={`mx-auto ${wide ? "max-w-[1240px]" : "max-w-3xl"} space-y-3.5 px-4 pb-6 pt-3 lg:space-y-5 lg:px-8 lg:pb-10 lg:pt-8`}>
        {head ?? (title && (
          <header className="flex flex-wrap items-center gap-3 lg:pb-1">
            {back && <Link href={back.href} aria-label={`Back to ${back.label}`} className={`${ROUND} ${back.phone ? "lg:hidden" : ""}`}><MoneyIcon name="back" size={18} /></Link>}
            <div className="min-w-0 flex-1">
              <h1 className={TITLE}>{title}</h1>
              {kicker && <p className="text-sm text-bf-muted">{kicker}</p>}
            </div>
            {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
          </header>
        ))}
        {children}
      </main>
    </AppFrame>
  );
}
export const TITLE = "break-words text-[22px] font-extrabold leading-tight tracking-tight lg:text-[34px]";
export const ROUND = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-bf-s2 text-bf-ink hover:text-gold disabled:opacity-30";
