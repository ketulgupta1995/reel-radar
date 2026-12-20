"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { loadSavings, syncSavings, useSavingsSync, type SavingsDoc } from "@/lib/savings";
import { changeByAmount, growthTable, monthLabel } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";
import { CARD, MoneyShell, inr } from "../../shared";
import { GrowthTable } from "../GrowthTable";
import { Label } from "../parts";
import { MoneyIcon } from "../../MoneyIcon";

const RANGES = [
  { label: "Last 6 months", months: 6 },
  { label: "Last 12 months", months: 12 },
  { label: "All months", months: Infinity },
];

export default function GrowthTablePage() {
  const [doc, setDoc] = useState<SavingsDoc | null>(null);
  const [today, setToday] = useState("");
  const [range, setRange] = useState(0);
  const reload = useCallback(() => setDoc(loadSavings()), []);

  useEffect(() => {
    setToday(getTodayDate());
    reload();
    syncSavings().then((changed) => {
      if (changed) reload();
    });
  }, [reload]);
  useSavingsSync(reload);

  const table = useMemo(() => (doc && today ? growthTable(doc.holdings, doc.snapshots, doc.categories, today, RANGES[range].months) : null), [doc, today, range]);
  if (!table) return <MoneyShell active="savings" />;
  const by = changeByAmount(table);

  return (
    <MoneyShell active="savings">
      <div className="flex items-center gap-2">
        <Link href="/money/savings" aria-label="Back to savings" className="flex h-11 w-9 items-center text-gold">
          <MoneyIcon name="back" size={24} />
        </Link>
        <h1 className="flex-1 text-[28px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Growth table</h1>
        <select aria-label="Months shown" value={range} onChange={(e) => setRange(Number(e.target.value))} className="min-h-11 rounded-xl border border-bf-line/60 bg-bf-s1 px-3 text-sm">
          {RANGES.map((r, i) => (
            <option key={r.label} value={i}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <Link href="/money/savings/history" className="-mt-2 inline-flex min-h-11 items-center text-sm text-gold">
        Fill past months →
      </Link>

      {table.months.length === 0 ? (
        <section className={`${CARD} text-center text-sm text-bf-ink/60`}>
          Nothing recorded yet.{" "}
          <Link href="/money/savings" className="inline-flex min-h-11 items-center text-gold">
            Back to savings
          </Link>
        </section>
      ) : (
        <>
          <p className="text-xs text-bf-ink/60">Each cell: value at month end, then the change from the month before. Tap a category to see its holdings. Scroll sideways for older months.</p>
          <section aria-label="Growth by holding" className="overflow-hidden rounded-[18px] border border-bf-line/60 bg-bf-s1">
            <GrowthTable table={table} expandable stacked />
          </section>

          {by && (
            <section aria-label="Change by amount" className={`${CARD} space-y-2.5 text-sm`}>
              <Label>
                {monthLabel(table.months.at(-1)!)} vs {monthLabel(table.months.at(-2)!)}, by ₹
              </Label>
              {by.rows.map((r) => (
                <div key={r.id} className="flex justify-between tabular-nums">
                  <span>{r.name}</span>
                  <Amount amount={r.amount} />
                </div>
              ))}
              <div className="flex justify-between border-t border-bf-line/60 pt-2.5 font-bold tabular-nums">
                <span>Total</span>
                <Amount amount={by.total} />
              </div>
            </section>
          )}
        </>
      )}
    </MoneyShell>
  );
}

// +₹26,400 / −₹500: the sign and arrow carry the meaning, not only the colour.
function Amount({ amount }: { amount: number }) {
  if (amount === 0) return <span className="text-bf-ink/55">no change</span>;
  return amount > 0 ? <span className="text-emerald-300">▲ +{inr(amount)}</span> : <span className="text-rose-300">▼ {inr(amount)}</span>;
}
