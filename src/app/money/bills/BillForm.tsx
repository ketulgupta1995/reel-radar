"use client";

import { useState } from "react";
import { valueOf, type CategoryId } from "@/lib/money/money";
import { usualBy, type MoneyData } from "@/lib/money/moneyNow";
import { MAX_NAME } from "@/lib/money/savingsLimits";
import { deleteRecurring, saveRecurring, type Recurring } from "@/lib/money/savings";
import { leftOverWith, monthOf } from "@/lib/money/savingsMath";
import { formatAmount, parseAmount } from "../savings/amount";
import { Btn, Chips, Confirm, Field, SelectField } from "../ui";
import { rs } from "../format";
import { categoryName } from "../words";

const FIRST: CategoryId[] = ["bills", "family", "other"];
const REST: CategoryId[] = ["food", "groceries", "shopping", "transport", "health", "entertainment", "personal", "education"];

export type BillStart = Partial<Pick<Recurring, "name" | "amount" | "day" | "match" | "category" | "startMonth">>;

// Add a bill or SIP, or change one. `start` fills it in from payments already here ("Is this a bill?").
export function BillForm({ item, start, data, onSaved }: { item?: Recurring; start?: BillStart; data: MoneyData; onSaved: () => void }) {
  const from = item ?? start;
  const month = monthOf(data.today);
  const [kind, setKind] = useState<Recurring["kind"]>(item?.kind ?? "expense");
  const [name, setName] = useState(from?.name ?? "");
  const [amount, setAmount] = useState(from?.amount ? formatAmount(from.amount) : "");
  const [day, setDay] = useState(String(from?.day ?? 1));
  const [category, setCategory] = useState<CategoryId>(from?.category ?? "bills");
  const [more, setMore] = useState(!FIRST.includes(from?.category ?? "bills"));
  const [holdingId, setHoldingId] = useState(item?.holdingId ?? "");
  const [match, setMatch] = useState(from?.match ?? "");
  const [first, setFirst] = useState(from?.startMonth ?? month);
  const [last, setLast] = useState(item?.endMonth ?? "");
  const [error, setError] = useState("");

  const value = parseAmount(amount);
  const dayNo = Number(day);
  const goodDay = Number.isInteger(dayNo) && dayNo >= 1 && dayNo <= 31;
  const income = valueOf(data.settings, "income");
  const left = value && goodDay && income !== undefined ? leftOverWith({ income, recurring: data.savings.recurring, expenses: data.savings.expenses, month }, { id: item?.id ?? "draft", name, amount: value, day: dayNo, kind, startMonth: first || month, ...(last && { endMonth: last }), updatedAt: 0 }) : null;
  const usual = left !== null ? usualBy(data, month, 31) : null;
  const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give it a name.");
    if (!value) return setError("Type the amount, like 22,000.");
    if (!goodDay) return setError("The day is a number from 1 to 31.");
    if (!MONTH.test(first)) return setError("Pick the first month, like 2026-04.");
    if (last && !MONTH.test(last)) return setError("The last month looks like 2027-03, or leave it blank.");
    if (last && last < first) return setError("The last month can’t be before the first.");
    saveRecurring({ ...(item && { id: item.id }), name: name.trim(), amount: value, day: dayNo, kind, ...(kind === "expense" ? { category } : holdingId ? { holdingId } : {}), ...(match.trim() && { match: match.trim() }), startMonth: first, ...(last && { endMonth: last }) });
    onSaved();
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Chips label="Kind" value={kind} onChange={setKind} options={[{ id: "expense", label: "Bill" }, { id: "saving", label: "Goes to savings" }]} />
      <Field label="Name" value={name} maxLength={MAX_NAME} placeholder={kind === "expense" ? "Rent" : "Index fund SIP"} onChange={setName} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="Amount" inputMode="decimal" value={amount} onChange={setAmount} note="About, if it varies" />
        <Field label="Day of the month" inputMode="numeric" value={day} onChange={setDay} />
      </div>
      {kind === "expense" ? (
        <div className="space-y-2.5">
          <h3 className="text-base font-extrabold">Category</h3>
          <Chips label="Category" value={category} onChange={setCategory} options={[...FIRST, ...(more ? REST : [])].map((id) => ({ id, label: categoryName(id) }))} />
          {!more && <Btn onClick={() => setMore(true)}>More</Btn>}
        </div>
      ) : (
        <SelectField label="Goes into" value={holdingId} onChange={setHoldingId}>
          <option value="">Not linked to an account</option>
          {data.savings.holdings.filter((h) => (!h.archivedMonth && !h.spend) || h.id === holdingId).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </SelectField>
      )}
      <Field label="Name in statements" value={match} maxLength={MAX_NAME} placeholder={name.trim()} onChange={setMatch} note="So the payment ticks this by itself. Blank uses the name above" />
      <div className="grid grid-cols-2 gap-2">
        <Field label="First month" type="month" value={first} onChange={setFirst} />
        <Field label="Last month" type="month" value={last} onChange={setLast} note="Blank: no end" />
      </div>
      {left !== null && (
        <div className="rounded-2xl bg-bf-s2 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15px]">Left for daily spending</span>
            <b className={`text-lg tabular-nums ${left < 0 ? "text-bf-late" : "text-gold"}`}>{left < 0 ? `${rs(-left)} short` : rs(left)}</b>
          </div>
          {usual && <p className="text-[13px] text-bf-muted">You usually spend about {rs(usual.full)} a month.</p>}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-bf-late">{error}</p>}
      <Btn look="main" wide type="submit">{item ? "Save" : "Add"}</Btn>
      {item && <Confirm question={`Delete ${item.name}? Payments stay; past months just stop showing it as a bill. To end it instead, set its last month.`} yes="Delete it" onYes={() => { deleteRecurring(item.id); onSaved(); }}>Delete</Confirm>}
    </form>
  );
}
