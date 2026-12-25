"use client";

import { useState } from "react";
import { CATEGORIES, addTxn, isImported, peopleOf, type CategoryId, type Person, type Txn } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import { FAMILY } from "@/lib/money/moneyPlan";
import { effect } from "./AddPayment";
import { parseAmount } from "./savings/amount";
import { MoneyIcon } from "./MoneyIcon";
import { Sheet } from "./Sheet";
import { Btn, INPUT, Pick } from "./ui";
import { useLaptop } from "./useMoney";
import { forWhom } from "./kinds";
import { day, inr, nearDay } from "./format";
import { APP, categoryName, nameOf, whoOptions } from "./words";

type Line = { id: number; amount: string; category: CategoryId | ""; who: string; date: string; name: string; open: boolean };
type Source = Exclude<Txn["source"], "manual">;

// What was typed and not saved, until the tab closes: a tap beside the form shouldn't lose five payments.
let draft: Line[] | null = null;

const amountIn = (l: Line) => parseAmount(l.amount) ?? 0;
const blank = (l: Line) => !l.amount.trim() && !l.name.trim();
const wrong = (l: Line) => (blank(l) ? "" : !amountIn(l) ? "Type an amount, like 640." : !l.category ? "Pick a category." : "");

// Several payments at once: an amount, a category and whom it was for. A phone gets a small card for each, a laptop a row.
export function AddSeveral({ data, onOne, onSaved, onClose }: { data: MoneyData; onOne: () => void; onSaved: () => void; onClose: () => void }) {
  const laptop = useLaptop();
  const people = peopleOf(data.settings);
  const line = (id: number, date = data.today): Line => ({ id, amount: "", category: "", who: FAMILY, date, name: "", open: false });
  const [lines, setLinesNow] = useState<Line[]>(() => draft ?? [line(1)]);
  const [source, setSource] = useState<Source>(() => lastSource(data));
  const [tried, setTried] = useState(false);
  const setLines = (next: Line[]) => {
    draft = next.every(blank) ? null : next;
    setLinesNow(next);
  };
  const put = (id: number, changes: Partial<Line>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...changes } : l)));
  const more = () => setLines([...lines, line(Math.max(0, ...lines.map((l) => l.id)) + 1, lines.at(-1)?.date)]);

  const full = lines.filter((l) => !blank(l));
  const total = Math.round(full.reduce((n, l) => n + amountIn(l), 0) * 100) / 100;
  const save = () => {
    setTried(true);
    if (!full.length || full.some(wrong)) return;
    for (const l of full) {
      const category = l.category as CategoryId;
      const fields = forWhom(l.who, "spend", category);
      const payee = l.name.trim() || (fields.kind === "settlement" ? nameOf(people, l.who) : source === "cash" ? "Cash" : "Payment");
      addTxn({ date: l.date, amount: amountIn(l), payee, category, ...fields, source });
    }
    draft = null;
    onSaved();
    onClose();
  };

  const saveButton = <Btn look="main" wide disabled={!total} onClick={save}>{total ? `Save ${full.length} payment${full.length === 1 ? "" : "s"}, ${inr(total)}` : "Type an amount"}</Btn>;
  const leaves = <p role="status" className="min-h-[20px] text-sm text-bf-muted">{effect(data, total, "spend")}</p>;
  const paidWith = (
    <Pick label="Paid with" icon="cash" value={source} shown={source === "cash" ? "Paid with cash" : `Paid with ${APP[source]}`} onPick={(v) => setSource(v as Source)}>
      <option value="gpay">Google Pay</option>
      <option value="paytm">Paytm</option>
      <option value="cash">Cash</option>
    </Pick>
  );
  return (
    <Sheet
      title="Add payments"
      wide={laptop}
      onClose={onClose}
      footer={laptop ? <div className="flex items-center gap-4"><div className="mr-auto">{leaves}</div><div className="w-[300px]">{saveButton}</div></div> : <div className="space-y-2">{leaves}{saveButton}</div>}
    >
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (lines.every((l) => !blank(l))) more(); }}>
        {laptop && <div aria-hidden className={`${GRID} px-px text-[13px] text-bf-muted`}><span>Amount</span><span>Category</span><span>Who it was for</span><span>Day</span><span>Name or note, if you want one</span></div>}
        <ul className={laptop ? "space-y-2.5" : "space-y-3"}>
          {lines.map((l, i) => <OneLine key={l.id} l={l} n={i + 1} people={people} today={data.today} laptop={laptop} error={tried ? wrong(l) : ""} onChange={(c) => put(l.id, c)} onRemove={lines.length > 1 ? () => setLines(lines.filter((x) => x.id !== l.id)) : undefined} />)}
        </ul>
        <div className="grid grid-cols-1 gap-2 lg:flex lg:justify-between">
          <Btn onClick={more}><MoneyIcon name="plus" size={18} /> Another payment</Btn>
          {paidWith}
          <Btn onClick={onOne}>Use the keypad</Btn>
        </div>
        <button type="submit" className="hidden" tabIndex={-1} aria-hidden />
      </form>
    </Sheet>
  );
}

