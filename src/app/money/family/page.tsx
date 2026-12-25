"use client";

import { useEffect, useState } from "react";
import { ME, isTheirs, monthOf, peopleOf, type Txn } from "@/lib/money/money";
import { entriesFor } from "@/lib/money/moneySpend";
import { whoOf } from "@/lib/money/moneyPlan";
import { EditPayment } from "../EditPayment";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { Big, Btn, Card, Chips, Kicker, Muted, Rows, TextLink } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { day, dayYear, monthName, rs } from "../format";
import { TxnRow, about, counted } from "../words";

const MOST = 20;

// One family member: what you spent on them. Who it is comes after the # in the address, which browsers don't send to the
// server: ids are made from names.
export default function FamilyPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [id, setId] = useState("");
  const [all, setAll] = useState(false);
  const [old, setOld] = useState(false);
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
  const month = monthOf(data.today);
  const entries = entriesFor(data, month, person.id);
  const spent = data.txns.filter((t) => counted(t) && t.kind !== "income" && whoOf(data, t) === person.id);
  const theirs = data.txns.filter((t) => isTheirs(t) && t.personId === person.id);
  const row = (t: Txn) => <TxnRow key={t.id} t={t} sub={about(t, data.settings, t.date.slice(0, 4) === data.today.slice(0, 4) ? day(t.date) : dayYear(t.date))} onOpen={() => setEditing(t)} />;

  return (
    <MoneyShell active="accounts" title={name} back={back} wide={false}>
      {family.length > 1 && <Chips label="Family" value={person.id} onChange={(p) => { setId(p); setAll(false); setOld(false); }} options={family.map((p) => ({ id: p.id, label: p.name.split(" ")[0] }))} />}
      <Card label={`Spent on ${name}`}>
        <Kicker>Spent on {name} in {monthName(month)}</Kicker>
        <Big>{rs(entries.reduce((n, e) => n + e.amount, 0))}</Big>
        <Muted>Money you sent and payments you marked as for {name}.</Muted>
      </Card>
      <Card title="Payments">
        {spent.length ? <Rows>{spent.slice(0, all ? undefined : MOST).map(row)}</Rows> : <Muted>Nothing yet. When you add a payment, pick {name} under “Who it was for”.</Muted>}
        {spent.length > MOST && !all && <TextLink onClick={() => setAll(true)}>Show all {spent.length}</TextLink>}
      </Card>
      {theirs.length > 0 && (
        <Card title={`From ${name}’s own statements`}>
          <Muted>You imported these before. They aren’t counted, because the money you send {name} already is.</Muted>
          {old ? <Rows>{theirs.map(row)}</Rows> : <Btn wide onClick={() => setOld(true)}>See {theirs.length === 1 ? "the 1 payment" : `all ${theirs.length} payments`}</Btn>}
        </Card>
      )}
      <Card title="Names in statements">
        <Muted>{person.aliases.join(", ") || person.name}</Muted>
        <Btn wide href="/money/settings">Edit names</Btn>
      </Card>
      {editing && <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={people} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}
