"use client";

import { useState } from "react";
import { peopleOf, type CategoryId, type Txn } from "@/lib/money/money";
import { monthFlow, priceChanges, type MoneyData, type MonthFlow } from "@/lib/money/moneyNow";
import { monthPlan } from "@/lib/money/moneyPlan";
import { EditPayment } from "../../EditPayment";
import { MoneyShell, Sheet } from "../../shared";
import { Bar, COLORS, Card, Muted, Rows, TextLink } from "../../ui";
import { useMoney } from "../../useMoney";
import { day, rs } from "../../format";
import { TxnRow, about, categoryName } from "../../words";
import { spendingLink, useSeen } from "../address";
import { nameIn } from "../parts";

// A month's limits, its one-offs, and the bills that changed.
export default function LimitsPage() {
  const { data, reload } = useMoney();
  const { seenIn } = useSeen();
  const [editing, setEditing] = useState<Txn | null>(null);
  if (!data) return <MoneyShell active="month" />;
  const { month, who, now } = seenIn(data);
  const flow = monthFlow(data, month);
  const people = peopleOf(data.settings);
  const prices = priceChanges(data, month);
  return (
    <MoneyShell active="month" wide={false} title="Limits and one-offs" kicker={nameIn(month, now)} back={{ href: spendingLink("/money/month/compare", { month, who }, now), label: "Compare" }}>
      <Limits data={data} flow={flow} />
      {flow.oneOffTxns.length > 0 && (
        <Card title="One-offs">
          <Rows>{flow.oneOffTxns.map((t) => <TxnRow key={t.id} t={t} sub={about(t, data.settings, day(t.date))} onOpen={() => setEditing(t)} />)}</Rows>
          <Muted>Counted here, but {flow.oneOffTxns.length === 1 ? "it doesn’t" : "they don’t"} make a normal month look expensive.</Muted>
        </Card>
      )}
      {!flow.oneOffTxns.length && <Muted>No one-offs in {nameIn(month, now)}. Switch “One-off” on in a big, rare payment, and it stops counting towards your usual.</Muted>}
      {prices.length > 0 && (
        <Card title="Bills that changed" right={<TextLink href="/money/bills">All bills</TextLink>}>
          {prices.map((c) => <p key={c.item.id} className={`text-sm ${c.now > c.was ? "text-bf-late" : "text-emerald-300"}`}>{c.item.name} went {c.now > c.was ? "up" : "down"} from {rs(c.was)} to {rs(c.now)}.</p>)}
        </Card>
      )}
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
    <Card title="Your limits" right={<TextLink href="/money/settings">Add or change</TextLink>}>
      {budget === null && !limits.length && <Muted>No limits set. Say what you want to save each month, and the rest is what you can spend.</Muted>}
      {limits.map((l) => line(categoryName(l.id), l.limit, l.limit - (flow.all[l.id] ?? 0)))}
      {budget !== null && line("Everything, with bills", budget, left!)}
      {budget !== null && toCome > 0 && <Muted>Bills still to come are counted in it.</Muted>}
    </Card>
  );
}
