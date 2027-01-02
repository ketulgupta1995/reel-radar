"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { CATEGORIES, ME, peopleOf, setValue, unnamed, valueOf, type CategoryId, type Txn } from "@/lib/money/money";
import { monthGaps, type Entry, type MoneyData } from "@/lib/money/moneyNow";
import { ALL, compared, differs, entriesFor, payeesFor } from "@/lib/money/moneySpend";
import { shiftMonth } from "@/lib/money/savingsMath";
import { EditPayment } from "../../EditPayment";
import { MoneyShell, Sheet } from "../../shared";
import { AmountField, Big, Btn, Card, Muted, Row, Rows } from "../../ui";
import { useMoney } from "../../useMoney";
import { day, listed, monthName, monthShort, rs, short } from "../../format";
import { TxnRow, about, categoryName, whoName } from "../../words";
import { spendingLink, useSeen } from "../address";
import { baseShort, nameIn } from "../parts";

const SHOWN = 6;
const FIRST = 8; // payments listed before "See all"
const times = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

// One category in a month: against usual, over six months, its payments and who got them.
export default function CategoryPage() {
  const { category } = useParams<{ category: string }>();
  const { data, reload } = useMoney();
  const { seenIn } = useSeen();
  const [all, setAll] = useState(false);
  const [limiting, setLimiting] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  if (!data) return <MoneyShell active="month" />;
  const { month, who, now, past } = seenIn(data);
  const people = peopleOf(data.settings);
  const back = { href: spendingLink("/money/month", { month, who }, now), label: nameIn(month, now) };
  if (!CATEGORIES.some((c) => c.id === category)) return <MoneyShell active="month" title="No such category" back={back} />;
  const id = category as CategoryId;
  const name = categoryName(id);
  const inMonth = (m: string) => entriesFor(data, m, who).filter((e) => e.category === id);
  const entries = inMonth(month).sort((a, b) => b.date.localeCompare(a.date));
  const sumOf = (list: Entry[]) => list.reduce((n, e) => n + e.amount, 0);
  const spent = sumOf(entries);
  const c = compared(data, month, who);
  const change = c?.all.find((x) => x.id === id);
  const diff = Math.round(change?.diff ?? 0);
  const payees = payeesFor(data, month, id, who).map((p) => (unnamed(p) ? { ...p, payee: "No name given" } : p));
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const bars = months.map((m) => ({ m, v: m === month ? spent : sumOf(inMonth(m)), part: monthGaps(data, m).length > 0 }));
  const top = Math.max(...bars.map((b) => b.v), 1);
  const limit = valueOf(data.settings, `limit:${id}`);
  const rose = c && change && diff > 0 && differs(diff, change.usual) ? [...payees].sort((a, b) => b.amount - b.usual - (a.amount - a.usual))[0] : undefined;
  const share = rose ? (rose.amount - rose.usual) / diff : 0;
  const rest = payees.slice(SHOWN - 1);
  const shown = payees.length > SHOWN ? payees.slice(0, SHOWN - 1) : payees;
  const versus = (d: number, base: number) => (Math.abs(d) < Math.max(50, base * 0.05) ? "as usual" : `${d > 0 ? "+" : "−"}${rs(Math.abs(d))}`);
  const list = all ? entries : entries.slice(0, FIRST);

  return (
    <MoneyShell active="month" title={name} kicker={who === ALL ? nameIn(month, now) : `${nameIn(month, now)}, ${who === ME ? "you" : whoName(people, who)}`} back={back} wide={false}>
      <Card label={`${name} in ${monthName(month)}`}>
        <div>
          <Big>{rs(spent)}</Big>
          {c && <p className={`text-[15px] font-bold ${diff > 0 ? "text-bf-late" : diff < 0 ? "text-emerald-300" : "text-bf-muted"}`}>{diff ? `${rs(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than` : "The same as"} {baseShort(c.base)}{entries.some((e) => e.part === "oneOff") && ", without one-offs"}</p>}
        </div>
        {rose && !unnamed({ payee: rose.key }) && share > 0.4 && <p className="text-[15px]">{share > 0.8 ? "Almost all" : "Most"} of the rise is <b>{rose.payee}</b>: {times(rose.count)}{Math.round(rose.usualCount) === rose.count ? ", the same number as usual but for more" : rose.usualCount >= 1 ? `, when you usually have ${Math.round(rose.usualCount)}${past ? "" : " by now"}` : ", which is new"}.</p>}
        <div role="img" aria-label={bars.map((b) => `${monthName(b.m)} ${rs(b.v)}`).join(", ")} className="flex h-[150px] items-end gap-2">
          {bars.map(({ m, v, part }) => (
            <div key={m} className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 text-xs ${m === month ? "font-extrabold text-gold" : "text-bf-muted"}`}>
              {v > 0 && <span className="whitespace-nowrap font-bold">{short(v).replace(/^₹/, "")}</span>}
              <div className={`w-full rounded-lg ${part ? "border border-dashed border-bf-muted" : m === month ? "bg-gold" : "bg-mn-dim"}`} style={{ height: `${Math.max(1, (v / top) * 72)}%` }} />
              <span>{monthShort(m)}</span>
            </div>
          ))}
        </div>
        {bars.some((b) => b.part) && <Muted>{listed(bars.filter((b) => b.part).map((b) => monthName(b.m)))} {bars.filter((b) => b.part).length === 1 ? "is" : "are"} dashed because part of it was never imported.</Muted>}
      </Card>
      <Card title="Payments">
        {list.length ? <Rows>{list.map((e, i) => <Paid key={e.txn?.id ?? `${e.payee}${i}`} e={e} data={data} onEdit={setEditing} />)}</Rows> : <Muted>No payments here this month.</Muted>}
        {entries.length > FIRST && <Btn wide onClick={() => setAll(!all)}>{all ? "Show fewer" : `See all ${entries.length}`}</Btn>}
      </Card>
      {payees.length > 1 && payees.some((p) => !unnamed({ payee: p.key })) && (
        <Card title="Who you paid" right={c && <span className="text-[13px] text-bf-muted">Against {baseShort(c.base)}</span>}>
          <Rows>
            {shown.map((p) => <Payee key={p.key} name={p.payee} count={times(p.count)} amount={p.amount} versus={c ? versus(p.amount - p.usual, p.usual) : undefined} up={p.amount > p.usual * 1.2} />)}
            {payees.length > SHOWN && <Payee name={`${rest.length} other places`} count={times(rest.reduce((n, p) => n + p.count, 0))} amount={rest.reduce((n, p) => n + p.amount, 0)} />}
          </Rows>
        </Card>
      )}
      {limiting ? (
        <Card label="Limit"><AmountField label={`Limit for ${name.toLowerCase()} each month`} value={limit} note="Saved when you leave the box. Empty it for no limit." onSave={(n) => { setValue(`limit:${id}`, n); setLimiting(false); reload(); }} /></Card>
      ) : (
        <Btn wide onClick={() => setLimiting(true)}>{limit ? `Change the ${rs(limit)} limit` : "Set a limit"}</Btn>
      )}
      {editing && <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={people} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}

// A bill ticked as paid has no payment of its own to open.
const Paid = ({ e, data, onEdit }: { e: Entry; data: MoneyData; onEdit: (t: Txn) => void }) =>
  e.txn ? <TxnRow t={e.txn} sub={about(e.txn, data.settings, day(e.date))} onOpen={() => onEdit(e.txn!)} /> : <Row icon={e.category} title={e.payee} sub={`${day(e.date)}, marked as paid`} value={rs(e.amount)} />;

const Payee = ({ name, count, amount, versus, up }: { name: string; count: string; amount: number; versus?: string; up?: boolean }) => (
  <li className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
    <div className="min-w-0"><div className="break-words font-bold">{name}</div><div className="text-[13px] text-bf-muted">{count}</div></div>
    <div className="shrink-0 text-right"><div className="font-extrabold tabular-nums">{rs(amount)}</div>{versus && <div className={`text-[13px] ${up && versus.startsWith("+") ? "text-bf-late" : "text-bf-muted"}`}>{versus}</div>}</div>
  </li>
);
