"use client";

import { useState } from "react";
import { ME, addAlias, deleteTxn, loadSettings, normalizeName, putValues, setRule, updateTxn, type CategoryId, type Person, type Txn } from "@/lib/money/money";
import { homeKey, homeOf } from "@/lib/money/moneyPlan";
import { parseAmount } from "./savings/amount";
import { Btn, Chips, Confirm, Field, Switch, TONE } from "./ui";
import { clock, inr, monthName, weekday } from "./format";
import { WhoFor, amountOf, categoryName, editable, firstName, howPaid, incoming, toneOf } from "./words";
import { WHATS, asKind, whatOf } from "./kinds";

const FIRST: CategoryId[] = ["food", "groceries", "shopping"];
const ALL: CategoryId[] = ["food", "groceries", "shopping", "transport", "health", "entertainment", "bills", "personal", "education", "family", "other"];

// Change what a payment was. What a statement says (amount, date, name) stays; one you typed can be corrected too.
export function EditPayment({ txn, people, today, onDone }: { txn: Txn; people: Person[]; today: string; onDone: () => void }) {
  const family = people.filter((p) => p.id !== ME);
  const typed = editable(txn);
  const [category, setCategory] = useState(txn.category);
  const [more, setMore] = useState(false);
  const [what, setWhat] = useState(whatOf(txn));
  const [whose, setWhose] = useState(txn.personId);
  const [oneOff, setOneOff] = useState(!!txn.oneOff);
  const [forHome, setForHome] = useState(txn.home);
  const [settings] = useState(loadSettings);
  const [note, setNote] = useState(txn.note ?? "");
  const [again, setAgain] = useState(!typed);
  const [amount, setAmount] = useState(String(txn.amount));
  const [date, setDate] = useState(txn.date);
  const [payee, setPayee] = useState(txn.payee);

  const settling = what === "settlement";
  const to = settling && whose === ME ? (family[0]?.id ?? ME) : whose;
  const money = typed ? parseAmount(amount) : txn.amount;
  const ready = !!money && !!payee.trim() && !(settling && to === ME);
  const spending = what === "spend" || what === "refund";
  const home = homeOf({ settings }, { home: forHome, payee: txn.payee, personId: whose, category });
  const shown = more ? ALL : FIRST.includes(category) ? FIRST : [category, ...FIRST.slice(0, 2)];
  const teach = txn.source !== "cash" && !txn.unknown && normalizeName(txn.payee) !== "";

  const save = () => {
    const kept = settling ? "family" : category;
    if (teach && again) {
      if (settling) addAlias(to, payee);
      else setRule(payee, kept, what === "saved" ? { kind: "transfer", saved: true } : what === "transfer" ? { kind: "transfer" } : {});
      if (spending && forHome !== undefined && forHome !== txn.home) putValues([{ key: homeKey(payee), value: forHome ? 1 : 0 }]);
    }
    updateTxn(txn, {
      ...asKind(what, txn.dir ?? (incoming(txn) ? "in" : "out")),
      category: kept,
      personId: to,
      oneOff: oneOff && spending ? true : undefined,
      home: spending ? forHome : undefined,
      ...(category !== txn.category && !typed && { sorted: true as const }), // picked by hand: don't ask about it again
      note: note.trim() || undefined,
      ...(!settling && { owedAfter: undefined }),
      ...(typed && { amount: money!, payee: payee.trim(), ...(date !== txn.date && { date, time: undefined }) }),
    });
    onDone();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3 rounded-xl bg-bf-s2 p-3">
        <div className="min-w-0">
          <div className="break-words text-lg font-bold">{txn.payee}</div>
          <div className="text-sm text-bf-muted">{[weekday(txn.date), txn.time && clock(txn.time), howPaid(txn)].filter(Boolean).join(", ")}</div>
        </div>
        <div className={`shrink-0 text-xl font-black tabular-nums ${TONE[toneOf(txn)]}`}>{amountOf(txn)}</div>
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

      {spending && <WhoFor home={home} onChange={setForHome} />}

      {!settling && (
        <div className="space-y-2.5">
          <h3 className="text-base font-extrabold">Category</h3>
          <Chips label="Category" value={category} onChange={setCategory} options={shown.map((id) => ({ id, label: categoryName(id) }))} />
          {!more && <Btn onClick={() => setMore(true)}>More</Btn>}
        </div>
      )}

      <div className="space-y-2.5">
        <h3 className="text-base font-extrabold">What it was</h3>
        <Chips label="What it was" value={what} onChange={setWhat} options={family.length ? WHATS : WHATS.filter((w) => w.id !== "settlement")} />
        {teach && <Switch label="Do the same next time" note={settling ? `Remembers who “${txn.payee}” is` : `Remembers category and type for ${txn.payee}`} on={again} onChange={setAgain} />}
      </div>

      {family.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="text-base font-extrabold">{settling ? "Paid to" : "Paid by"}</h3>
          <Chips label={settling ? "Paid to" : "Paid by"} value={to} onChange={setWhose} options={(settling ? family : people).map((p) => ({ id: p.id, label: firstName(p) }))} />
        </div>
      )}
      {spending && <Switch label="One-off" note={`Counts in ${monthName(txn.date.slice(0, 7))}, but leaves “usual” alone`} on={oneOff} onChange={setOneOff} />}
      <Field label="Note" value={note} maxLength={300} onChange={setNote} />
      <Btn look="main" wide disabled={!ready} onClick={save}>Save</Btn>
      <Confirm question={`Delete this ${inr(txn.amount)} payment?${typed ? "" : " Importing the same statement again would bring it back."}`} yes="Delete it" onYes={() => { deleteTxn(txn); onDone(); }}>Delete</Confirm>
    </div>
  );
}
