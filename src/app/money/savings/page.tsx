"use client";

import { useState } from "react";
import { futureAccounts, keepEach, keptRows, keptTotal, savingAccounts, yearAhead, type MoneyData } from "@/lib/moneyNow";
import { howSoon } from "@/lib/moneySpend";
import { fdMatured, monthOf, monthTotals, monthsBetween, renewalPrompts, shiftMonth, termEnd } from "@/lib/savingsMath";
import type { BigExpense } from "@/lib/savings";
import { AccountForm } from "../AccountForm";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet } from "../shared";
import { Btn, COLORS, Card, Chips, Muted, SplitBar, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { listed, monthShort, rs, short } from "../format";
import { ExpenseForm } from "./ExpenseForm";
import { BigRow, EndingChoice, RenewalAsk } from "./parts";

const EXTRA = ["0", "5000", "10000"] as const;
const COUNT = ["", "your big expense", "both big expenses", "all three big expenses", "all four big expenses", "all five big expenses"];
const DECIDE_DAYS = 100; // how long before an FD ends to ask about it

// Am I getting ahead? What you have, where it's heading, and what is coming.
export default function FuturePage() {
  const { data, reload } = useMoney();
  const [extra, setExtra] = useState<(typeof EXTRA)[number]>("0");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<BigExpense | null>(null);
  if (!data) return <MoneyShell active="future" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const accounts = savingAccounts(data);
  const own = futureAccounts(data); // without the account you spend from
  const spendsFrom = own.length < accounts.length;
  const totals = monthTotals(own, savings.snapshots, today);
  const total = totals.at(-1)?.total ?? 0;
  const then = totals.length > 12 ? totals[totals.length - 13] : totals[0];
  const back = totals.length ? monthsBetween(then.month, month) : 0;
  const ahead = yearAhead(data, total, Number(extra));
  const big = savings.expenses.filter((e) => !e.paidOn && e.due <= shiftMonth(month, 12)).length;
  const rows = keptRows(data);
  const soon = new Date(Date.parse(today) + DECIDE_DAYS * 86400000).toISOString().slice(0, 10);
  const ending = accounts.filter((h) => {
    if (!h.fd || h.fd.autoRenew || h.archivedMonth || h.renewedTo) return false;
    const end = termEnd(h.fd, today, 0);
    return !!end && (fdMatured(h.fd, today) || (!h.useAtEnd && end.date <= soon));
  });

  const head = (body?: React.ReactNode) => (
    <MoneyShell active="future" title="Future" kicker="Your savings" right={accounts.length > 0 && <><span className="hidden lg:block"><Btn href="/money/savings/history">Past months</Btn></span><Btn look="main" href="/money/savings/update">Record {monthShort(month)}</Btn></>}>
      {body}
      {adding && <Sheet title="Add an account" onClose={() => setAdding(false)}><AccountForm categories={savings.categories} today={today} onSaved={() => { setAdding(false); reload(); }} /></Sheet>}
      {editing && <Sheet title={editing.name} onClose={() => setEditing(null)}><ExpenseForm data={data} expense={editing} onSaved={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
  const bigCard = (
    <Card title="Big expenses ahead" right={<TextLink href="/money/savings/expenses">Open</TextLink>}>
      {rows.length ? (
        <>
          <Muted>{rs(keptTotal(data))} kept so far. Keep {rs(keepEach(data))} a month and each is ready on time.</Muted>
          <ul className="space-y-4">{rows.slice(0, 5).map((e) => <BigRow key={e.id} e={e} today={today} onEdit={() => setEditing(savings.expenses.find((x) => x.id === e.id)!)} />)}</ul>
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
          <Card label="Your savings">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[44px] font-black leading-none tracking-tight tabular-nums [font-stretch:112%] lg:text-6xl"><span title={rs(total)}>{short(total)}</span></h2>
              {back > 0 && <p className="shrink-0 text-right text-[13px] text-bf-muted"><b className={`block text-[15px] ${total >= then.total ? "text-emerald-300" : "text-bf-late"}`}>{total >= then.total ? "Up" : "Down"} {short(Math.abs(total - then.total))}</b> in {back === 12 ? "a year" : `${back} month${back === 1 ? "" : "s"}`}</p>}
            </div>
            <Chart past={totals.length ? totals.slice(-13) : [{ month, total }]} ahead={ahead.series} month={month} />
            <Chips label="Saving more each month" value={extra} onChange={setExtra} options={EXTRA.map((id) => ({ id, label: id === "0" ? "As planned" : `+₹${Number(id).toLocaleString("en-IN")}` }))} />
            <Muted>In a year, about {short(ahead.end)}{big > 0 && ` after ${COUNT[big] ?? `all ${big} big expenses`}`}: {short(ahead.real)} in today’s money. An estimate, if your plan and today’s returns hold.{spendsFrom && " The account you spend from isn’t counted."}</Muted>
            <div className="lg:hidden"><Btn wide href="/money/savings/history">Past months</Btn></div>
          </Card>
          {ending.length > 0 && <Card title={ending.length === 1 ? "A decision coming up" : "Decisions coming up"}>{ending.map((h) => <EndingChoice key={h.id} h={h} data={data} onDone={reload} />)}</Card>}
        </div>
        <div className="space-y-4 lg:space-y-5">
          <HowSoon data={data} />
          {bigCard}
          <Btn wide href="/money/savings/details">Banks, tax and growth in detail</Btn>
        </div>
      </div>
    </>
  );
}

const SOON = {
  days: { title: "Within days", color: COLORS.kept },
  early: { title: "Early, with a penalty", color: COLORS.bills },
  locked: { title: "Locked for years", color: COLORS.grey },
};

// How much of it could be in your bank this week, and how long that would last.
function HowSoon({ data }: { data: MoneyData }) {
  const { groups, months } = howSoon(data);
  if (!groups.length) return null;
  const names = (list: string[]) => listed(list.length > 3 ? [...list.slice(0, 2), `${list.length - 2} more`] : list);
  return (
    <Card title="How soon can you use it?" right={<TextLink href="/money/accounts">Accounts</TextLink>}>
      <SplitBar label="How soon" parts={groups.map((g) => ({ label: SOON[g.id].title, value: g.value, color: SOON[g.id].color }))} />
      <ul className="space-y-3">
        {groups.map((g) => (
          <li key={g.id} className="flex gap-3 text-[15px]">
            <span aria-hidden className={`mt-1.5 h-3 w-3 shrink-0 rounded ${SOON[g.id].color}`} />
            <div className="min-w-0 flex-1"><b>{SOON[g.id].title}</b><div className="break-words text-[13px] text-bf-muted">{names(g.names)}</div></div>
            <b className="shrink-0 tabular-nums">{rs(g.value)}</b>
          </li>
        ))}
      </ul>
      {months !== null && months > 0 && <Muted>The money you can use within days would cover <b className="text-bf-ink">about {months < 1.5 ? (months < 0.75 ? "half a month" : "a month") : `${Math.round(months)} months`}</b> of your bills and spending.</Muted>}
    </Card>
  );
}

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