// What your last typed payment was paid with; most are Google Pay.
function lastSource({ txns }: MoneyData): Source {
  const last = txns.filter((t) => !isImported(t) && t.source !== "manual" && !t.unknown).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  return (last?.source as Source | undefined) ?? "gpay";
}

const GRID = "grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)_44px] items-center gap-2";
function OneLine({ l, n, people, today, laptop, error, onChange, onRemove }: { l: Line; n: number; people: Person[]; today: string; laptop: boolean; error: string; onChange: (c: Partial<Line>) => void; onRemove?: () => void }) {
  const amount = <input autoFocus aria-label="Amount" aria-invalid={!!error && !amountIn(l)} inputMode="decimal" autoComplete="off" placeholder="₹ Amount" value={l.amount} onChange={(e) => onChange({ amount: e.target.value })} className={`${INPUT} !text-xl !font-black tabular-nums placeholder:!text-base`} />;
  const category = (
    <Pick label="Category" icon={l.category || undefined} value={l.category} shown={l.category ? categoryName(l.category) : "Category"} onPick={(v) => onChange({ category: v as CategoryId | "" })}>
      <option value="">Category</option>
      {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{categoryName(c.id)}</option>)}
    </Pick>
  );
  const options = whoOptions(people);
  const who = (
    <Pick label="Who it was for" value={l.who} shown={options.find((o) => o.id === l.who)?.label} onPick={(v) => onChange({ who: v })}>
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </Pick>
  );
  const near = nearDay(l.date, today);
  const date = <Pick label="Day" date max={today} value={l.date} shown={near.includes(" ") ? day(l.date) : near} onPick={(v) => onChange({ date: v && v <= today ? v : today })} />;
  const name = <input aria-label="Name or note" placeholder="Name or note" maxLength={120} value={l.name} onChange={(e) => onChange({ name: e.target.value })} className={`${INPUT} !font-semibold`} />;
  const remove = onRemove ? <button type="button" onClick={onRemove} aria-label={`Remove payment ${n}`} className="flex h-11 w-11 items-center justify-center rounded-xl text-bf-muted hover:text-gold"><MoneyIcon name="close" size={18} /></button> : null;
  const note = error && <p role="alert" className="text-[13px] text-bf-late">{error}</p>;
  if (laptop) return <li aria-label={`Payment ${n}`} className="space-y-1.5"><div className={GRID}>{amount}{category}{who}{date}{name}{remove}</div>{note}</li>;
  return (
    <li aria-label={`Payment ${n}`} className="space-y-2 rounded-2xl border border-bf-line p-3">
      <div className="flex gap-2">{amount}{remove}</div>
      <div className="grid grid-cols-2 gap-2">
        {category}
        {who}
        {date}
        {l.open || l.name ? name : <button type="button" onClick={() => onChange({ open: true })} className="min-h-[44px] text-sm font-bold text-bf-muted hover:text-gold">Name or note</button>}
      </div>
      {note}
    </li>
  );
}
