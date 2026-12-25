"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CATEGORIES, monthOf, peopleOf, setValue, unnamed, valueOf, type CategoryId, type Txn } from "@/lib/money/money";
import { monthFlow, monthGaps, payeesIn, usualBy } from "@/lib/money/moneyNow";
import { shiftMonth } from "@/lib/money/savingsMath";
import { EditPayment } from "../../EditPayment";
import { MoneyShell, Sheet } from "../../shared";
import { AmountField, Big, Btn, Card, Muted, Rows } from "../../ui";
import { useMoney } from "../../useMoney";
import { day, listed, monthName, monthShort, rs, short } from "../../format";
import { TxnRow, about, categoryName } from "../../words";

const SHOWN = 6;
const times = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

// One category of daily spending: against your usual, over six months, and who got it.
export default function CategoryPage() {
  const { category } = useParams<{ category: string }>();
  const { data, reload } = useMoney();
  const [picked, setPicked] = useState("");
  const [all, setAll] = useState(false);
  const [limiting, setLimiting] = useState(false);
  const [editing, setEditing] = useState<Txn | null>(null);
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("month");
    if (m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) setPicked(m);
  }, []);
  if (!data) return <MoneyShell active="month" />;
  const now = monthOf(data.today);
  const month = picked && picked <= now ? picked : now;
  const back = { href: month === now ? "/money/month" : `/money/month?month=${month}`, label: monthName(month) };
  if (!CATEGORIES.some((c) => c.id === category)) return <MoneyShell active="month" title="No such category" back={back} />;
  const id = category as CategoryId;
  const name = categoryName(id);
  const past = month < now;
  const flow = monthFlow(data, month);
  const usual = usualBy(data, month, past ? 31 : Number(data.today.slice(8)));
  const spent = flow.byCategory[id] ?? 0;
  const u = usual?.byCategory[id] ?? 0;
  const diff = spent - u;
  const payees = payeesIn(flow, id, usual).map((p) => (unnamed(p) ? { ...p, payee: "No name given" } : p));
  const txns = flow.dailyTxns.filter((t) => t.category === id);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const bars = months.map((m) => ({ m, v: monthFlow(data, m).byCategory[id] ?? 0, part: monthGaps(data, m).length > 0 }));
  const top = Math.max(...bars.map((b) => b.v), 1);
  const limit = valueOf(data.settings, `limit:${id}`);
  const rose = usual && diff > Math.max(200, u * 0.08) ? [...payees].sort((a, b) => b.amount - b.usual - (a.amount - a.usual))[0] : undefined;
  const share = rose ? (rose.amount - rose.usual) / diff : 0;
  const rest = payees.slice(SHOWN - 1);
  const shown = payees.length > SHOWN ? payees.slice(0, SHOWN - 1) : payees;
  const versus = (d: number, base: number) => (Math.abs(d) < Math.max(50, base * 0.05) ? "as usual" : `${d > 0 ? "+" : "−"}${rs(Math.abs(d))}`);

  return (
    <MoneyShell active="month" title={name} back={back} wide={false}>
      <Card label={`${name} in ${monthName(month)}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Big>{rs(spent)}</Big>
          {usual && Math.abs(diff) >= 1 && <b className={`text-sm ${diff > 0 ? "text-bf-late" : "text-emerald-300"}`}>{diff > 0 ? "+" : "−"}{rs(Math.abs(diff))} on usual</b>}
        </div>
        {rose && !unnamed({ payee: rose.key }) && share > 0.4 && <p className="text-[15px]">{share > 0.8 ? "Almost all" : "Most"} of the rise is <b>{rose.payee}</b>: {times(rose.count)}{Math.round(rose.usualCount) === rose.count ? ", the same number as usual but for more" : rose.usualCount >= 1 ? `, when you usually have ${Math.round(rose.usualCount)}${past ? "" : " by now"}` : ", which is new"}.</p>}
        <div role="img" aria-label={bars.map((b) => `${monthName(b.m)} ${rs(b.v)}`).join(", ")} className="flex h-[170px] items-end gap-2">
          {bars.map(({ m, v, part }) => (
            <div key={m} className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 text-xs ${m === month ? "font-extrabold text-gold" : "text-bf-muted"}`}>
              {v > 0 && <span className="whitespace-nowrap font-bold">{short(v).replace(/^₹/, "")}</span>}
              <div className={`w-full rounded-md ${part ? "border border-dashed border-bf-muted" : m === month ? "bg-gold" : "bg-bf-line/70"}`} style={{ height: `${Math.max(1, (v / top) * 72)}%` }} />
              <span>{monthShort(m)}</span>
            </div>
          ))}
        </div>
        {bars.some((b) => b.part) && <Muted>{listed(bars.filter((b) => b.part).map((b) => monthName(b.m)))} {bars.filter((b) => b.part).length === 1 ? "is" : "are"} dashed because part of it was never imported.</Muted>}
      </Card>
      {payees.some((p) => !unnamed({ payee: p.key })) && (
        <Card title="Who you paid" right={usual && <span className="text-[13px] text-bf-muted">vs usual</span>}>
          <Rows>
            {shown.map((p) => <Payee key={p.key} name={p.payee} count={times(p.count)} amount={p.amount} versus={usual ? versus(p.amount - p.usual, p.usual) : undefined} up={p.amount > p.usual * 1.2} />)}
            {payees.length > SHOWN && <Payee name={`${rest.length} other places`} count={times(rest.reduce((n, p) => n + p.count, 0))} amount={rest.reduce((n, p) => n + p.amount, 0)} />}
          </Rows>
        </Card>
      )}
      <Btn wide onClick={() => setAll(!all)} disabled={!txns.length}>{all ? "Hide the payments" : txns.length ? `See ${txns.length === 1 ? "the 1 payment" : `all ${txns.length} payments`}` : "No payments"}</Btn>
      {all && <Card label="Payments"><Rows>{txns.map((t) => <TxnRow key={t.id} t={t} sub={about(t, data.settings, day(t.date))} onOpen={() => setEditing(t)} />)}</Rows></Card>}
      {limiting ? (
        <Card label="Limit"><AmountField label={`Limit for ${name.toLowerCase()} each month`} value={limit} note="Saved when you leave the box. Empty it for no limit." onSave={(n) => { setValue(`limit:${id}`, n); setLimiting(false); reload(); }} /></Card>
      ) : (
        <Btn wide onClick={() => setLimiting(true)}>{limit ? `Change the ${rs(limit)} limit` : "Set a limit"}</Btn>
      )}
      {editing && <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={peopleOf(data.settings)} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}

const Payee = ({ name, count, amount, versus, up }: { name: string; count: string; amount: number; versus?: string; up?: boolean }) => (
  <li className="flex items-center justify-between gap-3 py-2.5 text-[15px]">
    <div className="min-w-0"><div className="break-words font-bold">{name}</div><div className="text-[13px] text-bf-muted">{count}</div></div>
    <div className="shrink-0 text-right"><div className="font-extrabold tabular-nums">{rs(amount)}</div>{versus && <div className={`text-[13px] ${up && versus.startsWith("+") ? "text-bf-late" : "text-bf-muted"}`}>{versus}</div>}</div>
  </li>
);
