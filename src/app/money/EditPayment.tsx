"use client";

import { useState } from "react";
import { ME, addAlias, deleteTxn, isTheirs, loadSettings, putValues, setRule, unnamed, updateTxn, type CategoryId, type Person, type Txn } from "@/lib/money/money";
import { homeKey, whoOf } from "@/lib/money/moneyPlan";
import { parseAmount } from "./savings/amount";
import { Btn, Chips, Confirm, Field, Muted, Switch, TONE } from "./ui";
import { clock, inr, monthName, weekday } from "./format";
import { WhoFor, amountOf, categoryName, editable, howPaid, incoming, nameOf, titleOf, toneOf } from "./words";
import { WHATS, asKind, forWhom, whatOf } from "./kinds";

const FIRST: CategoryId[] = ["food", "groceries", "shopping"];
const ALL: CategoryId[] = ["food", "groceries", "shopping", "transport", "health", "entertainment", "bills", "personal", "education", "family", "other"];

// Change what a payment was. What a statement says (amount, date, name) stays; one you typed can be corrected too.
export function EditPayment({ txn, people, today, onDone }: { txn: Txn; people: Person[]; today: string; onDone: () => void }) {
  const typed = editable(txn);
  const theirs = isTheirs(txn); // from a member's own statement: looked at, never counted
  const named = !unnamed(txn);
  const [category, setCategory] = useState(txn.category);
  const [more, setMore] = useState(false);
  const [what, setWhat] = useState(whatOf(txn));
  const [picked, setPicked] = useState<string | null>(null);
  const [oneOff, setOneOff] = useState(!!txn.oneOff);
  const [settings] = useState(loadSettings);
  const [note, setNote] = useState(txn.note ?? "");
  const [again, setAgain] = useState(!typed);
  const [amount, setAmount] = useState(String(txn.amount));
  const [date, setDate] = useState(txn.date);
  const [payee, setPayee] = useState(typed && unnamed(txn) ? "" : txn.payee);

  const money = typed ? parseAmount(amount) : txn.amount;
  const ready = !!money && (!!payee.trim() || !named);
  const spending = what === "spend" || what === "refund";
  const who = picked ?? whoOf({ settings }, { ...txn, category });
  const shown = more ? ALL : FIRST.includes(category) ? FIRST : [category, ...FIRST.slice(0, 2)];
  const teach = txn.source !== "cash" && !txn.unknown && named;

  const save = () => {
    const fields = theirs ? asKind(what, txn.dir ?? (incoming(txn) ? "in" : "out")) : forWhom(who, what, category, txn.dir ?? (incoming(txn) ? "in" : "out"));
    const sent = fields.kind === "settlement";
    // Nobody said for whom, and still nobody does: the category goes on deciding.
    const silent = picked === null && txn.personId === ME && txn.home === undefined && !txn.member && txn.kind !== "settlement" && !sent;
    if (teach && again) {
      if (sent) addAlias(who, payee);
      else setRule(payee, category, what === "saved" ? { kind: "transfer", saved: true } : what === "transfer" ? { kind: "transfer" } : {});
      if (spending && picked !== null && !sent) putValues([{ key: homeKey(payee), value: picked === ME ? 0 : 1 }]);
    }
    updateTxn(txn, {
      ...fields,
      ...(silent && { home: undefined }),
      category,
      oneOff: oneOff && spending ? true : undefined,
      ...(category !== txn.category && !typed && { sorted: true as const }), // picked by hand: don't ask about it again
      note: note.trim() || undefined,
      ...(typed && { amount: money!, payee: payee.trim() || (named ? txn.payee : txn.source === "cash" ? "Cash" : "Payment"), ...(date !== txn.date && { date, time: undefined }) }),
    });
    onDone();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 rounded-2xl bg-bf-s2 p-3">
        <div className="min-w-0">
          <div className="break-words text-lg font-bold">{titleOf(txn)}</div>
          <div className="text-sm text-bf-muted">{[weekday(txn.date), txn.time && clock(txn.time), howPaid(txn)].filter(Boolean).join(", ")}</div>
        </div>
        <div className={`shrink-0 text-xl font-extrabold tabular-nums ${TONE[toneOf(txn)]}`}>{amountOf(txn)}</div>
      </div>

      {typed && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Amount" inputMode="decimal" value={amount} onChange={setAmount} error={money ? undefined : "Type an amount"} />
          <Field label="Date" type="date" max={today} value={date} onChange={(v) => setDate(v || txn.date)} />
          <div className="col-span-2">
            <Field label="Paid to" value={payee} maxLength={120} onChange={setPayee} />
          </div>
        </div>
      )}

      {theirs && <Muted>This came from {nameOf(people, txn.personId)}’s own statement, so it isn’t counted: what you send them is.</Muted>}
      {spending && !theirs && (
        <div className="space-y-2.5">
          <h3 className="text-base font-extrabold">Who it was for</h3>
          <WhoFor people={people} value={who} onChange={setPicked} />
        </div>
      )}

      <div className="space-y-2.5">
        <h3 className="text-base font-extrabold">Category</h3>
        <Chips label="Category" value={category} onChange={setCategory} options={shown.map((id) => ({ id, label: categoryName(id) }))} />
        {!more && <Btn onClick={() => setMore(true)}>More</Btn>}
      </div>

      <div className="space-y-2.5">
        <h3 className="text-base font-extrabold">What it was</h3>
        <Chips label="What it was" value={what} onChange={setWhat} options={WHATS} />
        {teach && <Switch label="Do the same next time" note={`Remembers category and type for ${txn.payee}`} on={again} onChange={setAgain} />}
      </div>

      {spending && <Switch label="One-off" note={`Counts in ${monthName(txn.date.slice(0, 7))}, but leaves “usual” alone`} on={oneOff} onChange={setOneOff} />}
      <Field label="Note" value={note} maxLength={300} onChange={setNote} />
      <Btn look="main" wide disabled={!ready} onClick={save}>Save</Btn>
      <Confirm question={`Delete this ${inr(txn.amount)} payment?${typed ? "" : " Importing the same statement again would bring it back."}`} yes="Delete it" onYes={() => { deleteTxn(txn); onDone(); }}>Delete</Confirm>
    </div>
  );
}
