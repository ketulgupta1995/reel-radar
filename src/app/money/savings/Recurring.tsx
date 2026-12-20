"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { CATEGORIES, type CategoryId, type Txn } from "@/lib/money";
import { MAX_NAME } from "@/lib/savingsLimits";
import { clearTick, deleteRecurring, saveRecurring, setTick, type BigExpense, type Holding, type Recurring } from "@/lib/savings";
import { leftOverWith, paidState, monthLabel, recurringChecklist, sourceLabel, type Plan, type RecurringRow } from "@/lib/savingsMath";
import { FIELD, Meter, Sheet, inr } from "../shared";
import { formatAmount, parseAmount } from "./amount";
import { Label, SLOT } from "./parts";

// The monthly plan card, the Every month checklist and the form that adds or edits an item
// (spec §8.3, §8.4). Everything shown is worked out in savingsMath.

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// ---------------- Plan ----------------

/** Income − recurring expenses = can save, then SIPs, big expenses and what is left; plus what was really saved so far. */
export function PlanCard({ plan, saved, month, className = "" }: { plan: Plan; saved: number; month: string; className?: string }) {
  const row = (label: string, value: string, testId: string, tone = "") => (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <dt className="text-bf-ink/75">{label}</dt>
      <dd className={`tabular-nums ${tone}`} data-testid={testId}>
        {value}
      </dd>
    </div>
  );
  return (
    <section aria-label="Month plan" data-testid="plan" className={`${SLOT} ${className}`}>
      <Label>{monthLabel(month)} plan</Label>
      {!plan.hasIncome ? (
        <p className="text-sm text-bf-ink/60">
          <Link href="/money/settings" className="text-gold">
            Add your monthly income
          </Link>{" "}
          to see how much you can save each month.
        </p>
      ) : (
        <>
          <dl className="divide-y divide-bf-line/60">
            {row("Income", inr(plan.income), "plan-income")}
            {row("− Recurring expenses", inr(plan.recurringExpenses), "plan-recurring")}
            {row("= Can save", inr(plan.canSave), "plan-can-save", "font-bold text-gold")}
            {row("SIPs / PPF", inr(plan.sips), "plan-sips")}
            {row("For big expenses", inr(Math.round(plan.forBigExpenses)), "plan-big")}
            {row("Left over", inr(Math.round(plan.leftOver)), "plan-left", plan.leftOver < 0 ? "font-bold text-rose-300" : "font-bold text-emerald-300")}
          </dl>
          {plan.leftOver < 0 && (
            <p role="alert" className="text-xs tabular-nums text-rose-300" data-testid="plan-short">
              {inr(Math.round(plan.shortBy))} short each month for your big expenses
            </p>
          )}
          <div className="mt-auto space-y-1.5">
            <div className="flex items-baseline justify-between text-xs tabular-nums text-bf-ink/60">
              <span>Saved so far in {monthLabel(month)}</span>
              <span data-testid="plan-saved" className={saved > plan.canSave && plan.canSave > 0 ? "text-emerald-300" : ""}>
                {plan.canSave > 0 ? `${inr(Math.round(saved))} of ${inr(plan.canSave)}` : inr(Math.round(saved))}
              </span>
            </div>
            {plan.canSave > 0 ? (
              <Meter value={Math.max(0, saved)} limit={plan.canSave} label="Saved so far of can save" warnOver={false} />
            ) : (
              <p className="text-xs text-bf-ink/60">Nothing to save after your recurring expenses.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// ---------------- Every month ----------------

type CardProps = {
  items: Recurring[];
  month: string;
  ticks: { id: string; state: "paid" | "unpaid"; updatedAt: number }[];
  txns: Txn[];
  holdings: Holding[];
  plan: { income?: number; expenses: BigExpense[] };
  onChanged: () => void;
  className?: string;
};

/** The recurring items for the month in two groups, each with its paid status. */
export function EveryMonthCard({ items, month, ticks, txns, holdings, plan, onChanged, className = "" }: CardProps) {
  const [sheet, setSheet] = useState<Recurring | "new" | null>(null);
  const list = recurringChecklist(items, month, ticks, txns);
  const tick = (id: string, state: "paid" | "unpaid" | "undo") => {
    if (state === "undo") {
      // Removing a hand tick is enough, unless a payment would then mark it paid again.
      const item = items.find((i) => i.id === id)!;
      const rest = ticks.filter((t) => t.id !== `${id}:${month}`);
      if (paidState(item, month, rest, txns, items).paid) setTick(id, month, "unpaid");
      else clearTick(id, month);
    } else setTick(id, month, state);
    onChanged();
  };
  const group = (title: string, g: { rows: RecurringRow[]; total: number }) =>
    g.rows.length > 0 && (
      <div>
        <div className="flex items-baseline justify-between font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/55">
          <span>{title}</span>
          <span className="tabular-nums normal-case tracking-normal">{inr(g.total)}</span>
        </div>
        <ul className="divide-y divide-bf-line/60">
          {g.rows.map((r) => (
            <RecurringItem key={r.item.id} row={r} month={month} onEdit={() => setSheet(r.item)} onTick={tick} />
          ))}
        </ul>
      </div>
    );
  return (
    <section aria-label="Every month" data-testid="every-month" className={`${SLOT} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Every month</Label>
        <span className="flex items-center gap-2 text-xs tabular-nums text-bf-ink/60">
          {list.total > 0 && <span data-testid="paid-count">{list.paid} of {list.total} paid</span>}
          <button onClick={() => setSheet("new")} className="min-h-11 rounded-xl border border-bf-line px-3 text-[13px] text-gold">
            + Add
          </button>
        </span>
      </div>
      {list.total === 0 ? (
        <p className="text-sm text-bf-ink/60">Rent, EMIs, bills and SIPs you pay every month. Add them to see what is left to save.</p>
      ) : (
        <>
          {group("Expenses", list.expense)}
          {group("Goes to savings", list.saving)}
        </>
      )}
      {sheet && (
        <Sheet title={sheet === "new" ? "Add every-month item" : "Edit every-month item"} onClose={() => setSheet(null)}>
          <RecurringForm
            key={sheet === "new" ? "new" : sheet.id}
            item={sheet === "new" ? undefined : sheet}
            month={month}
            recurring={items}
            holdings={holdings}
            plan={plan}
            onSaved={() => {
              setSheet(null);
              onChanged();
            }}
            onCancel={() => setSheet(null)}
          />
        </Sheet>
      )}
    </section>
  );
}

function RecurringItem({ row, month, onEdit, onTick }: { row: RecurringRow; month: string; onEdit: () => void; onTick: (id: string, state: "paid" | "unpaid" | "undo") => void }) {
  const { item, state } = row;
  const matched = state.by === "match" && state.actual !== undefined;
  return (
    <li className="flex items-center gap-2.5 py-2.5 text-sm" data-testid="recurring-row">
      <button onClick={onEdit} aria-label={`Edit ${item.name}`} className="min-h-11 min-w-0 flex-1 text-left">
        <span className="block">{item.name}</span>
        <span className={`mt-0.5 block text-xs tabular-nums ${state.paid ? "text-emerald-300" : "text-bf-ink/60"}`}>
          {state.paid ? "✓ paid" : `due ${row.day} ${monthLabel(month)}`}
          {matched && ` · matched from ${sourceLabel(state.txn!.source)}`}
        </span>
      </button>
      <span className="text-right tabular-nums">
        {matched ? (
          <>
            {inr(state.actual!)}
            <span className="block text-xs text-bf-ink/60">est. {inr(item.amount)}</span>
          </>
        ) : (
          inr(item.amount)
        )}
      </span>
      {state.paid ? (
        <button onClick={() => onTick(item.id, state.by === "match" ? "unpaid" : "undo")} aria-label={`Undo ${item.name} paid`} className="min-h-11 rounded-xl border border-bf-line px-3 text-[13px] text-bf-ink/80">
          Undo
        </button>
      ) : (
        <button onClick={() => onTick(item.id, "paid")} aria-label={`Mark ${item.name} paid`} className="min-h-11 rounded-xl border border-emerald-300/45 px-3 text-[13px] text-emerald-300">
          Paid ✓
        </button>
      )}
    </li>
  );
}

// ---------------- Form ----------------

type FormProps = {
  item?: Recurring;
  month: string;
  recurring: Recurring[];
  holdings: Holding[];
  plan: { income?: number; expenses: BigExpense[] };
  onSaved: () => void;
  onCancel?: () => void;
};

const field = (label: string, node: ReactNode) => (
  <label className="block text-xs text-bf-ink/60">
    {label}
    <span className="mt-1 block text-sm text-bf-ink">{node}</span>
  </label>
);

/** Add an every-month item, or edit one (with Delete). Saved on the button, never on a keystroke. */
export function RecurringForm({ item, month, recurring, holdings, plan, onSaved, onCancel }: FormProps) {
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item ? formatAmount(item.amount) : "");
  const [day, setDay] = useState(String(item?.day ?? 1));
  const [kind, setKind] = useState<Recurring["kind"]>(item?.kind ?? "expense");
  const [category, setCategory] = useState<CategoryId>(item?.category ?? CATEGORIES[CATEGORIES.length - 1].id);
  const [holdingId, setHoldingId] = useState(item?.holdingId ?? "");
  const [end, setEnd] = useState(item?.endMonth ?? "");
  const [match, setMatch] = useState(item?.match ?? "");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const value = parseAmount(amount);
  const dayNo = Number(day);
  const startMonth = item?.startMonth ?? month;

  const draft = (): Recurring | null =>
    value && Number.isInteger(dayNo) && dayNo >= 1 && dayNo <= 31
      ? {
          id: item?.id ?? "draft",
          name: name.trim() || "New item",
          amount: value,
          day: dayNo,
          kind,
          startMonth,
          updatedAt: 0,
        }
      : null;
  const d = draft();
  const preview = d && plan.income !== undefined ? leftOverWith({ income: plan.income, recurring, expenses: plan.expenses, month }, d) : null;

  const submit = () => {
    if (!name.trim()) return setError("Give the item a name.");
    if (!value) return setError("Enter the estimated amount.");
    if (!Number.isInteger(dayNo) || dayNo < 1 || dayNo > 31) return setError("Pick a day from 1 to 31.");
    if (end && !MONTH.test(end)) return setError("Enter a month like 2027-03.");
    if (end && end < startMonth) return setError("The last month can't be before the first.");
    saveRecurring({
      ...(item && { id: item.id }),
      name: name.trim(),
      amount: value,
      day: dayNo,
      kind,
      ...(kind === "expense" ? { category } : holdingId ? { holdingId } : {}),
      ...(match.trim() && { match: match.trim() }),
      startMonth,
      ...(end && { endMonth: end }),
    });
    setError("");
    if (!item) {
      setName("");
      setAmount("");
      setDay("1");
      setEnd("");
      setMatch("");
    }
    onSaved();
  };

  return (
    <section aria-label={item ? `Edit ${item.name}` : "Add an every-month item"} className="space-y-3">
      <div role="group" aria-label="Kind" className="grid grid-cols-2 rounded-xl border border-bf-line/60 bg-bf-bg p-1 text-[13px]">
        {(["expense", "saving"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-11 rounded-lg ${kind === k ? "bg-gold/15 font-semibold text-gold" : "text-bf-ink/65"}`}
          >
            {k === "expense" ? "Expense" : "Goes to savings"}
          </button>
        ))}
      </div>
      {field("Name", <input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} className={`${FIELD} w-full`} placeholder="e.g. Rent" />)}
      <div className="grid grid-cols-2 gap-2.5">
        {field("Estimated amount (₹)", <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} />)}
        {field("Day of month", <input type="number" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} />)}
      </div>
      {kind === "expense"
        ? field(
            "Spending category",
            <select value={category} onChange={(e) => setCategory(e.target.value as CategoryId)} className={`${FIELD} w-full`}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )
        : field(
            "Goes into",
            <select value={holdingId} onChange={(e) => setHoldingId(e.target.value)} className={`${FIELD} w-full`}>
              <option value="">No holding</option>
              {holdings
                .filter((h) => !h.archivedMonth || h.id === holdingId)
                .map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
            </select>
          )}
      <div className="grid grid-cols-2 gap-2.5">
        {field("Last month (optional)", <input type="month" value={end} onChange={(e) => setEnd(e.target.value)} className={`${FIELD} w-full`} />)}
        {field("Payee text to match", <input value={match} maxLength={MAX_NAME} onChange={(e) => setMatch(e.target.value)} placeholder={name.trim() || "defaults to the name"} className={`${FIELD} w-full`} />)}
      </div>
      {preview !== null && (
        <p className={`text-xs tabular-nums ${preview < 0 ? "text-rose-300" : "text-bf-ink/60"}`} data-testid="left-over-hint">
          Left over {item ? "becomes" : "drops to"} {inr(Math.round(preview))}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <button onClick={submit} className="min-h-11 w-full rounded-xl bg-gold px-4 py-2 text-sm font-bold text-bf-ontag">
        {item ? "Save" : "Add"}
      </button>
      {item && !confirming && (
        <div className="flex gap-2">
          <button onClick={onCancel} className="min-h-11 flex-1 rounded-xl border border-bf-line px-4 text-sm text-bf-ink/80">
            Cancel
          </button>
          <button onClick={() => setConfirming(true)} className="min-h-11 flex-1 rounded-xl border border-red-400/40 px-4 text-sm text-red-300">
            Delete…
          </button>
        </div>
      )}
      {item && confirming && (
        <div className="space-y-2 rounded-2xl border border-red-400/40 p-3 text-sm">
          <p>Delete {item.name}? This can&apos;t be undone.</p>
          <div className="flex gap-2">
            <button
              onClick={() => {
                deleteRecurring(item.id);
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
