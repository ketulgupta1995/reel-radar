"use client";

import { useState } from "react";
import type { Statement } from "@/lib/money/gpayStatement";
import { planImport, type CategoryId, type Txn } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import { MoneyIcon } from "../MoneyIcon";
import { Bar, Big, Btn, Card, Kicker, Muted, Row, Rows } from "../ui";
import { day, inr, rs } from "../format";
import { categoryName } from "../words";

const BIGGEST = 5;
const times = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

// Someone else's statement, only to look at: what they spent and on what. It lives in this page's memory; nothing is
// saved, synced or learned, and closing it forgets it.
export function Look({ statement, person, whose, data, more, onClose }: { statement: Statement; person: string; whose: string; data: MoneyData; more: number; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const txns = planImport(statement.rows, person, data.settings, new Set(), statement.app).map((r) => r.txn);
  const spent = txns.filter((t) => t.kind === "spend" || t.kind === "refund");
  const worth = (t: Txn) => (t.kind === "refund" ? -t.amount : t.amount);
  const by = new Map<CategoryId, { amount: number; count: number }>();
  for (const t of spent) by.set(t.category, { amount: (by.get(t.category)?.amount ?? 0) + worth(t), count: (by.get(t.category)?.count ?? 0) + 1 });
  const rows = [...by].sort((a, b) => b[1].amount - a[1].amount);
  const top = rows[0]?.[1].amount ?? 0;
  const bought = spent.filter((t) => t.kind === "spend").sort((a, b) => b.amount - a.amount);
  const listed = all ? [...spent].sort((a, b) => b.date.localeCompare(a.date)) : bought.slice(0, BIGGEST);
  const sent = txns.filter((t) => t.kind === "transfer" && t.dir === "out").reduce((n, t) => n + t.amount, 0);
  const dates = txns.map((t) => t.date).sort();
  const { from, to } = statement.period ?? { from: dates[0], to: dates.at(-1) };
  return (
    <>
      <header>
        {from && to && <p className="mb-1 text-[13px] text-bf-muted">{day(from)} to {day(to)}</p>}
        <h1 className="break-words text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">{whose} statement</h1>
      </header>
      <p role="status" className="flex items-center gap-3 rounded-2xl border border-gold px-4 py-3 text-sm"><span className="text-gold"><MoneyIcon name="eye" size={22} /></span><span><b>Only looking.</b> Nothing is saved or added to your spending.</span></p>
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Card label="Spent">
            <Kicker>Spent</Kicker>
            <Big>{rs(spent.reduce((n, t) => n + worth(t), 0))}</Big>
            <Muted>{times(spent.length)}{sent >= 1 && `. Another ${rs(sent)} went to family or savings and isn’t in it`}</Muted>
          </Card>
          {rows.length > 0 && (
            <Card title="Where it went">
              <Rows>{rows.map(([id, r]) => <Row key={id} icon={id} title={categoryName(id)} sub={<><Bar value={r.amount} max={top} label={`${categoryName(id)}: ${rs(r.amount)}`} />{times(r.count)}</>} value={rs(r.amount)} />)}</Rows>
            </Card>
          )}
        </div>
        {listed.length > 0 && (
          <Card title={all ? "Every payment" : "Biggest payments"}>
            <Rows>{listed.map((t) => <Row key={t.id} icon={t.category} title={t.payee} sub={day(t.date)} value={`${t.kind === "refund" ? "+" : ""}${inr(t.amount)}`} />)}</Rows>
            {spent.length > BIGGEST && <Btn wide onClick={() => setAll(!all)}>{all ? "Only the biggest" : `See all ${spent.length}`}</Btn>}
          </Card>
        )}
      </div>
      <Btn look="main" wide onClick={onClose}>Close and forget it{more > 0 && ", then the next file"}</Btn>
    </>
  );
}
