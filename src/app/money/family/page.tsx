"use client";

import { useEffect, useState } from "react";
import { ME, isTheirs, monthOf, peopleOf, type Txn } from "@/lib/money/money";
import { entriesFor } from "@/lib/money/moneySpend";
import { FAMILY, monthPlan, whoOf } from "@/lib/money/moneyPlan";
import { EditPayment } from "../EditPayment";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { Big, Btn, COLORS, Card, Kicker, Muted, Row, Rows, SplitBar, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { day, dayYear, monthName, rs } from "../format";
import { TxnRow, about, counted } from "../words";

const MOST = 8;
const SHADES = [COLORS.family, COLORS.kept, COLORS.spend, COLORS.have];

// What goes on the family: the month's amount, whom it was for, and the payments for the one picked. Who that is comes
// after the # in the address, which browsers don't send to the server: ids are made from names.
export default function FamilyPage() {
  const { data, reload } = useMoney();
  const [id, setId] = useState("");
  const [all, setAll] = useState(false);
  const [old, setOld] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  useEffect(() => {
    const read = () => {
      try { setId(decodeURIComponent(window.location.hash.slice(1))); } catch { /* not one of ours */ }
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!data) return <MoneyShell active="family" />;
  const people = peopleOf(data.settings);
  const family = people.filter((p) => p.id !== ME);
  if (!family.length) return <MoneyShell active="family" title="Family" back={TO_MORE} wide={false}><Card label="Nobody here"><Muted>Add the people you pay for, and each payment can say who it was for.</Muted><Btn look="main" wide href="/money/settings">Add a person</Btn></Card></MoneyShell>;

  const month = monthOf(data.today);
  const who = id === FAMILY ? FAMILY : (family.find((p) => p.id === id)?.id ?? family[0].id);
  const person = family.find((p) => p.id === who);
  const first = (name: string) => name.split(" ")[0];
  const of = (w: string) => entriesFor(data, month, FAMILY).filter((e) => whoOf(data, e.txn ?? e) === w);
  const shares = [{ id: FAMILY, label: "Shared by everyone", color: COLORS.bills }, ...family.map((p, i) => ({ id: p.id, label: first(p.name), color: SHADES[i % SHADES.length] }))].map((s) => ({ ...s, count: of(s.id).length, value: of(s.id).reduce((n, e) => n + e.amount, 0) }));
  const { spent: total, budget } = monthPlan(data, month).home;
  const spent = data.txns.filter((t) => counted(t) && t.kind !== "income" && whoOf(data, t) === who && !(t.unknown && t.home === undefined));
  const theirs = data.txns.filter((t) => isTheirs(t) && t.personId === who);
  const row = (t: Txn) => <TxnRow key={t.id} t={t} sub={about(t, data.settings, t.date.slice(0, 4) === data.today.slice(0, 4) ? day(t.date) : dayYear(t.date))} onOpen={() => setEditing(t)} />;
  const pick = (w: string) => {
    setId(w);
    setAll(false);
    setOld(false);
    window.history.replaceState(null, "", `/money/family#${encodeURIComponent(w)}`);
  };

  return (
    <MoneyShell active="family" title="Family" kicker={monthName(month)} back={TO_MORE} wide={false}>
      <Card label="Spent on the family">
        <div><Kicker>Spent on the family</Kicker><Big>{rs(total)}</Big></div>
        <SplitBar label="Spent on the family" parts={shares} max={budget} />
        {budget !== undefined ? <p className={`text-[13px] ${total > budget ? "text-bf-late" : "text-bf-muted"}`}>{total > budget ? `${rs(total - budget)} over the ${rs(budget)} a month` : `Of ${rs(budget)} a month`}</p> : <TextLink href="/money/plan">Set an amount for the family</TextLink>}
      </Card>
      <Card title="Whom it was for">
        <Rows>{shares.map((s) => <Row key={s.id} icon={s.id === FAMILY ? "house" : "me"} title={s.label} sub={`${s.count} payment${s.count === 1 ? "" : "s"} in ${monthName(month)}${s.id === who ? ", shown below" : ""}`} value={rs(s.value)} tone={s.id === who ? "gold" : "ink"} onClick={() => pick(s.id)} />)}</Rows>
      </Card>
      <Card title={person ? `${first(person.name)}’s payments` : "Shared payments"}>
        {spent.length ? <Rows>{spent.slice(0, all ? undefined : MOST).map(row)}</Rows> : <Muted>Nothing yet. When you add a payment, pick {person ? first(person.name) : "Family"} under “Who it was for”.</Muted>}
        {spent.length > MOST && !all && <Btn wide onClick={() => setAll(true)}>Show all {spent.length}</Btn>}
      </Card>
      {person && theirs.length > 0 && (
        <Card title={`From ${first(person.name)}’s own statements`}>
          <Muted>You imported these before. They aren’t counted, because the money you send {first(person.name)} already is.</Muted>
          {old ? <Rows>{theirs.map(row)}</Rows> : <Btn wide onClick={() => setOld(true)}>See {theirs.length === 1 ? "the 1 payment" : `all ${theirs.length} payments`}</Btn>}
        </Card>
      )}
      {person && (
        <Card title="Names in statements">
          <Muted>{person.aliases.join(", ") || person.name}</Muted>
          <Btn wide href="/money/settings">Edit names</Btn>
        </Card>
      )}
      {editing && <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={people} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}
