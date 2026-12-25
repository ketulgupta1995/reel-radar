"use client";

import { useEffect, useState } from "react";
import { ME, balances, lastPayments, monthOf, peopleOf, spentOf, type Txn } from "@/lib/money/money";
import { payFamily } from "@/lib/money/moneyActions";
import { EditPayment } from "../EditPayment";
import { parseAmount } from "../savings/amount";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { Big, Btn, Card, Chips, Field, Kicker, Muted, Rows, TextLink } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { day, dayYear, inr, monthName, rs } from "../format";

const TAG = { Owed: "border-pink-300 text-pink-300", Paid: "border-gold text-gold", Covered: "border-emerald-300 text-emerald-300" };

// One family member: what you owe, paying it, and every payment behind it. Who it is comes after the # in the address,
// which browsers don't send to the server: ids are made from names.
export default function FamilyPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [id, setId] = useState("");
  const [other, setOther] = useState<string | null>(null);
  const [rest, setRest] = useState<"settled" | "owed">("settled");
  const [paid, setPaid] = useState("");
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  useEffect(() => {
    const read = () => setId(decodeURIComponent(window.location.hash?.slice(1) ?? ""));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!data) return <MoneyShell active="accounts" />;
  const people = peopleOf(data.settings);
  const family = people.filter((p) => p.id !== ME);
  const person = family.find((p) => p.id === id) ?? (id ? undefined : family[0]);
  const back = laptop ? { href: "/money/accounts", label: "Accounts" } : TO_MORE;
  if (!person) return <MoneyShell active="accounts" title="Family" back={back}><Card label="Nobody here"><Muted>There’s nobody by that name. Add family members in Settings.</Muted><Btn href="/money/settings">Open Settings</Btn></Card></MoneyShell>;

  const name = person.name.split(" ")[0];
  const owed = balances(data.txns)[person.id] ?? 0;
  const last = lastPayments(data.txns)[person.id];
  const history = data.txns.filter((t) => t.personId === person.id && (spentOf(t) || t.kind === "settlement"));
  const at = (t: Txn) => `${t.date} ${t.time ?? ""}`;
  const lastAt = last ? `${last.date} ${last.time ?? ""}` : "";
  const tagOf = (t: Txn): keyof typeof TAG => (t.kind === "settlement" ? "Paid" : at(t) > lastAt ? "Owed" : "Covered");
  const month = monthOf(data.today);
  const inMonth = history.filter((t) => monthOf(t.date) === month).reduce((n, t) => n + spentOf(t), 0);
  const amount = other === null ? owed : (parseAmount(other) ?? 0);
  const left = Math.round((owed - amount) * 100) / 100;

  const pay = (n: number, still = 0) => {
    payFamily(person, n, still);
    setOther(null);
    setPaid(`Saved: you paid ${name} ${inr(n)}${still ? `, ${inr(still)} still owed` : ""}. When a statement brings this payment in, it won’t count twice.`);
    reload();
  };

  return (
    <MoneyShell active="accounts" title={name} back={back} wide={false}>
      {family.length > 1 && <Chips label="Family" value={person.id} onChange={(p) => { setId(p); setOther(null); setPaid(""); }} options={family.map((p) => ({ id: p.id, label: p.name.split(" ")[0] }))} />}
      <Card label="You owe">
        <Kicker>{owed < 0 ? "Paid ahead" : "You owe"}</Kicker>
        <Big><span className="text-pink-300">{rs(Math.abs(owed))}</span></Big>
        <Muted>{last ? `What ${name} has spent since you paid ${inr(last.amount)} on ${day(last.date)}.` : `Everything ${name} has spent. You haven’t paid them back yet.`}</Muted>
        {paid && <p role="status" className="text-sm text-emerald-300">{paid}</p>}
        {other === null ? (
          <>
            {owed > 0 && <Btn look="main" wide onClick={() => pay(owed)}>I paid {rs(owed)}</Btn>}
            <Btn wide onClick={() => { setOther(""); setPaid(""); }}>I paid {owed > 0 ? "a different amount" : `${name} some money`}</Btn>
            {owed > 0 && <Muted>A different amount? You choose: it settles everything, or the rest stays owed.</Muted>}
          </>
        ) : (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (amount > 0) pay(amount, rest === "owed" && left > 0 ? left : 0); }}>
            <Field label={`How much did you pay ${name}?`} inputMode="decimal" autoFocus value={other} onChange={setOther} />
            {left > 0 && amount > 0 && <Chips label="The rest" value={rest} onChange={setRest} options={[{ id: "settled", label: "It settles everything" }, { id: "owed", label: `${rs(left)} stays owed` }]} />}
            <Btn look="main" wide type="submit" disabled={!(amount > 0)}>Save</Btn>
            <Btn wide onClick={() => setOther(null)}>Cancel</Btn>
          </form>
        )}
      </Card>
      <Card title={`With ${name}`} right={<span className="text-sm text-bf-muted">{monthName(month)} {rs(inMonth)}</span>}>
        {history.length ? (
          <Rows>
            {history.slice(0, all ? undefined : 20).map((t) => (
              <li key={t.id} className="relative flex items-center gap-3 py-2.5 text-[15px]">
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => setEditing(t)} className="break-words text-left font-bold after:absolute after:inset-0 hover:text-gold">{t.kind === "settlement" ? `You paid ${name}` : t.payee}</button>
                  <div className="text-[13px] text-bf-muted">{t.date.slice(0, 4) === data.today.slice(0, 4) ? day(t.date) : dayYear(t.date)}{t.owedAfter ? `, ${inr(t.owedAfter)} still owed` : ""}</div>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${TAG[tagOf(t)]}`}>{tagOf(t)}</span>
                <span className="min-w-[72px] text-right font-extrabold tabular-nums">{t.kind === "refund" ? "+" : ""}{inr(t.amount)}</span>
              </li>
            ))}
          </Rows>
        ) : (
          <Muted>Nothing yet. Import {name}’s statement, or add a payment and pick them under “Whose”.</Muted>
        )}
        {history.length > 20 && !all && <TextLink onClick={() => setAll(true)}>Show all {history.length}</TextLink>}
      </Card>
      <Card title="Names in statements">
        <Muted>{person.aliases.join(", ") || person.name}</Muted>
        <Btn wide href="/money/settings">Edit names</Btn>
      </Card>
      {editing && <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={people} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}
