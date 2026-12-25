"use client";

import { useState } from "react";
import { ME, monthOf, peopleOf, valueOf, type CategoryId, type Txn } from "@/lib/money";
import { monthFlow, priceChanges, type MoneyData, type MonthFlow } from "@/lib/moneyNow";
import { limitLeft, limitSpan, spendIn } from "@/lib/moneySpend";
import { EditPayment } from "../../EditPayment";
import { MoneyShell, Sheet } from "../../shared";
import { Bar, COLORS, Card, Muted, Rows, SplitBar, TextLink } from "../../ui";
import { useMoney } from "../../useMoney";
import { day, rs } from "../../format";
import { TxnRow, about, categoryName, nameOf } from "../../words";
import { CategoryBars, nameIn, useMonthInAddress } from "../parts";

// Where a month's money went: every category against its usual, the limits, whose spending it was, and the one-offs.
export default function WherePage() {
  const { data, reload } = useMoney();
  const [picked] = useMonthInAddress();
  const [editing, setEditing] = useState<Txn | null>(null);
  if (!data) return <MoneyShell active="month" />;
  const now = monthOf(data.today);
  const month = picked && picked <= now ? picked : now;
  const flow = monthFlow(data, month);
  const people = peopleOf(data.settings);
  const prices = priceChanges(data, month);
  return (
    <MoneyShell active="month" title="Where it went" kicker={`Everyday, ${rs(flow.daily)}`} back={{ href: month === now ? "/money/month" : `/money/month?month=${month}`, label: nameIn(month, now) }}>
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <Card label="Categories"><CategoryBars data={data} flow={flow} /></Card>
        <div className="space-y-4 lg:space-y-5">
          <Limits data={data} flow={flow} past={month < now} />
          <Whose data={data} flow={flow} />
          {flow.oneOffTxns.length > 0 && (
            <Card title="One-offs">
              <Rows>{flow.oneOffTxns.map((t) => <TxnRow key={t.id} t={t} sub={`${about(t, people, day(t.date))}${t.offLimit ? ", not in your limit" : ""}`} onOpen={() => setEditing(t)} />)}</Rows>
              <Muted>Counted here, but {flow.oneOffTxns.length === 1 ? "it doesn’t" : "they don’t"} make a normal month look expensive.</Muted>
            </Card>
          )}
          {prices.length > 0 && (
            <Card title="Bills that changed" right={<TextLink href="/money/bills">All bills</TextLink>}>
              {prices.map((c) => <p key={c.item.id} className={`text-sm ${c.now > c.was ? "text-bf-late" : "text-emerald-300"}`}>{c.item.name} went {c.now > c.was ? "up" : "down"} from {rs(c.was)} to {rs(c.now)}.</p>)}
            </Card>
          )}
        </div>
      </div>
      {editing && <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={people} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}

// A category's limit is for the calendar month; the one for everything runs from payday to payday, as on Now.
function Limits({ data, flow, past }: { data: MoneyData; flow: MonthFlow; past: boolean }) {
  const all = valueOf(data.settings, "limit:total");
  const limits = data.settings.values.filter((v) => v.key.startsWith("limit:") && v.key !== "limit:total" && v.value > 0).map((v) => ({ id: v.key.slice(6) as CategoryId, limit: v.value }));
  const span = limitSpan(data, flow.month);
  const left = !all ? 0 : past ? all - spendIn(data, span.from, span.until).total : limitLeft(data)!.left;
  const line = (label: string, of: number, rest: number) => (
    <div key={label} className="space-y-1.5">
      <div className="flex justify-between gap-3 text-sm"><b>{label}</b><span className={rest < 0 ? "text-bf-late" : "text-bf-muted"}>{rest < 0 ? `${rs(-rest)} over ${rs(of)}` : `${rs(rest)} left of ${rs(of)}`}</span></div>
      <Bar value={of - rest} max={of} color={rest < of * 0.05 ? COLORS.late : COLORS.free} label={`${label}: ${rs(of - rest)} of ${rs(of)}`} />
    </div>
  );
  return (
    <Card title="Your limits" right={<TextLink href="/money/settings">Change</TextLink>}>
      {!all && !limits.length && <Muted>No limits set. One for everything is a good start.</Muted>}
      {limits.map((l) => line(categoryName(l.id), l.limit, l.limit - (flow.all[l.id] ?? 0)))}
      {all && line("Everything, with bills", all, left)}
      {all && <Muted>This one counts {day(span.from)} to payday{past ? "" : ", bills still to come included"}.</Muted>}
    </Card>
  );
}

const SHADES = [COLORS.free, COLORS.family, COLORS.bills, COLORS.kept, COLORS.have];
function Whose({ data, flow }: { data: MoneyData; flow: MonthFlow }) {
  const people = peopleOf(data.settings);
  const rows = Object.entries(flow.byPerson).filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => Number(b[0] === ME) - Number(a[0] === ME) || b[1] - a[1]);
  if (people.length < 2 || !rows.length) return null;
  const name = (id: string) => (id === ME ? "You" : nameOf(people, id));
  return (
    <Card title="Whose spending">
      <SplitBar label="Whose spending" parts={rows.map(([id, value], i) => ({ label: name(id), value, color: SHADES[i % SHADES.length] }))} />
      <dl className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-[15px]">{rows.map(([id, v], i) => <div key={id} className="flex items-center gap-2"><span aria-hidden className={`h-2.5 w-2.5 rounded ${SHADES[i % SHADES.length]}`} /><dt className="text-bf-muted">{name(id)}</dt><dd className="font-extrabold tabular-nums">{rs(v)}</dd></div>)}</dl>
    </Card>
  );
}
