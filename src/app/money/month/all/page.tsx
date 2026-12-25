"use client";

import { useState } from "react";
import { ME, monthOf, peopleOf, type CategoryId, type Txn } from "@/lib/money/money";
import { monthFlow, priceChanges, type MoneyData, type MonthFlow } from "@/lib/money/moneyNow";
import { monthPlan, whoOf } from "@/lib/money/moneyPlan";
import { EditPayment } from "../../EditPayment";
import { MoneyShell, Sheet } from "../../shared";
import { Bar, COLORS, Card, Muted, Rows, SplitBar, TextLink } from "../../ui";
import { useMoney } from "../../useMoney";
import { day, rs } from "../../format";
import { TxnRow, about, categoryName, whoName } from "../../words";
import { CategoryBars, nameIn, useMonthInAddress } from "../parts";

// Where a month's money went: every category against its usual, the limits, whom it was for, and the one-offs.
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
          <Limits data={data} flow={flow} />
          <Whose data={data} flow={flow} />
          {flow.oneOffTxns.length > 0 && (
            <Card title="One-offs">
              <Rows>{flow.oneOffTxns.map((t) => <TxnRow key={t.id} t={t} sub={about(t, data.settings, day(t.date))} onOpen={() => setEditing(t)} />)}</Rows>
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

// The month's plan, and the limits set for single categories.
function Limits({ data, flow }: { data: MoneyData; flow: MonthFlow }) {
  const limits = data.settings.values.filter((v) => v.key.startsWith("limit:") && v.key !== "limit:total" && v.value > 0).map((v) => ({ id: v.key.slice(6) as CategoryId, limit: v.value }));
  const { budget, left, toCome } = monthPlan(data, flow.month);
  const line = (label: string, of: number, rest: number) => (
    <div key={label} className="space-y-1.5">
      <div className="flex justify-between gap-3 text-sm"><b>{label}</b><span className={rest < 0 ? "text-bf-late" : "text-bf-muted"}>{rest < 0 ? `${rs(-rest)} over ${rs(of)}` : `${rs(rest)} left of ${rs(of)}`}</span></div>
      <Bar value={of - rest} max={of} color={rest < of * 0.05 ? COLORS.late : COLORS.free} label={`${label}: ${rs(of - rest)} of ${rs(of)}`} />
    </div>
  );
  return (
    <Card title="Your limits" right={<TextLink href="/money/settings">Change</TextLink>}>
      {budget === null && !limits.length && <Muted>No limits set. Say what you want to save each month, and the rest is what you can spend.</Muted>}
      {limits.map((l) => line(categoryName(l.id), l.limit, l.limit - (flow.all[l.id] ?? 0)))}
      {budget !== null && line("Everything, with bills", budget, left!)}
      {budget !== null && toCome > 0 && <Muted>Bills still to come are counted in it.</Muted>}
    </Card>
  );
}

const SHADES = [COLORS.free, COLORS.family, COLORS.bills, COLORS.kept, COLORS.have];
function Whose({ data, flow }: { data: MoneyData; flow: MonthFlow }) {
  const people = peopleOf(data.settings);
  const by = new Map<string, number>();
  for (const e of flow.entries) if (!e.txn?.unknown || e.txn.home !== undefined) by.set(whoOf(data, e.txn ?? e), (by.get(whoOf(data, e.txn ?? e)) ?? 0) + e.amount);
  const rows = [...by].filter(([, v]) => v >= 1).sort((a, b) => Number(a[0] === ME) - Number(b[0] === ME) || b[1] - a[1]);
  if (!rows.length) return null;
  const name = (id: string) => whoName(people, id);
  return (
    <Card title="Who it was for">
      <SplitBar label="Who it was for" parts={rows.map(([id, value], i) => ({ label: name(id), value, color: SHADES[i % SHADES.length] }))} />
      <dl className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-[15px]">{rows.map(([id, v], i) => <div key={id} className="flex items-center gap-2"><span aria-hidden className={`h-2.5 w-2.5 rounded ${SHADES[i % SHADES.length]}`} /><dt className="text-bf-muted">{name(id)}</dt><dd className="font-extrabold tabular-nums">{rs(v)}</dd></div>)}</dl>
    </Card>
  );
}
