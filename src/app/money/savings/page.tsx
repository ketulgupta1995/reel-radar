"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { loadMonth, loadSettings, monthKey, monthOf, summarize, valueOf, type MoneySettings, type Txn } from "@/lib/money";
import { inflation, loadSavings, setTaxSlab, syncSavings, taxSlab, taxSlabSet, useSavingsSync, type SavingsDoc } from "@/lib/savings";
import { change, chartMonths, fdEvents, growthTable, latestChange, monthLabel, monthTotals, overviewTiles, rateBars, renewalPrompts, monthlyPlan, saveEachMonthTotal, shiftMonth, taxRate, totalSeries, upcomingExpenses } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";
import { CARD, MoneyShell, formatMonth, inr } from "../shared";
import { BigExpensesCard } from "./ExpenseParts";
import { GrowthTable } from "./GrowthTable";
import { HoldingSheet } from "./HoldingSheet";
import { RenewalCheck } from "./RenewalCheck";
import { EveryMonthCard, PlanCard } from "./Recurring";
import { ChangeLine, HERO_BG, Label, MixBar, MixBars, Pct, RatesCard, SLOT, TotalChart } from "./parts";

const DASH = <span className="text-white/45">—</span>;

export default function SavingsPage() {
  const [doc, setDoc] = useState<SavingsDoc | null>(null);
  const [today, setToday] = useState("");
  const [settings, setSettings] = useState<MoneySettings | null>(null);
  const [txns, setTxns] = useState<Txn[]>([]);
  const [adding, setAdding] = useState(false);
  const [allMonths, setAllMonths] = useState(false); // the total chart shows every month, not only the recent ones
  const [pulled, setPulled] = useState(false); // the settings pull has finished (or failed), so the slab is trustworthy
  const todayRef = useRef(""); // the day the page opened on: the label and the transactions read use the same one
  const reload = useCallback(() => {
    setDoc(loadSavings());
    setSettings(loadSettings());
    setTxns(loadMonth(monthOf(todayRef.current)));
  }, []);

  useEffect(() => {
    todayRef.current = getTodayDate();
    setToday(todayRef.current);
    reload();
    // One request: the savings doc, money-settings (income) and this month's transactions doc (the checklist's matches).
    syncSavings(false, monthOf(todayRef.current)).then((changed) => {
      if (changed !== null) setPulled(true); // offline: leave the question for later
      if (changed) reload();
    });
  }, [reload]);
  useSavingsSync(reload, today ? [monthKey(monthOf(today))] : []);

  const totals = useMemo(() => (doc && today ? monthTotals(doc.holdings, doc.snapshots, today) : []), [doc, today]);
  const table = useMemo(() => (doc && today ? growthTable(doc.holdings, doc.snapshots, doc.categories, today, 6) : null), [doc, today]);

  if (!doc || !today || !table || !settings) return <MoneyShell active="savings" />;
  const month = monthOf(today);
  const income = valueOf(settings, "income");
  const count = doc.holdings.filter((h) => !h.archivedMonth).length;
  const sheet = adding && <HoldingSheet categories={doc.categories} today={today} onClose={() => setAdding(false)} onChanged={reload} />;

  // Nothing tracked, or holdings but no month recorded yet.
  if (totals.length === 0) {
    return (
      <MoneyShell active="savings" wide={false}>
        <h1 className="text-2xl font-bold sm:text-3xl">Savings</h1>
        {count === 0 ? (
          <section className={`${CARD} text-center`}>
            <h2 className="font-semibold">Nothing tracked yet</h2>
            <p className="mx-auto mb-4 mt-1 max-w-sm text-sm text-white/60">
              Add the places your money sits (an FD, a bank account, shares), then record what each is worth every month.
            </p>
            <button onClick={() => setAdding(true)} className="min-h-11 rounded-xl bg-gold px-5 py-2 text-sm font-semibold text-ink">
              Add your first holding
            </button>
          </section>
        ) : (
          <section className={CARD}>
            <h2 className="font-semibold">
              {count} holding{count === 1 ? "" : "s"}
            </h2>
            <p className="mb-4 mt-1 text-sm text-white/60">Record what each one is worth to see how your savings grow.</p>
            <Actions month={month} onAdd={() => setAdding(true)} />
          </section>
        )}
        {sheet}
      </MoneyShell>
    );
  }

  const latest = totals.at(-1)!;
  const diff = latestChange(totals);
  const recent = chartMonths(totals.length);
  const series = totalSeries(totals, allMonths ? Infinity : recent);
  const tiles = overviewTiles({
    holdings: doc.holdings,
    snapshots: doc.snapshots,
    expenses: doc.expenses,
    recurring: doc.recurring,
    today,
    total: latest.total,
    slab: taxSlab(),
    slabSet: taxSlabSet(),
    inflation: inflation(),
    income,
  });
  const plan = monthlyPlan({ income, recurring: doc.recurring, expenses: doc.expenses, month });
  const prev = shiftMonth(latest.month, -1);
  const fdTile = tiles.fd && (
    <>
      {tiles.fd.before.toFixed(1)}% <span className="text-white/60">→</span> <span className="text-gold">{tiles.fd.after.toFixed(1)}%</span>
    </>
  );
  const fdNote = tiles.fd && (
    <span className={tiles.fd.gap < 0 ? "text-rose-300" : "text-emerald-300"}>
      {Math.abs(tiles.fd.gap).toFixed(1)}% {tiles.fd.gap < 0 ? "below" : "above"} inflation ({inflation()}%)
    </span>
  );
  const firstSeries = series[0];
  const since = series.length > 1 ? change(firstSeries.total, latest.total) : null;
  const lastGrowth = table.groups;

  return (
    <MoneyShell active="savings">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold sm:text-3xl">Savings</h1>
        <Actions month={month} onAdd={() => setAdding(true)} />
      </div>

      {pulled && !taxSlabSet() && (
        <div role="group" aria-label="Tax slab" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-gold/30 bg-gold/[.08] px-4 py-3 text-sm">
          <span className="min-w-0 flex-1 basis-60">After-tax numbers use a 30% slab (+4% cess) until you confirm yours.</span>
          <button
            onClick={() => {
              setTaxSlab(30);
              reload();
            }}
            className="min-h-11 rounded-xl bg-gold px-4 font-semibold text-ink"
          >
            Yes, 30%
          </button>
          <Link href="/money/settings" className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-4">
            Pick another
          </Link>
        </div>
      )}
      {renewalPrompts(doc.holdings, month).map((p) => (
        <RenewalCheck key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />
      ))}

      {/* Phone: one hero card with three small tiles. */}
      <section aria-label="Totals" data-testid="hero" className={`rounded-3xl border border-white/10 ${HERO_BG} p-5 min-[900px]:hidden`}>
        <Label>Total savings · {formatMonth(latest.month)}</Label>
        <p className="mt-1.5 text-4xl font-bold tabular-nums" data-testid="hero-total">
          {inr(latest.total)}
        </p>
        <p className="mt-1 text-[13px] tabular-nums" data-testid="hero-change">
          <ChangeLine change={diff} prev={prev} />
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <MiniTile label="Due in 12 mo" testId="tile-due">
            {tiles.due === null ? DASH : inr(tiles.due)}
          </MiniTile>
          <MiniTile label="Free savings" testId="tile-free" tone="text-emerald-300" note={tiles.free && <span className="text-white/60">after {inr(Math.round(tiles.free.tax))} tax</span>}>
            {tiles.free ? inr(Math.round(tiles.free.value)) : DASH}
          </MiniTile>
          <MiniTile label="FDs after tax" testId="tile-fd" note={fdNote}>
            {fdTile ?? DASH}
          </MiniTile>
        </div>
      </section>

      {/* Laptop: four tiles in a row. */}
      <section aria-label="Totals" data-testid="tiles" className="hidden grid-cols-4 gap-5 min-[900px]:grid">
        <BigTile label="Total savings" gradient testId="tile-total" note={<ChangeLine change={diff} prev={prev} />}>
          {inr(latest.total)}
        </BigTile>
        <BigTile
          label="Free savings"
          testId="tile-free"
          tone="text-emerald-300"
          note={tiles.free && <span className="text-white/60">after {inr(Math.round(tiles.free.due))} due and {inr(Math.round(tiles.free.tax))} tax</span>}
        >
          {tiles.free ? inr(Math.round(tiles.free.value)) : DASH}
        </BigTile>
        <BigTile
          label="Can save each month"
          testId="tile-save"
          note={tiles.canSave && <span className="text-white/60">{tiles.canSave.leftOver >= 0 ? `${inr(tiles.canSave.leftOver)} left after SIPs and big expenses` : `${inr(-tiles.canSave.leftOver)} short after SIPs and big expenses`}</span>}
        >
          {tiles.canSave ? inr(tiles.canSave.value) : DASH}
        </BigTile>
        <BigTile label="FDs after tax" testId="tile-fd" note={fdNote}>
          {fdTile ?? DASH}
        </BigTile>
      </section>

      {/*
        The balanced grid (spec §9): 3 columns from 900 px, wide cards take 2; under 900 px two columns
        with every card on its own row. Cards in a row stretch to the same height. `order-*` puts the
        phone's cards in the Main mockup's order.
      */}
      <div className="grid grid-cols-2 items-stretch gap-5 min-[900px]:grid-cols-3">
        <section aria-label="Total by month" className={`${SLOT} order-1 col-span-2 min-[900px]:order-none`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Label>Total by month</Label>
              {totals.length > recent && (
                <button onClick={() => setAllMonths(!allMonths)} aria-pressed={allMonths} className="-my-3 inline-flex min-h-11 items-center px-1 text-xs text-gold">
                  {allMonths ? `Last ${recent} months` : `All ${totals.length} months`}
                </button>
              )}
            </div>
            <span className="text-xs tabular-nums text-white/60">
              {since && since.amount !== 0 ? (
                <span className={since.amount > 0 ? "text-emerald-300" : "text-rose-300"}>
                  {since.amount > 0 ? "▲" : "▼"} {inr(Math.abs(since.amount))}
                  {since.pct !== null && ` (${Math.abs(since.pct).toFixed(1)}%)`} since {monthLabel(firstSeries.month, allMonths)}
                </span>
              ) : null}{" "}
              <Link href="/money/savings/table" className="text-sm text-gold min-[900px]:hidden -my-3 inline-block py-3">
                Growth table →
              </Link>
            </span>
          </div>
          <TotalChart series={series} />
        </section>

        <PlanCard plan={plan} saved={summarize(txns, month, settings).saved} month={month} className="order-3 col-span-2 min-[900px]:order-none min-[900px]:col-span-1" />

        <section aria-label="By category" className={`${SLOT} order-2 col-span-2 min-[900px]:order-none`}>
          {/* Phone: stacked bars for the last four months, then a row per category. */}
          <div className="min-[900px]:hidden">
            <Label>By category</Label>
            <div className="mt-3">
              <MixBars table={table} />
            </div>
            <ul className="mt-4 space-y-3 text-sm">
              {lastGrowth.map((g) => {
                const cell = g.cells.at(-1)!;
                return (
                  <li key={g.id} className="flex items-center gap-2.5">
                    <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />
                    <span className="flex-1">{g.name}</span>
                    <span className="tabular-nums">{inr(cell.value)}</span>
                    <span className="w-16 text-right text-xs tabular-nums">
                      <Pct change={cell.change} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
          {/* Laptop: the growth table by category and one mix bar. */}
          <div className="hidden flex-1 flex-col gap-3 min-[900px]:flex">
            <div className="flex items-center justify-between">
              <Label>Growth by category</Label>
              <Link href="/money/savings/table" className="inline-flex min-h-11 items-center text-sm text-gold">
                Show each holding →
              </Link>
            </div>
            <GrowthTable table={table} />
            <div className="mt-auto">
              <p className="mb-2 text-[11px] uppercase tracking-[.12em] text-white/55">Mix, {monthLabel(table.months.at(-1)!)}</p>
              <MixBar table={table} />
            </div>
          </div>
        </section>

        <EveryMonthCard
          items={doc.recurring}
          month={month}
          ticks={doc.ticks}
          txns={txns}
          holdings={doc.holdings}
          plan={{ income, expenses: doc.expenses }}
          onChanged={reload}
          className="order-4 col-span-2 min-[900px]:order-none min-[900px]:col-span-1"
        />
        <BigExpensesCard
          rows={upcomingExpenses(doc.expenses, month)}
          events={fdEvents(doc.holdings, month, today)}
          saveEach={saveEachMonthTotal(doc.expenses, month)}
          className="order-5 col-span-2 min-[900px]:order-none"
        />
        <RatesCard
          bars={rateBars(doc.holdings, today, taxRate(taxSlab()))}
          inflation={inflation()}
          slab={taxSlab()}
          className="order-6 col-span-2 hidden min-[900px]:order-none min-[900px]:col-span-1 min-[900px]:flex"
        />
      </div>
      {sheet}
    </MoneyShell>
  );
}

function Actions({ month, onAdd }: { month: string; onAdd: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link href={`/money/savings/update?month=${month}`} className="inline-flex min-h-11 items-center rounded-xl bg-gold px-5 text-sm font-semibold text-ink">
        Update {formatMonth(month)}
      </Link>
      <button onClick={onAdd} className="min-h-11 rounded-xl border border-white/15 px-5 text-sm">
        + Add holding
      </button>
      <Link href="/money/savings/history" className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-5 text-sm">
        Fill past months
      </Link>
    </div>
  );
}

function MiniTile({ label, children, note, testId, tone = "" }: { label: string; children: ReactNode; note?: ReactNode; testId: string; tone?: string }) {
  return (
    <div data-testid={testId} className="min-w-0 rounded-[14px] border border-white/10 bg-black/25 px-2 py-2.5">
      <p className="text-[10px] uppercase tracking-[.12em] text-white/55">{label}</p>
      <p className={`mt-1 text-[13px] font-bold tabular-nums ${tone}`}>{children}</p>
      {note && <p className="mt-0.5 text-[11px]">{note}</p>}
    </div>
  );
}

function BigTile({ label, children, note, testId, tone = "", gradient = false }: { label: string; children: ReactNode; note?: ReactNode; testId: string; tone?: string; gradient?: boolean }) {
  return (
    <div data-testid={testId} className={`${SLOT} !gap-1 ${gradient ? HERO_BG : ""}`}>
      <Label>{label}</Label>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${tone}`}>{children}</p>
      {note && <p className="text-xs tabular-nums">{note}</p>}
    </div>
  );
}
