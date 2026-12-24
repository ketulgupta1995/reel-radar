"use client";

import { useState } from "react";
import Link from "next/link";
import { keepEach, keptRows, keptTotal, savingAccounts, slabTax, yearAhead } from "@/lib/moneyNow";
import { categoryOf, categoryTotals, dueIn12, fdMatured, freeSavings, fyInterest, monthOf, monthTotals, monthsBetween, renewalPrompts, shiftMonth, taxDue, termEnd } from "@/lib/savingsMath";
import { AccountForm } from "../AccountForm";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet } from "../shared";
import { Big, Btn, Card, Chips, Kicker, LOOK, Muted, Row, Rows, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { monthName, monthShort, rs, short } from "../format";
import { BigRow, EndingChoice, Pairs, RenewalAsk } from "./parts";

const EXTRA = ["0", "5000", "10000"] as const;
const COUNT = ["", "your big expense", "both big expenses", "all three big expenses", "all four big expenses", "all five big expenses"];
const DECIDE_DAYS = 100; // how long before an FD ends to ask about it

// Am I getting ahead? What you have, where it's heading, and what is coming.
export default function FuturePage() {
  const { data, reload } = useMoney();
  const [extra, setExtra] = useState<(typeof EXTRA)[number]>("0");
  const [adding, setAdding] = useState(false);
  if (!data) return <MoneyShell active="future" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const accounts = savingAccounts(data);
  const totals = monthTotals(accounts, savings.snapshots, today);
  const total = totals.at(-1)?.total ?? 0;
  const then = totals.length > 12 ? totals[totals.length - 13] : totals[0];
  const back = totals.length ? monthsBetween(then.month, month) : 0;
  const ahead = yearAhead(data, total, Number(extra));
  const big = savings.expenses.filter((e) => !e.paidOn && e.due <= shiftMonth(month, 12)).length;
  const byKind = categoryTotals(accounts, savings.snapshots, month, savings.categories);
  const due = dueIn12(savings.expenses, month);
  const tax = taxDue(fyInterest(accounts, savings.snapshots, today), slabTax(data.settings));
  const rows = keptRows(data);
  const soon = new Date(Date.parse(today) + DECIDE_DAYS * 86400000).toISOString().slice(0, 10);
  const ending = accounts.filter((h) => {
    if (!h.fd || h.fd.autoRenew || h.archivedMonth || h.renewedTo) return false;
    const end = termEnd(h.fd, today, 0);
    return !!end && (fdMatured(h.fd, today) || (!h.useAtEnd && end.date <= soon));
  });

  const buttons = <><Btn href="/money/savings/history">Past months</Btn><Btn look="main" href="/money/savings/update">Record {monthName(month)}</Btn></>;
  const head = (body?: React.ReactNode) => (
    <MoneyShell active="future" title="Future" kicker="Am I getting ahead?" right={<><span className="hidden gap-2 lg:flex">{accounts.length > 0 && buttons}</span><Link href="/money/accounts" aria-label="Accounts" className={`${LOOK.plain} w-11 !px-0 lg:hidden`}><MoneyIcon name="wallet" /></Link></>}>
      {body}
      {adding && <Sheet title="Add an account" onClose={() => setAdding(false)}><AccountForm categories={savings.categories} today={today} onSaved={() => { setAdding(false); reload(); }} /></Sheet>}
    </MoneyShell>
  );
  const bigCard = (
    <Card title="Big expenses ahead" right={<TextLink href="/money/savings/expenses">Open</TextLink>}>
      {rows.length ? (
        <>
          <Muted>{rs(keptTotal(data))} kept so far. Keep {rs(keepEach(data))} a month and each is ready on time.</Muted>
          <ul className="space-y-4">{rows.slice(0, 5).map((e) => <BigRow key={e.id} e={e} today={today} />)}</ul>
        </>
      ) : (
        <Muted>Insurance, a trip, a new phone: add them, and a little is kept for each from every salary.</Muted>
      )}
    </Card>
  );
  if (!accounts.length)
    return head(
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <Card title="Add what you have saved"><Muted>FDs, funds, PPF, gold: add each once. FDs are worked out for you; the rest you type once a month. Then this shows how they grow and where they’re heading.</Muted><Btn look="main" wide onClick={() => setAdding(true)}><MoneyIcon name="plus" size={18} /> Add an account</Btn></Card>
        {bigCard}
      </div>
    );

  return head(
    <>
      {renewalPrompts(accounts, month).map((p) => <RenewalAsk key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />)}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Card label="All your savings">
            <Kicker>All your savings</Kicker>
            <Big>{rs(total)}</Big>
            {back > 0 && <p className="text-[15px]"><b className={total >= then.total ? "text-emerald-300" : "text-bf-late"}>{total >= then.total ? "Up" : "Down"} {rs(Math.abs(total - then.total))}</b> in {back} month{back === 1 ? "" : "s"}</p>}
            <Chart past={totals.slice(-13)} ahead={ahead.series} month={month} />
            <div className="grid grid-cols-2 gap-2 lg:hidden"><Btn look="main" href="/money/savings/update">Record {monthShort(month)}</Btn><Btn href="/money/savings/history">Past months</Btn></div>
          </Card>
          <Card label="In 12 months">
            <div>
              <Muted>In 12 months, about</Muted>
              <Big tone="gold">{rs(Math.round(ahead.end / 100) * 100)}</Big>
              <p className="mt-1 text-sm text-bf-muted">{big > 0 && `After ${COUNT[big] ?? `all ${big} big expenses`}. `}{short(ahead.real)} in today’s money.</p>
            </div>
            <Muted>What if you saved more each month?</Muted>
            <Chips label="Saving more each month" value={extra} onChange={setExtra} options={EXTRA.map((id) => ({ id, label: id === "0" ? "As planned" : `+₹${Number(id).toLocaleString("en-IN")}` }))} />
            <Muted>An estimate: it assumes your plan and today’s returns hold.</Muted>
          </Card>
          {ending.length > 0 && <Card title={ending.length === 1 ? "A decision coming up" : "Decisions coming up"}>{ending.map((h) => <EndingChoice key={h.id} h={h} data={data} onDone={reload} />)}</Card>}
        </div>
        <div className="space-y-4 lg:space-y-5">
          <Card title="Free savings">
            <Big tone={freeSavings(total, due, tax) < 0 ? "late" : "good"}>{rs(freeSavings(total, due, tax))}</Big>
            <Pairs rows={[["All savings", rs(total)], ["Big expenses in 12 months", `− ${rs(due)}`], ["Tax due on interest so far", `− ${rs(tax)}`]]} />
          </Card>
          {bigCard}
          <Card title="What it’s made of" right={<TextLink href="/money/accounts">Accounts</TextLink>}>
            <Rows>{savings.categories.filter((c) => accounts.some((h) => !h.archivedMonth && categoryOf(h, savings.categories) === c.id)).map((c) => ({ c, v: byKind[c.id] ?? 0 })).sort((a, b) => b.v - a.v).map(({ c, v }) => <Row key={c.id} icon={KIND_ICON[c.id] ?? "bank"} title={c.name} value={rs(v)} />)}</Rows>
            <Btn wide href="/money/savings/details">Banks, tax and growth in detail</Btn>
          </Card>
        </div>
      </div>
    </>
  );
}

const KIND_ICON: Record<string, "grow" | "bank" | "wallet"> = { "mutual-funds": "grow", shares: "grow", gold: "grow", bank: "wallet" };

// The last 12 months as a line, and the next 12 dashed.
function Chart({ past, ahead, month }: { past: { month: string; total: number }[]; ahead: number[]; month: string }) {
  const all = [...past.map((p) => p.total), ...ahead];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const pad = (hi - lo || hi || 1) * 0.08;
  const y = (v: number) => 300 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 300;
  const steps = past.length - 1 + 12;
  const x = (i: number) => (i * 1000) / steps;
  const line = (list: number[], from: number) => list.map((v, i) => `${i ? "L" : "M"}${x(i + from).toFixed(0)} ${y(v).toFixed(0)}`).join(" ");
  const now = past.length - 1;
  const ends: [string, number][] = [...(now > 0 ? [[past[0].month, past[0].total] as [string, number]] : []), ["Now", past[now].total], [shiftMonth(month, 12), ahead[12]]];
  return (
    <div>
      <svg role="img" aria-label={`Savings: ${ends.map(([m, v]) => `${m === "Now" ? "now" : `${monthShort(m)} ${m.slice(0, 4)}`} ${short(v)}`).join(", ")}`} viewBox="0 0 1000 300" preserveAspectRatio="none" className="h-[150px] w-full text-gold lg:h-[260px]">
        {now > 0 && <path d={`${line(past.map((p) => p.total), 0)} L${x(now)} 300 L0 300 Z`} fill="currentColor" opacity=".16" />}
        <path d={`M${x(now)} 0V300`} className="stroke-bf-muted" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {now > 0 && <path d={line(past.map((p) => p.total), 0)} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />}
        <path d={line(ahead, now)} fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="7 6" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-2 flex justify-between text-[13px] text-bf-muted">
        {ends.map(([m, v], i) => <span key={m} className={i === 0 ? "" : i === ends.length - 1 ? "text-right" : "text-center"}>{m === "Now" ? m : `${monthShort(m)} ${m.slice(0, 4)}`}<br /><b className={i === ends.length - 1 ? "text-gold" : "text-bf-ink"}>{short(v)}</b></span>)}
      </div>
    </div>
  );
}
