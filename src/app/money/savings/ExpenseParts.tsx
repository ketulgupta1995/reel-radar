"use client";

import Link from "next/link";
import { monthLabel, type ExpenseRow, type FdEvent } from "@/lib/savingsMath";
import { inr } from "../shared";
import { Label, SLOT, longDate } from "./parts";

// Pieces of the big-expenses list shared by /money/savings/expenses and the overview card.

/** "Mar 2027 · 3 months · ₹6,167/mo", "Mar 2027 · due this month", "Feb 2028 · beyond 12 months". */
export function expenseMeta(e: ExpenseRow): string {
  const due = monthLabel(e.due, true);
  if (e.monthsLeft < 0) return `${due} · overdue`;
  if (e.monthsLeft === 0) return `${due} · due this month · ${inr(Math.round(e.perMonth))}`;
  const left = `${e.monthsLeft} month${e.monthsLeft === 1 ? "" : "s"}`;
  return `${due} · ${left} · ${inr(Math.round(e.perMonth))}/mo${e.beyond ? " · beyond 12 months" : ""}`;
}

export const YearlyTag = () => <span className="rounded-md border border-white/25 px-1.5 py-px text-[10px] text-white/70">yearly</span>;

/** An FD maturity (green, incoming money) or renewal (grey) row. */
export function FdEventRow({ event }: { event: FdEvent }) {
  if (event.kind === "matures")
    return (
      <li className="flex items-center gap-2.5 py-3 text-sm" data-testid="fd-event">
        <div className="min-w-0 flex-1">
          <p className="text-emerald-300">{event.name} matures</p>
          <p className="mt-0.5 text-xs tabular-nums text-white/60">{longDate(event.date)} · auto-renew off · incoming</p>
        </div>
        <span className="tabular-nums text-emerald-300">+{inr(Math.round(event.amount))}</span>
      </li>
    );
  return (
    <li className="flex items-center gap-2.5 py-3 text-[13px] text-white/60" data-testid="fd-event">
      <span className="flex-1">{event.name} renews</span>
      <span className="tabular-nums">{longDate(event.date)}</span>
    </li>
  );
}

/** The overview's Big expenses card: phone list (next three) and laptop tiles, plus the FD lines. */
export function BigExpensesCard({ rows, events, saveEach, className = "" }: { rows: ExpenseRow[]; events: FdEvent[]; saveEach: number; className?: string }) {
  const next = rows.slice(0, 3);
  const empty = next.length === 0 && events.length === 0;
  return (
    <section aria-label="Big expenses" data-testid="big-expenses" className={`${SLOT} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Big expenses</Label>
        {rows.length > 0 && <span className="text-xs tabular-nums text-white/60">Save {inr(Math.round(saveEach))} each month</span>}
      </div>
      {empty ? (
        <p className="text-sm text-white/60">Nothing big coming up. Add an insurance, a trip or a laptop to see what to set aside each month.</p>
      ) : (
        <>
          <ul className="divide-y divide-white/[.07] min-[900px]:hidden" data-testid="big-expense-list">
            {next.map((e) => (
              <li key={e.id} className="flex items-center gap-2.5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p>
                    {e.name} {e.yearly && <YearlyTag />}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-white/60">{expenseMeta(e)}</p>
                </div>
                <span className="tabular-nums">{inr(e.amount)}</span>
              </li>
            ))}
            {events.map((ev) => (
              <FdEventRow key={`${ev.kind}:${ev.holdingId}:${ev.date}`} event={ev} />
            ))}
          </ul>
          <div className="hidden min-[900px]:block">
            {next.length > 0 && (
              <div className="grid grid-cols-3 gap-3" data-testid="big-expense-tiles">
                {next.map((e) => (
                  <div key={e.id} className="min-w-0 rounded-2xl border border-white/10 bg-black/25 p-3">
                    <p className="truncate text-sm">
                      {e.name} {e.yearly && <YearlyTag />}
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">{inr(e.amount)}</p>
                    <p className="text-xs tabular-nums text-white/60">{expenseMeta(e)}</p>
                  </div>
                ))}
              </div>
            )}
            {events.length > 0 && (
              <ul className="mt-2 divide-y divide-white/[.07]">
                {events.map((ev) => (
                  <FdEventRow key={`${ev.kind}:${ev.holdingId}:${ev.date}`} event={ev} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      <Link href="/money/savings/expenses" className="mt-auto inline-flex min-h-11 items-center text-sm text-gold">
        All expenses →
      </Link>
    </section>
  );
}
