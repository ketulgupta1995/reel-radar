"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { loadSettings, valueOf } from "@/lib/money";
import { MAX_NAME, MAX_NOTE } from "@/lib/savingsLimits";
import { deleteExpense, loadSavings, payExpense, saveExpense, syncSavings, taxSlab, taxSlabSet, unpayExpense, useSavingsSync, type BigExpense, type SavingsDoc } from "@/lib/savings";
import {
  dueIn12,
  type ExpenseRow,
  fdEvents,
  freeSavings,
  fyInterest,
  monthOf,
  monthTotals,
  monthsBetween,
  pastExpenses,
  saveEachMonthTotal,
  shiftMonth,
  taxDue,
  taxRate,
  upcomingExpenses,
} from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";
import { CARD, FIELD, MoneyShell, inr } from "../../shared";
import { formatAmount, parseAmount } from "../amount";
import { FdEventRow, YearlyTag, expenseMeta } from "../ExpenseParts";
import { Label, longDate } from "../parts";
import { RecurringForm } from "../Recurring";
import { MoneyIcon } from "../../MoneyIcon";

const DUE = /^\d{4}-(0[1-9]|1[0-2])$/;

export default function ExpensesPage() {
  const [doc, setDoc] = useState<SavingsDoc | null>(null);
  const [today, setToday] = useState("");
  const [income, setIncome] = useState<number | undefined>();
  const [adding, setAdding] = useState<"big" | "monthly">("big");
  const reload = useCallback(() => {
    setDoc(loadSavings());
    setIncome(valueOf(loadSettings(), "income"));
  }, []);

  useEffect(() => {
    setToday(getTodayDate());
    reload();
    syncSavings().then((changed) => {
      if (changed) reload();
    });
  }, [reload]);
  useSavingsSync(reload);

  if (!doc || !today) return <MoneyShell active="savings" />;
  const month = monthOf(today);
  const rows = upcomingExpenses(doc.expenses, month);
  const past = pastExpenses(doc.expenses);
  const events = fdEvents(doc.holdings, month, today);
  const due = dueIn12(doc.expenses, month);
  const total = monthTotals(doc.holdings, doc.snapshots, today).at(-1)?.total;
  const tax = total === undefined ? 0 : taxDue(fyInterest(doc.holdings, doc.snapshots, today), taxRate(taxSlab()));

  return (
    <MoneyShell active="savings" wide={false}>
      <div className="flex items-center gap-2">
        <Link href="/money/savings" aria-label="Back to savings" className="flex h-11 w-9 items-center text-gold">
          <MoneyIcon name="back" size={24} />
        </Link>
        <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Coming up</h1>
      </div>

      <section aria-label="Totals" data-testid="expense-totals" className={`grid grid-cols-2 gap-3 rounded-2xl bg-bf-s1 p-5`}>
        <div>
          <Label>Due in 12 months</Label>
          <p className="mt-1.5 text-2xl font-bold tabular-nums" data-testid="due12">
            {inr(due)}
          </p>
        </div>
        <div>
          <Label>Save each month</Label>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-gold" data-testid="save-each">
            {inr(Math.round(saveEachMonthTotal(doc.expenses, month)))}
          </p>
        </div>
        {total !== undefined && (doc.expenses.length > 0 || taxSlabSet()) && (
          <p className="col-span-2 text-xs tabular-nums text-bf-ink/60" data-testid="free-line">
            Free savings after these: <span className="text-emerald-300">{inr(Math.round(freeSavings(total, due, tax)))}</span>
            <span className="block">
              {inr(total)} saved − {inr(due)} due − {inr(Math.round(tax))} tax on this year&apos;s interest
            </span>
          </p>
        )}
      </section>

      <Label>Expenses</Label>
      <ExpenseList
        rows={rows}
        month={month}
        onPay={(id) => {
          payExpense(id, today);
          reload();
        }}
        onChanged={reload}
      />

      {events.length > 0 && (
        <>
          <Label>FDs</Label>
          <ul className={`${CARD} divide-y divide-bf-line/60 !py-1`} data-testid="fd-events">
            {events.map((ev) => (
              <FdEventRow key={`${ev.kind}:${ev.holdingId}:${ev.date}`} event={ev} />
            ))}
          </ul>
        </>
      )}

      <div role="group" aria-label="What to add" className="grid grid-cols-2 rounded-xl border border-bf-line/60 bg-bf-bg p-1 text-[13px]">
        {(["big", "monthly"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={adding === k}
            onClick={() => setAdding(k)}
            className={`min-h-11 rounded-lg ${adding === k ? "bg-gold/15 font-semibold text-gold" : "text-bf-ink/65"}`}
          >
            {k === "big" ? "Big expense" : "Every month"}
          </button>
        ))}
      </div>
      {adding === "big" ? (
        <ExpenseForm key="add" month={month} onSaved={reload} />
      ) : (
        <div className="space-y-3 rounded-2xl border border-gold/35 bg-bf-s1 p-4">
          <p className="font-bold">Add an every-month item</p>
          <RecurringForm key="add-monthly" month={month} recurring={doc.recurring} holdings={doc.holdings} plan={{ income, expenses: doc.expenses }} onSaved={reload} />
        </div>
      )}

      {past.length > 0 && (
        <>
          <Label>Past expenses</Label>
          <ul className={`${CARD} divide-y divide-bf-line/60 !py-1`} data-testid="past-expenses">
            {past.map((e) => (
              <PastRow key={e.id} e={e} onChanged={reload} />
            ))}
          </ul>
        </>
      )}
    </MoneyShell>
  );
}

