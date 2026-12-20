"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { currentMonth } from "@/lib/money";
import { loadSavings, saveSnapshots, syncSavings, useSavingsSync, type Holding, type SavingsDoc } from "@/lib/savings";
import { categoryOf, change, daysInMonth, fdValue, holdingValue, renewalPrompts, shiftMonth } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";
import { CARD, FIELD, MoneyShell, formatMonth, inr } from "../../shared";
import { CategorySheet } from "../CategorySheet";
import { HoldingSheet } from "../HoldingSheet";
import { RenewalCheck } from "../RenewalCheck";
import { formatAmount, parseAmount } from "../amount";
import { MoneyIcon } from "../../MoneyIcon";

const shortMonth = (month: string) => new Date(month + "-01T00:00:00").toLocaleDateString("en-US", { month: "short" });

// ▲ ₹1,760 / ▼ ₹500 / no change: the arrow and the sign carry the meaning, not only the colour.
function Delta({ amount }: { amount: number }) {
  if (amount === 0) return <span className="text-bf-ink/55">no change</span>;
  return amount > 0 ? <span className="text-emerald-300">▲ {inr(amount)}</span> : <span className="text-rose-300">▼ {inr(-amount)}</span>;
}

export default function SavingsUpdatePage() {
  const [month, setMonth] = useState("");
  const [today, setToday] = useState("");
  const [doc, setDoc] = useState<SavingsDoc | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({}); // holding id -> text the user changed
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [editId, setEditId] = useState("");
  const [sheet, setSheet] = useState<"holding" | "categories" | { edit: Holding } | null>(null);
  const reload = useCallback(() => setDoc(loadSavings()), []);

  useEffect(() => {
    const now = currentMonth();
    const wanted = new URLSearchParams(window.location.search).get("month");
    setMonth(wanted && /^\d{4}-(0[1-9]|1[0-2])$/.test(wanted) && wanted <= now ? wanted : now);
    setToday(getTodayDate());
    reload();
    syncSavings().then((changed) => {
      if (changed) reload();
    });
  }, [reload]);
  useSavingsSync(reload);

  const now = currentMonth();
  const rows = useMemo(() => {
    if (!doc || !month) return [];
    const date = month === now ? today : `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
    return doc.holdings
      .filter((h) => !h.archivedMonth || month <= h.archivedMonth)
      .map((h) => {
        const hasSnapshot = doc.snapshots.some((s) => s.id === `${h.id}:${month}`);
        const calculated = !!h.fd && !hasSnapshot;
        const filled = calculated ? Math.round(fdValue(h.fd!, date)) : holdingValue(h, month, doc.snapshots);
        return { holding: h, calculated, filled, text: formatAmount(filled) };
      });
  }, [doc, month, now, today]);

  if (!doc || !month) return <MoneyShell active="savings" />;

  const history = [3, 2, 1].map((n) => shiftMonth(month, -n));
  const last = history[2];
  const hiddenArchived = doc.holdings.filter((h) => h.archivedMonth && month > h.archivedMonth).length;

  const textOf = (r: (typeof rows)[number]) => typed[r.holding.id] ?? r.text;
  const valueOfRow = (r: (typeof rows)[number]) => parseAmount(textOf(r));
  const invalidIn = (list: typeof rows) => list.some((r) => valueOfRow(r) === null);
  const invalid = invalidIn(rows);
  const sum = (list: typeof rows) => list.reduce((n, r) => n + (valueOfRow(r) ?? 0), 0);
  const prevOf = (h: Holding) => holdingValue(h, last, doc.snapshots);

  const total = sum(rows);
  const lastTotal = doc.holdings.reduce((n, h) => n + prevOf(h), 0);
  const byCategory = doc.categories.map((c) => ({
    category: c,
    rows: rows.filter((r) => categoryOf(r.holding, doc.categories) === c.id),
    // Last month's value of every holding in the category, archived since then included, so the
    // category changes add up to the total change.
    prev: doc.holdings.filter((h) => categoryOf(h, doc.categories) === c.id).reduce((n, h) => n + prevOf(h), 0),
  }));
  const groups = byCategory.filter((g) => g.rows.length > 0);
  const changeGroups = byCategory.filter((g) => g.rows.length > 0 || g.prev !== 0);
  const editable = doc.categories.flatMap((c) => doc.holdings.filter((h) => !h.archivedMonth && categoryOf(h, doc.categories) === c.id));
  const archived = doc.holdings.filter((h) => h.archivedMonth);
  const editList = [...editable, ...archived];

  const go = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(next);
    window.history.replaceState(null, "", `?month=${next}`);
    setTyped({});
    setError("");
    setSaved(false);
  };

  const save = () => {
    const values: Record<string, number> = {};
    for (const r of rows) {
      const n = parseAmount(textOf(r));
      if (n === null) return setError(`${r.holding.name}: enter an amount like 3,21,560.`);
      values[r.holding.id] = n;
    }
    saveSnapshots(month, values);
    setError("");
    setSaved(true);
    setTyped({});
    reload();
  };

  const closeSheet = () => {
    setSheet(null);
    setEditId("");
  };

  const changed = () => {
    setSaved(false);
    reload();
  };

  return (
    <MoneyShell active="savings">
      <div className="flex items-center gap-2">
        <Link href="/money/savings" aria-label="Back to savings" className="flex h-11 w-9 items-center text-gold">
          <MoneyIcon name="back" size={24} />
        </Link>
        <h1 className="flex-1 text-[28px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">{formatMonth(month)}</h1>
        <button aria-label="Previous month" onClick={() => go(-1)} className="h-11 w-11 rounded-xl border border-bf-line/60 bg-bf-ink/[.04]">
          ‹
        </button>
        <button aria-label="Next month" disabled={month >= now} onClick={() => go(1)} className="h-11 w-11 rounded-xl border border-bf-line/60 bg-bf-ink/[.04] disabled:text-bf-ink/30">
          ›
        </button>
      </div>
      <p className="text-sm text-bf-ink/60">
        Filled in from {formatMonth(last).split(" ")[0]}. Change only what moved. FDs start at their calculated value.
      </p>

      {renewalPrompts(doc.holdings, month).map((p) => (
        <RenewalCheck key={`${p.holdingId}:${p.date}`} prompt={p} onDone={changed} />
      ))}

      {rows.length === 0 && <p className="text-sm text-bf-ink/60">No holdings in {formatMonth(month)} yet. Add one to start.</p>}

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="space-y-5">
          {groups.map(({ category, rows: list }) => (
            <section key={category.id} aria-label={category.name}>
              <h2 className="mb-2 flex items-center gap-2 font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/55">
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: category.color }} />
                {category.name} · <span className="tabular-nums">{invalidIn(list) ? "—" : inr(sum(list))}</span>
              </h2>
              <div className={`${CARD} !py-0 px-4 sm:!py-0 sm:px-5`}>
                <div className="hidden grid-cols-[1fr_6rem_6rem_6rem_9rem] gap-3 border-b border-bf-line/60 py-2 text-right text-xs text-bf-ink/50 lg:grid">
                  <span className="text-left">Holding</span>
                  {history.map((m) => (
                    <span key={m}>{shortMonth(m)}</span>
                  ))}
                  <span>{shortMonth(month)}</span>
                </div>
                {list.map((r) => {
                  const h = r.holding;
                  const prev = prevOf(h);
                  const value = valueOfRow(r);
                  const diff = value === null ? null : change(prev, value);
                  const edited = typed[h.id] !== undefined;
                  return (
                    <div key={h.id} className="flex items-center gap-3 border-t border-bf-line/40 py-3 first:border-t-0 lg:grid lg:grid-cols-[1fr_6rem_6rem_6rem_9rem]">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px]">
                          <button tabIndex={-1} onClick={() => setSheet({ edit: h })} aria-label={`Edit ${h.name}`} className="text-left hover:text-gold">
                            {h.name}
                          </button>{" "}
                          {r.calculated && !edited && <span className="rounded-md border border-gold/50 px-1.5 py-px text-[10px] text-gold">calculated</span>}
                        </p>
                        <p className="mt-0.5 text-xs tabular-nums text-bf-ink/60">
                          <span className="lg:hidden">
                            {shortMonth(last)} {inr(prev)} ·{" "}
                          </span>
                          <span data-testid={`change-${h.id}`}>{value === null ? <span className="text-red-400">enter an amount</span> : diff ? <Delta amount={diff.amount} /> : "no change"}</span>
                        </p>
                      </div>
                      {history.map((m) => (
                        <span key={m} className="hidden text-right text-sm tabular-nums text-bf-ink/60 lg:block">
                          {inr(holdingValue(h, m, doc.snapshots))}
                        </span>
                      ))}
                      <label className="contents">
                        <span className="sr-only">{h.name} value</span>
                        <input
                          inputMode="decimal"
                          value={textOf(r)}
                          onChange={(e) => {
                            setTyped({ ...typed, [h.id]: e.target.value });
                            setSaved(false);
                          }}
                          className={`${FIELD} w-[7.5rem] text-right text-[15px] tabular-nums lg:w-full ${value === null ? "!border-red-400" : edited ? "!border-gold" : ""}`}
                          aria-invalid={value === null}
                        />
                      </label>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setSheet("holding")} className="min-h-11 rounded-xl border border-dashed border-bf-ink/25 px-3 text-sm">
              + Add holding
            </button>
            <button onClick={() => setSheet("categories")} className="min-h-11 rounded-xl border border-dashed border-bf-ink/25 px-3 text-sm">
              + Add category
            </button>
          </div>
          {editList.length > 0 && (
            <div className="flex gap-2">
              <select
                aria-label="Edit a holding"
                value={editId}
                onChange={(e) => setEditId(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-bf-line/60 bg-bf-s1 px-3 text-sm text-bf-ink/80"
              >
                <option value="">Edit a holding…</option>
                {doc.categories.map((c) => {
                  const list = editable.filter((h) => categoryOf(h, doc.categories) === c.id);
                  return (
                    list.length > 0 && (
                      <optgroup key={c.id} label={c.name}>
                        {list.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  );
                })}
                {archived.length > 0 && (
                  <optgroup label="Archived">
                    {archived.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button
                disabled={!editId}
                onClick={() => {
                  const h = editList.find((x) => x.id === editId);
                  if (h) setSheet({ edit: h });
                }}
                className="min-h-11 rounded-xl border border-bf-line px-5 text-sm disabled:opacity-40"
              >
                Edit
              </button>
            </div>
          )}
          {hiddenArchived > 0 && (
            <p className="text-xs text-bf-ink/60">
              {hiddenArchived} archived holding{hiddenArchived === 1 ? " is" : "s are"} hidden here but stay in the charts.
            </p>
          )}
        </div>

        <aside aria-label="Month total" className={`${CARD} space-y-3 lg:sticky lg:top-20`}>
          <p className="font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/55">Total for {shortMonth(month)}</p>
          <p data-testid="month-total" className="text-3xl font-bold tabular-nums">
            {invalid ? "—" : inr(total)}
          </p>
          <p className="text-sm tabular-nums text-bf-ink/60">
            {rows.length > 0 && !invalid && <Delta amount={total - lastTotal} />} {rows.length > 0 && `vs ${shortMonth(last)} ${inr(lastTotal)}`}
          </p>
          <ul className="space-y-1 text-sm tabular-nums">
            {changeGroups.map(({ category, rows: list, prev }) => (
              <li key={category.id} className="flex justify-between gap-2">
                <span className="text-bf-ink/70">{category.name}</span>
                {invalidIn(list) ? "—" : <Delta amount={sum(list) - prev} />}
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="text-sm text-emerald-300">
              Saved {formatMonth(month)}.
            </p>
          )}
          <button onClick={save} disabled={rows.length === 0} className="min-h-11 w-full rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-bf-ontag disabled:opacity-40">
            Save {shortMonth(month)}
          </button>
        </aside>
      </div>

      {sheet === "holding" && <HoldingSheet categories={doc.categories} today={today} onClose={closeSheet} onChanged={changed} />}
      {sheet && typeof sheet === "object" && (
        <HoldingSheet holding={sheet.edit} categories={doc.categories} today={today} onClose={closeSheet} onChanged={changed} />
      )}
      {sheet === "categories" && <CategorySheet categories={doc.categories} holdings={doc.holdings} onClose={closeSheet} onChanged={changed} />}
    </MoneyShell>
  );
}
