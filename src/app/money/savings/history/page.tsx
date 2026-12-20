"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { currentMonth } from "@/lib/money";
import { editSnapshots, loadSavings, syncSavings, useSavingsSync, type Holding, type SavingsDoc, type Snapshot } from "@/lib/savings";
import { categoryOf, holdingValue, monthLabel, shiftMonth } from "@/lib/savingsMath";
import { CARD, MoneyShell, formatMonth, inr } from "../../shared";
import { formatAmount, parseAmount } from "../amount";
import { MoneyIcon } from "../../MoneyIcon";

const STEP = 12; // months added by "Show earlier months"
const key = (holdingId: string, month: string) => `${holdingId}:${month}`;

// Past months as a grid (months down, holdings across) for typing in old values. A blank cell has
// no value of its own and carries the month before, which is shown greyed as its placeholder.
export default function SavingsHistoryPage() {
  const [now, setNow] = useState("");
  const [doc, setDoc] = useState<SavingsDoc | null>(null);
  const [count, setCount] = useState(STEP);
  const [typed, setTyped] = useState<Record<string, string>>({}); // `${holdingId}:${month}` -> text the user changed
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(0);
  const reload = useCallback(() => setDoc(loadSavings()), []);

  useEffect(() => {
    setNow(currentMonth());
    reload();
    syncSavings().then((changed) => {
      if (changed) reload();
    });
  }, [reload]);
  useSavingsSync(reload);

  const holdings = useMemo(
    () => (doc ? doc.categories.flatMap((c) => doc.holdings.filter((h) => categoryOf(h, doc.categories) === c.id)) : []),
    [doc]
  );
  if (!doc || !now) return <MoneyShell active="savings" />;

  const months = Array.from({ length: count }, (_, i) => shiftMonth(now, -i)); // newest first
  const own = new Map(doc.snapshots.map((s) => [s.id, s]));
  const textOf = (h: Holding, m: string) => typed[key(h.id, m)] ?? (own.has(key(h.id, m)) ? formatAmount(own.get(key(h.id, m))!.value) : "");
  const counts = (h: Holding, m: string) => !h.archivedMonth || m <= h.archivedMonth;

  // The snapshots as they would be after Save, so carried values and totals follow what is typed.
  const pending: Snapshot[] = [
    ...doc.snapshots.filter((s) => typed[s.id] === undefined),
    ...Object.entries(typed).flatMap(([id, text]) => {
      const value = parseAmount(text);
      const [holdingId, month] = id.split(":");
      return value === null ? [] : [{ id, holdingId, month, value, updatedAt: 0 }];
    }),
  ];
  const carried = (h: Holding, m: string) => holdingValue(h, shiftMonth(m, -1), pending);
  const totalOf = (m: string) => holdings.reduce((n, h) => n + holdingValue(h, m, pending), 0);
  const bad = (text: string) => text.trim() !== "" && parseAmount(text) === null;
  const differs = (id: string, text: string) => bad(text) || (text.trim() === "" ? null : parseAmount(text)) !== (own.get(id)?.value ?? null);
  const changes = Object.entries(typed).filter(([id, text]) => differs(id, text)).length;

  const save = () => {
    const cells: { holdingId: string; month: string; value: number | null }[] = [];
    for (const [id, text] of Object.entries(typed)) {
      const [holdingId, month] = id.split(":");
      const h = doc.holdings.find((x) => x.id === holdingId);
      if (!h) continue;
      if (bad(text)) return setError(`${h.name}, ${formatMonth(month)}: enter an amount like 3,21,560, or leave it blank.`);
      if (differs(id, text)) cells.push({ holdingId, month, value: text.trim() === "" ? null : parseAmount(text) });
    }
    editSnapshots(cells);
    setError("");
    setSaved(cells.length);
    setTyped({});
    reload();
  };

  return (
    <MoneyShell active="savings">
      <div className="flex items-center gap-2">
        <Link href="/money/savings" aria-label="Back to savings" className="flex h-11 w-9 items-center text-gold">
          <MoneyIcon name="back" size={24} />
        </Link>
        <h1 className="flex-1 text-[28px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Fill past months</h1>
      </div>
      <p className="text-sm text-bf-ink/60">
        Type what each holding was worth at the end of a month. A blank cell keeps the month before&apos;s value (shown in grey). Clear a cell to remove its value. Scroll sideways for more holdings.
      </p>

      {holdings.length === 0 ? (
        <section className={`${CARD} text-center text-sm text-bf-ink/60`}>
          Add a holding first.{" "}
          <Link href={`/money/savings/update?month=${now}`} className="inline-flex min-h-11 items-center text-gold">
            Update {formatMonth(now)}
          </Link>
        </section>
      ) : (
        <>
          <section aria-label="Past months" className="overflow-hidden rounded-[18px] border border-bf-line/60 bg-bf-s1">
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Past months, scrolls sideways">
              <table className="w-full border-collapse text-sm tabular-nums">
                <thead>
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 bg-bf-s1 px-2.5 py-2 text-left text-[11px] font-medium text-bf-ink/60">
                      Month
                    </th>
                    {holdings.map((h) => (
                      <th key={h.id} scope="col" className="min-w-[7.5rem] px-1.5 py-2 text-right text-[11px] font-medium text-bf-ink/60">
                        {h.name}
                      </th>
                    ))}
                    <th scope="col" className="px-2.5 py-2 text-right text-[11px] font-medium text-bf-ink/60">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m} data-month={m}>
                      <th scope="row" className="sticky left-0 z-10 whitespace-nowrap border-t border-bf-line/40 bg-bf-s1 px-2.5 py-1.5 text-left font-normal">
                        {monthLabel(m, true)}
                      </th>
                      {holdings.map((h) => {
                        const text = textOf(h, m);
                        const edited = typed[key(h.id, m)] !== undefined && differs(key(h.id, m), text);
                        const before = carried(h, m);
                        return (
                          <td key={h.id} className="border-t border-bf-line/40 px-1.5 py-1.5">
                            {counts(h, m) ? (
                              <input
                                inputMode="decimal"
                                aria-label={`${h.name}, ${formatMonth(m)}`}
                                aria-invalid={bad(text)}
                                value={text}
                                placeholder={before ? formatAmount(before) : ""}
                                onChange={(e) => {
                                  setTyped({ ...typed, [key(h.id, m)]: e.target.value });
                                  setSaved(0);
                                }}
                                className={`min-h-11 w-full rounded-lg border bg-bf-bg px-2 text-right tabular-nums placeholder:text-bf-ink/30 ${bad(text) ? "border-red-400" : edited ? "border-gold" : "border-bf-line/60"}`}
                              />
                            ) : (
                              <span className="block text-right text-xs text-bf-ink/40">archived</span>
                            )}
                          </td>
                        );
                      })}
                      <td data-testid={`total-${m}`} className="whitespace-nowrap border-t border-bf-line/40 px-2.5 py-1.5 text-right font-bold">
                        {inr(totalOf(m))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <button onClick={() => setCount(count + STEP)} className="min-h-11 w-full rounded-xl border border-dashed border-bf-ink/25 px-3 text-sm">
            Show {STEP} earlier months
          </button>

          <div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-xl border border-bf-line/60 bg-bf-bg/90 p-3">
            <button onClick={save} disabled={changes === 0} className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-bf-ontag disabled:opacity-40">
              Save {changes > 0 ? `${changes} change${changes === 1 ? "" : "s"}` : ""}
            </button>
            {error && (
              <p role="alert" className="text-sm text-red-400">
                {error}
              </p>
            )}
            {saved > 0 && !error && (
              <p role="status" className="text-sm text-emerald-300">
                Saved {saved} value{saved === 1 ? "" : "s"}.
              </p>
            )}
          </div>
        </>
      )}
    </MoneyShell>
  );
}
