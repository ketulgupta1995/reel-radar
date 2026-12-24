"use client";

import { useEffect, useState } from "react";
import { ME, addAlias, addTxn, categorize, peopleOf, type CategoryId, type Txn } from "@/lib/money";
import { freeToSpend, roughFree, type MoneyData } from "@/lib/moneyNow";
import { MoneyIcon } from "./MoneyIcon";
import { Sheet } from "./shared";
import { Btn, Chips, Field, Muted, Segments, TextLink } from "./ui";
import { day, inr, rs } from "./format";
import { CategoryTiles, firstName, nameOf } from "./words";
import { WHATS, asKind, type What } from "./kinds";

const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"];
const AMOUNT = /^\d{0,7}(\.\d{0,2})?$/;

// A number pad, a category and Save; or, on "Can I afford it?", only the answer. Digits typed on a keyboard work too.
// `start` fills it in for a payment found later: `time` puts it before the balance that showed it was missing.
export type Start = { amount?: number; date?: string; time?: string; what?: What; source?: "gpay" | "paytm" };
export function AddPayment({ data, start, onSaved, onClose }: { data: MoneyData; start?: Start; onSaved: () => void; onClose: () => void }) {
  const people = peopleOf(data.settings);
  const family = people.filter((p) => p.id !== ME);
  const [mode, setMode] = useState<"spent" | "think">("spent");
  const [digits, setDigits] = useState(start?.amount ? String(start.amount) : "");
  const [picked, setPicked] = useState<CategoryId | null>(null);
  const [all, setAll] = useState(false);
  const [source, setSource] = useState<Exclude<Txn["source"], "manual">>(start?.source ?? "cash");
  const [more, setMore] = useState(!!start);
  const [date, setDate] = useState(start?.date ?? data.today);
  const [whose, setWhose] = useState(ME);
  const [what, setWhat] = useState<What>(start?.what ?? "spend");
  const [payee, setPayee] = useState("");
  const [note, setNote] = useState("");

  const press = (key: string) => setDigits((d) => {
    const next = key === "back" ? d.slice(0, -1) : (d + key).replace(/^0+(?=\d)/, "");
    return AMOUNT.test(next) ? next : d;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, select, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[\d.]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const amount = Number(digits) || 0;
  const free = freeToSpend(data);
  const rough = free.known ? null : roughFree(data);
  const before = free.known ? free.free : (rough?.free ?? null);
  const thinking = mode === "think";
  const comesIn = !thinking && (what === "refund" || what === "income") && whose === ME;
  const left = before === null ? null : before + (comesIn ? amount : -amount);
  const days = free.period.days;
  const category = picked ?? (payee.trim() ? categorize(payee, data.settings.rules) : "food");
  const settling = what === "settlement";
  const to = settling && whose === ME ? (family[0]?.id ?? ME) : whose;
  const ready = amount > 0 && !(settling && to === ME);

  const save = () => {
    const name = payee.trim() || (settling ? nameOf(people, to) : source === "cash" ? "Cash" : "Payment");
    if (settling && payee.trim()) addAlias(to, payee);
    addTxn({ date, amount, payee: name, category: settling ? "family" : category, ...asKind(what), personId: to, source, ...(start?.time && date === start.date && { time: start.time }), ...(note.trim() && { note: note.trim() }) });
    onSaved();
    onClose();
  };

  return (
    <Sheet title="Add a payment" onClose={onClose}>
      <div className="space-y-4">
        <Segments label="What this is" value={mode} onChange={setMode} options={[{ id: "spent", label: "I spent it" }, { id: "think", label: "Can I afford it?" }]} />
        <p aria-live="polite" aria-label="Amount" className="py-1 text-center text-[52px] font-black leading-none tracking-tight tabular-nums [font-stretch:112%]">
          ₹{(digits.split(".")[0] ? Number(digits.split(".")[0]) : 0).toLocaleString("en-IN")}
          {digits.includes(".") && `.${digits.split(".")[1]}`}
        </p>
        {left !== null && (
          <div role="status" className="rounded-2xl bg-bf-s2 p-3 text-center text-sm text-bf-muted">
            {thinking ? "If you buy this, you’ll have" : "After this you have"}
            <div className={`text-2xl font-black tracking-tight [font-stretch:112%] ${left < 0 ? "text-bf-late" : "text-gold"}`}>
              {rs(Math.abs(left))} {left < 0 ? "short" : "free"}
            </div>
            {left < 0
              ? free.kept >= -left ? "It would come out of your big-expense money" : "That’s more than you have until payday"
              : days > 0 && `About ${rs(left / days)} a day until ${day(free.period.until)}${amount > 0 && before! > 0 ? `, was ${rs(before! / days)}` : ""}`}
            {!free.known && <div>From your plan, since no bank balance is typed in</div>}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {PAD.map((k) => (
            <button key={k} type="button" onClick={() => press(k)} aria-label={k === "back" ? "Delete a digit" : undefined} className="flex min-h-[50px] items-center justify-center rounded-xl bg-bf-s2 text-xl font-extrabold hover:bg-bf-line/60">
              {k === "back" ? <MoneyIcon name="back" size={22} /> : k}
            </button>
          ))}
        </div>
        {thinking ? (
          <Btn look="main" wide onClick={onClose}>Done, don’t save</Btn>
        ) : (
          <>
            {!settling && <CategoryTiles value={category} onChange={(c) => { setPicked(c); setAll(false); }} all={all} onMore={() => setAll(true)} />}
            <Chips label="Paid with" value={source} onChange={setSource} options={[{ id: "cash", label: "Cash" }, { id: "gpay", label: "Google Pay" }, { id: "paytm", label: "Paytm" }]} />
            <Muted>{source === "cash" ? "Paid by app? You can skip it: the next import brings it in." : "The next import would bring this in by itself. If you add it now, the import won’t count it twice."}</Muted>
            {more ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Date" type="date" max={data.today} value={date} onChange={(v) => setDate(v || data.today)} />
                  <Field label="Paid to" value={payee} maxLength={120} onChange={setPayee} />
                </div>
                <Chips label="What it was" value={what} onChange={setWhat} options={family.length ? WHATS : WHATS.filter((w) => w.id !== "settlement")} />
                {family.length > 0 && <Chips label={settling ? "Paid to" : "Whose"} value={to} onChange={setWhose} options={(settling ? family : people).map((p) => ({ id: p.id, label: p.id === ME ? "Mine" : firstName(p) }))} />}
                <Field label="Note" value={note} maxLength={300} onChange={setNote} />
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-bf-muted">{date === data.today ? "Today" : day(date)}, mine, spent</span>
                <TextLink onClick={() => setMore(true)}>Date, person, type, note</TextLink>
              </div>
            )}
            <Btn look="main" wide disabled={!ready} onClick={save}>Save {amount > 0 ? inr(amount) : ""}</Btn>
          </>
        )}
      </div>
    </Sheet>
  );
}

// The phone's round + button and the laptop's header button, with the sheet they open.
export function useAdding(data: MoneyData | null, reload: () => void) {
  const [open, setOpen] = useState(false);
  const button = (
    <button type="button" onClick={() => setOpen(true)} className="hidden min-h-[44px] items-center gap-2 rounded-xl bg-gold px-4 text-sm font-black text-bf-ontag lg:inline-flex">
      <MoneyIcon name="plus" size={18} /> Add a payment
    </button>
  );
  const rest = (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Add a payment" className="fixed bottom-[86px] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-gold text-bf-ontag shadow-2xl lg:hidden">
        <MoneyIcon name="plus" size={26} />
      </button>
      {open && data && <AddPayment data={data} onSaved={reload} onClose={() => setOpen(false)} />}
    </>
  );
  return { button, rest };
}
