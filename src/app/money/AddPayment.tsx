"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ME, addAlias, addTxn, categorize, peopleOf, type CategoryId, type Txn } from "@/lib/money";
import { loadMoneyData } from "@/lib/moneyActions";
import { roughFree, type MoneyData } from "@/lib/moneyNow";
import { canSpend, repeats, type CanSpend } from "@/lib/moneySpend";
import { Afford } from "./Afford";
import { MoneyIcon } from "./MoneyIcon";
import { Sheet } from "./Sheet";
import { Btn, Chips, Field, Muted, Pick } from "./ui";
import { moneyChanged } from "./useMoney";
import { day, inr, rs } from "./format";
import { APP, CategoryTiles, firstName, nameOf } from "./words";
import { WHATS, asKind, type What } from "./kinds";

const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "back"];
const AMOUNT = /^\d{0,7}(\.\d{0,2})?$/;
type Source = Exclude<Txn["source"], "manual">;

// A number pad, a category and Save, with "Can I afford it?" beside it. Digits typed on a keyboard work too.
// `start` fills it in for a payment found later: `time` puts it before the balance that showed it was missing.
export type Start = { amount?: number; date?: string; time?: string; what?: What; source?: "gpay" | "paytm" };
export function AddPayment({ data, start, onSaved, onClose }: { data: MoneyData; start?: Start; onSaved: () => void; onClose: () => void }) {
  const people = peopleOf(data.settings);
  const family = people.filter((p) => p.id !== ME);
  const [thinking, setThinking] = useState(false);
  const [digits, setDigits] = useState(start?.amount ? String(start.amount) : "");
  const [picked, setPicked] = useState<CategoryId | null>(null);
  const [all, setAll] = useState(false);
  const [source, setSource] = useState<Source>(start?.source ?? "cash");
  const [more, setMore] = useState(!!start); // who, a name and a note, in the keypad's place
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
    if (thinking) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, select, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[\d.]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [thinking]);

  const amount = Number(digits) || 0;
  const category = picked ?? (payee.trim() ? categorize(payee, data.settings.rules) : "food");
  const settling = what === "settlement";
  const to = settling && whose === ME ? (family[0]?.id ?? ME) : whose;
  const ready = amount > 0 && !(settling && to === ME);
  const again = useMemo(() => (start ? [] : repeats(data)), [start, data]);

  const save = () => {
    const name = payee.trim() || (settling ? nameOf(people, to) : source === "cash" ? "Cash" : "Payment");
    if (settling && payee.trim()) addAlias(to, payee);
    addTxn({ date, amount, payee: name, category: settling ? "family" : category, ...asKind(what), personId: to, source, ...(start?.time && date === start.date && { time: start.time }), ...(note.trim() && { note: note.trim() }) });
    onSaved();
    onClose();
  };

  if (thinking) return <Afford data={data} amount={amount} name={payee.trim()} onChange={() => setThinking(false)} onSaved={onSaved} onClose={onClose} />;

  const footer = (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
      <Btn disabled={!amount} onClick={() => setThinking(true)}>Can I afford it?</Btn>
      <Btn look="main" wide disabled={!ready} onClick={save}>Save {amount > 0 ? inr(amount) : ""}</Btn>
    </div>
  );
  return (
    <Sheet title="Add a payment" onClose={onClose} footer={footer}>
      <div className="space-y-3">
        <p aria-live="polite" aria-label="Amount" className="text-center text-[52px] font-black leading-none tracking-tight tabular-nums [font-stretch:112%]">
          ₹{(digits.split(".")[0] ? Number(digits.split(".")[0]) : 0).toLocaleString("en-IN")}
          {digits.includes(".") && `.${digits.split(".")[1]}`}
        </p>
        <p role="status" className="min-h-[20px] text-center text-sm text-bf-muted">{effect(data, amount, what, date === data.today)}</p>
        {again.length > 0 && (
          <div role="group" aria-label="Again?" className="flex gap-2">
            {again.map((r) => (
              <button key={`${r.payee}${r.amount}`} type="button" onClick={() => { setDigits(String(r.amount)); setPayee(r.payee); setPicked(r.category); if (r.source !== "manual") setSource(r.source); }} className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1 rounded-xl bg-bf-s2 px-2 text-[13px] font-bold hover:text-gold">
                <span className="truncate">{r.payee}</span> <span className="shrink-0">{rs(r.amount)}</span>
              </button>
            ))}
          </div>
        )}
        {!settling && <CategoryTiles value={category} onChange={(c) => { setPicked(c); setAll(false); }} all={all} onMore={() => setAll(true)} />}
        <div className="grid grid-cols-2 gap-2">
          <Pick label="Paid with" icon="cash" value={source} shown={source === "cash" ? "Cash" : APP[source]} onPick={(v) => setSource(v as Source)}>
            <option value="cash">Cash</option>
            <option value="gpay">Google Pay</option>
            <option value="paytm">Paytm</option>
          </Pick>
          <Pick label="Date" icon="calendar" date max={data.today} value={date} shown={date === data.today ? "Today" : day(date)} onPick={(v) => setDate(v && v <= data.today ? v : data.today)} />
        </div>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex min-h-[44px] w-full items-center justify-center text-sm font-bold text-bf-muted hover:text-gold">
          <span className="truncate">{more ? "Back to the keypad" : [payee.trim(), whose !== ME && nameOf(people, to), what !== "spend" && WHATS.find((w) => w.id === what)!.label, note.trim()].filter(Boolean).join(", ") || "Add who, a name or a note"}</span>
        </button>
        {more ? (
          <div className="space-y-4">
            <Field label="Paid to" value={payee} maxLength={120} onChange={setPayee} />
            <Chips label="What it was" value={what} onChange={setWhat} options={family.length ? WHATS : WHATS.filter((w) => w.id !== "settlement")} />
            {family.length > 0 && <Chips label={settling ? "Paid back to" : "Whose"} value={to} onChange={setWhose} options={(settling ? family : people).map((p) => ({ id: p.id, label: p.id === ME ? "Mine" : firstName(p) }))} />}
            <Field label="Note" value={note} maxLength={300} onChange={setNote} />
            <Muted>{source === "cash" ? "Paid by app? You can skip it: the next import brings it in." : "The next import would bring this in by itself. If you add it now, the import won’t count it twice."}</Muted>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {PAD.map((k) => (
              <button key={k} type="button" onClick={() => press(k)} aria-label={k === "back" ? "Delete a digit" : undefined} className="flex min-h-[46px] items-center justify-center rounded-xl bg-bf-s2 text-xl font-extrabold hover:bg-bf-line/60">
                {k === "back" ? <MoneyIcon name="erase" size={22} /> : k}
              </button>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

const Gold = ({ children }: { children: ReactNode }) => <b className="text-gold">{children}</b>;
const Late = ({ children }: { children: ReactNode }) => <b className="text-bf-late">{children}</b>;

// What the payment does to the number on Now.
function effect(data: MoneyData, amount: number, what: What, today: boolean): ReactNode {
  if (what === "settlement") return "Money you owed was already set aside.";
  if (what === "saved" || what === "transfer") return "Not counted as spending.";
  if (what === "income") return amount ? `Adds ${rs(amount)} to your bank.` : "Goes into your bank.";
  const c = canSpend(data);
  const rough = c.state === "none" ? roughFree(data) : null;
  if (c.state === "none" && !rough) return null;
  const before = rough ? rough.free : c.left;
  const left = before + (what === "refund" ? amount : -amount);
  const till = c.free.period.set ? "to payday" : "this month";
  if (left <= -1) return <><Late>{rs(-left)}</Late> {c.by === "limit" && c.limit ? "over your limit" : "more than you have"}{till === "to payday" ? " before payday" : ""}</>;
  const share = shareNow(c, amount, what, today);
  if (!amount) return share === null ? <><Gold>{rs(left)}</Gold> {till}</> : <><Gold>{rs(share)}</Gold> for today, {rs(left)} {till}</>;
  if (share === null) return <>Leaves <Gold>{rs(left)}</Gold> {till}</>;
  return share < 0 ? <><b className="text-bf-ink">{rs(-share)}</b> over today’s share, leaves {rs(left)} {till}</> : <>Leaves <Gold>{rs(share)}</Gold> for today, {rs(left)} {till}</>;
}
const shareNow = (c: CanSpend, amount: number, what: What, today: boolean) => (!c.today || !today || what !== "spend" ? null : c.today.left - amount);

// The way to add a payment from any Money page: the + in a phone's tab bar (`bar`), a button in a laptop's page header.
export function AddButton({ bar = false }: { bar?: boolean }) {
  const [data, setData] = useState<MoneyData | null>(null);
  const open = () => setData(loadMoneyData());
  return (
    <>
      {bar ? (
        <button type="button" onClick={open} aria-label="Add a payment" className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gold text-bf-ontag">
          <MoneyIcon name="plus" size={26} />
        </button>
      ) : (
        <button type="button" onClick={open} className="hidden min-h-[48px] items-center gap-2 rounded-xl bg-gold px-5 text-sm font-black text-bf-ontag hover:bg-gold/90 lg:inline-flex">
          <MoneyIcon name="plus" size={18} /> Add a payment
        </button>
      )}
      {data && <AddPayment data={data} onSaved={moneyChanged} onClose={() => setData(null)} />}
    </>
  );
}
