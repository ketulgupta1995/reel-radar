"use client";

import { useState } from "react";
import { valueOf } from "@/lib/money/money";
import { keptRows, period, type MoneyData } from "@/lib/money/moneyNow";
import { MAX_NAME } from "@/lib/money/savingsLimits";
import { deleteExpense, saveExpense, type BigExpense } from "@/lib/money/savings";
import { monthlyPlan, saveEachMonth, shiftMonth } from "@/lib/money/savingsMath";
import { Btn, Chips, Confirm, Field } from "../ui";
import { monthName, monthYear, rs } from "../format";
import { formatAmount, parseAmount } from "./amount";

const DUE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const dueName = (due: string, today: string) => (due.slice(0, 4) === today.slice(0, 4) || due <= shiftMonth(today.slice(0, 7), 11) ? monthName(due) : monthYear(due));

// Add a big expense, or change one. Saved on the button, never while typing.
export function ExpenseForm({ data, expense, onSaved }: { data: MoneyData; expense?: BigExpense; onSaved: () => void }) {
  const { payMonth } = period(data);
  const now = Math.round(keptRows(data).find((e) => e.id === expense?.id)?.keptNow ?? 0);
  const [name, setName] = useState(expense?.name ?? "");
  const [amount, setAmount] = useState(expense ? formatAmount(expense.amount) : "");
  const [due, setDue] = useState(expense?.due ?? shiftMonth(data.today.slice(0, 7), 4));
  const [often, setOften] = useState<"once" | "yearly">(expense?.yearly ? "yearly" : "once");
  const [kept, setKept] = useState(formatAmount(now));
  const [error, setError] = useState("");

  const value = parseAmount(amount);
  const have = kept.trim() ? parseAmount(kept) : 0;
  const same = expense && have === now; // kept as it was: the share each salary adds goes on from where it began
  const draft: BigExpense | null = value && have !== null && DUE.test(due)
    ? { ...expense, id: expense?.id ?? "draft", name: name.trim(), amount: value, due, yearly: often === "yearly", ...(same ? {} : { kept: Math.min(have, value), keptMonth: payMonth }), updatedAt: 0 }
    : null;
  const income = valueOf(data.settings, "income");
  const left = draft && income !== undefined ? monthlyPlan({ income, recurring: data.savings.recurring, expenses: [...data.savings.expenses.filter((e) => e.id !== draft.id), draft], month: payMonth }).leftOver : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Say what it’s for.");
    if (!value) return setError("Type the amount, like 24,000.");
    if (!DUE.test(due)) return setError("Pick the month you need it, like 2027-04.");
    if (have === null) return setError("Type what you’ve kept already, or leave it blank.");
    const { id, updatedAt: _at, ...rest } = draft!; // eslint-disable-line @typescript-eslint/no-unused-vars
    saveExpense(expense ? { ...rest, id } : rest);
    if (!expense) {
      setName("");
      setAmount("");
      setKept("0");
    }
    setError("");
    onSaved();
  };

  return (
    <form onSubmit={submit} aria-label={expense ? `Change ${expense.name}` : "Add a big expense"} className="space-y-3.5">
      <Field label="What for" value={name} maxLength={MAX_NAME} placeholder="Sofa" onChange={setName} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount" inputMode="decimal" value={amount} onChange={setAmount} />
        <Field label="Needed by" type="month" value={due} onChange={setDue} />
      </div>
      <Chips label="How often" value={often} onChange={setOften} options={[{ id: "once", label: "Once" }, { id: "yearly", label: "Every year" }]} />
      <Field label="Kept already" inputMode="decimal" value={kept} onChange={setKept} />
      {draft && <p className="text-sm text-bf-muted">That’s {rs(saveEachMonth(draft, payMonth))} a month until {dueName(due, data.today)}.{left !== null && ` Daily spending ${left < 0 ? `would be ${rs(-left)} short` : `would ${expense ? "be" : "drop to"} ${rs(left)}`}.`}</p>}
      {error && <p role="alert" className="text-sm text-bf-late">{error}</p>}
      <Btn look="main" wide type="submit">{expense ? "Save" : "Add"}</Btn>
      {expense && <Confirm question={`Delete ${expense.name}? What was kept for it is free to spend again.`} yes="Delete it" onYes={() => { deleteExpense(expense.id); onSaved(); }}>Delete</Confirm>}
    </form>
  );
}