function ExpenseList({ rows, month, onPay, onChanged }: { rows: ExpenseRow[]; month: string; onPay: (id: string) => void; onChanged: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  if (rows.length === 0) return <p className={`${CARD} text-sm text-bf-ink/60`}>No big expenses yet. Add one below.</p>;
  return (
    <ul className={`${CARD} divide-y divide-bf-line/60 !py-1`} data-testid="expense-list">
      {rows.map((e) =>
        editing === e.id ? (
          <li key={e.id} className="py-3">
            <ExpenseForm key={e.id} month={month} expense={e} onSaved={() => { setEditing(null); onChanged(); }} onCancel={() => setEditing(null)} />
          </li>
        ) : (
          <li key={e.id} className="flex items-center gap-2.5 py-3 text-sm">
            <button onClick={() => setEditing(e.id)} aria-label={`Edit ${e.name}`} className={`min-h-11 min-w-0 flex-1 text-left ${e.beyond ? "text-bf-ink/60" : ""}`}>
              <span className="block">
                {e.name} {e.yearly && <YearlyTag />}
              </span>
              <span className="mt-0.5 block text-xs tabular-nums text-bf-ink/60">{expenseMeta(e)}</span>
            </button>
            <span className="tabular-nums">{inr(e.amount)}</span>
            <button onClick={() => onPay(e.id)} aria-label={`Mark ${e.name} paid`} className="min-h-11 rounded-xl border border-emerald-300/45 px-3 text-[13px] text-emerald-300">
              Paid ✓
            </button>
          </li>
        )
      )}
    </ul>
  );
}

// Add a big expense, or edit one (with Delete). Saved on the button, never on a keystroke.
function ExpenseForm({ month, expense, onSaved, onCancel }: { month: string; expense?: BigExpense; onSaved: () => void; onCancel?: () => void }) {
  const [name, setName] = useState(expense?.name ?? "");
  const [amount, setAmount] = useState(expense ? formatAmount(expense.amount) : "");
  const [due, setDue] = useState(expense?.due ?? shiftMonth(month, 1));
  const [yearly, setYearly] = useState(expense?.yearly ?? false);
  const [note, setNote] = useState(expense?.note ?? "");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const id = expense?.id ?? "new";
  const value = parseAmount(amount);
  const months = DUE.test(due) ? Math.max(1, monthsBetween(month, due)) : null;

  const submit = () => {
    if (!name.trim()) return setError("Give the expense a name.");
    if (!value) return setError("Enter the amount.");
    if (!DUE.test(due)) return setError("Pick the due month.");
    saveExpense({
      ...(expense && { id: expense.id }),
      name: name.trim(),
      amount: value,
      due,
      yearly,
      ...(note.trim() && { note: note.trim() }),
      ...(expense?.paidOn && { paidOn: expense.paidOn }),
    });
    setError("");
    if (!expense) {
      setName("");
      setAmount("");
      setNote("");
      setYearly(false);
    }
    onSaved();
  };

  const field = (label: string, node: React.ReactNode) => (
    <label className="block text-xs text-bf-ink/60">
      {label}
      <span className="mt-1 block text-sm text-bf-ink">{node}</span>
    </label>
  );

  return (
    <section aria-label={expense ? `Edit ${expense.name}` : "Add an expense"} className={expense ? "space-y-3" : "space-y-3 rounded-2xl border border-gold/35 bg-bf-s1 p-4"}>
      <p className="font-bold">{expense ? "Edit expense" : "Add an expense"}</p>
      {field("Name", <input id={`${id}-name`} value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} className={`${FIELD} w-full`} placeholder="e.g. Home repairs" />)}
      <div className="grid grid-cols-2 gap-2.5">
        {field("Amount (₹)", <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} />)}
        {field("Due month", <input type="month" value={due} onChange={(e) => setDue(e.target.value)} className={`${FIELD} w-full`} />)}
      </div>
      <div role="group" aria-label="How often" className="grid grid-cols-2 rounded-xl border border-bf-line/60 bg-bf-bg p-1 text-[13px]">
        {([false, true] as const).map((y) => (
          <button
            key={String(y)}
            type="button"
            aria-pressed={yearly === y}
            onClick={() => setYearly(y)}
            className={`min-h-11 rounded-lg ${yearly === y ? "bg-gold/15 font-semibold text-gold" : "text-bf-ink/65"}`}
          >
            {y ? "Every year" : "One-time"}
          </button>
        ))}
      </div>
      {field("Note (optional)", <input value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} className={`${FIELD} w-full`} />)}
      {value && months !== null && (
        <p className="text-xs tabular-nums text-bf-ink/60" data-testid="save-hint">
          Save {inr(Math.round(value / months))}/month for {months} month{months === 1 ? "" : "s"}.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <button onClick={submit} className="min-h-11 w-full rounded-xl bg-gold px-4 py-2 text-sm font-bold text-bf-ontag">
        {expense ? "Save" : "Add"}
      </button>
      {expense && !confirming && (
        <div className="flex gap-2">
          <button onClick={onCancel} className="min-h-11 flex-1 rounded-xl border border-bf-line px-4 text-sm text-bf-ink/80">
            Cancel
          </button>
          <button onClick={() => setConfirming(true)} className="min-h-11 flex-1 rounded-xl border border-red-400/40 px-4 text-sm text-red-300">
            Delete…
          </button>
        </div>
      )}
      {expense && confirming && (
        <div className="space-y-2 rounded-2xl border border-red-400/40 p-3 text-sm">
          <p>Delete {expense.name}? This can&apos;t be undone.</p>
          <div className="flex gap-2">
            <button
              onClick={() => {
                deleteExpense(expense.id);
                onSaved();
              }}
              className="min-h-11 flex-1 rounded-xl bg-red-500 px-4 font-semibold text-bf-ink"
            >
              Delete for good
            </button>
            <button onClick={() => setConfirming(false)} className="min-h-11 flex-1 rounded-xl border border-bf-line px-4 text-bf-ink/80">
              Keep it
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function PastRow({ e, onChanged }: { e: BigExpense; onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="py-3 text-sm text-bf-ink/60">
      <div className="flex items-center gap-2.5">
        <span className="flex-1">{e.name}</span>
        <span className="text-xs tabular-nums">paid {longDate(e.paidOn!)}</span>
        <span className="tabular-nums">{inr(e.amount)}</span>
      </div>
      {confirming ? (
        <div className="mt-2 space-y-2 rounded-2xl border border-red-400/40 p-3">
          <p>Delete {e.name} from past expenses?</p>
          <div className="flex gap-2">
            <button
              onClick={() => {
                deleteExpense(e.id);
                onChanged();
              }}
              className="min-h-11 flex-1 rounded-xl bg-red-500 px-4 font-semibold text-bf-ink"
            >
              Delete for good
            </button>
            <button onClick={() => setConfirming(false)} className="min-h-11 flex-1 rounded-xl border border-bf-line px-4 text-bf-ink/80">
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-1 flex gap-2">
          <button
            onClick={() => {
              unpayExpense(e.id);
              onChanged();
            }}
            aria-label={`Mark ${e.name} not paid`}
            className="min-h-11 rounded-xl border border-bf-line px-3 text-[13px] text-bf-ink/80"
          >
            Not paid
          </button>
          <button onClick={() => setConfirming(true)} aria-label={`Delete ${e.name}`} className="min-h-11 rounded-xl border border-red-400/40 px-3 text-[13px] text-red-300">
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
