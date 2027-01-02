"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { keepEach, keptRows, savingAccounts, type MoneyData } from "@/lib/money/moneyNow";
import { accountCards, everything, heldGroups, targetPlan, yearChange, yearTotals, type AccountCard } from "@/lib/money/moneyWealth";
import { toRecord } from "@/lib/money/moneyPlan";
import { categoryOf, fdMatured, fdRate, holdingValue, monthOf, renewalPrompts, termEnd } from "@/lib/money/savingsMath";
import type { BigExpense } from "@/lib/money/savings";
import { AccountForm } from "../AccountForm";
import { AddButton } from "../AddPayment";
import { LineGraph } from "../charts";
import { MoneyIcon } from "../MoneyIcon";
import { sinceWords } from "../NowParts";
import { MoneyShell, ROUND, Sheet } from "../shared";
import { Bar, Btn, Card, Muted, Need, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { listed, monthName, monthYear, rs, short, worded } from "../format";
import { ExpenseForm } from "./ExpenseForm";
import { BigRow, EndingChoice, RenewalAsk, nearDate } from "./parts";

const DECIDE_DAYS = 100; // how long before an FD ends to ask about it
const FIRST = 6; // account cards shown before "Show all"

// Your money: everything you have, each account as a card, the last 12 months, the target and the big expenses ahead.
export default function YourMoneyPage() {
  const { data, reload } = useMoney();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<BigExpense | null>(null);
  if (!data) return <MoneyShell active="future" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const accounts = savingAccounts(data);
  const unrecorded = accounts.filter((h) => !h.archivedMonth && !h.fd && holdingValue(h, month, savings.snapshots) <= 0 && !savings.snapshots.some((s) => s.holdingId === h.id));
  const soon = new Date(Date.parse(today) + DECIDE_DAYS * 86400000).toISOString().slice(0, 10);
  const ending = accounts.filter((h) => {
    if (!h.fd || h.fd.autoRenew || h.archivedMonth || h.renewedTo) return false;
    const end = termEnd(h.fd, today, 0);
    return !!end && (fdMatured(h.fd, today) || (!h.useAtEnd && end.date <= soon));
  });
  const groups = heldGroups(data);
  const locked = groups.find((g) => g.id === "locked")?.value ?? 0;
  const usable = groups.reduce((n, g) => n + g.value, 0) - locked;
  const when = [usable > 0 && `${worded(usable)} can be used soon`, locked > 0 && `${worded(locked)} is locked`].filter(Boolean).join(", ");

  const frame = (body: ReactNode) => (
    <MoneyShell
      active="future"
      title="Your money"
      kicker={when || undefined}
      right={
        <>
          {accounts.length > 0 && <><button type="button" aria-label="Add an account" onClick={() => setAdding(true)} className={`${ROUND} lg:hidden`}><MoneyIcon name="plus" /></button><span className="hidden lg:block"><Btn onClick={() => setAdding(true)}><MoneyIcon name="plus" size={18} /> Add account</Btn></span></>}
          <AddButton />
        </>
      }
    >
      {body}
      {adding && <Sheet title="Add an account" onClose={() => setAdding(false)}><AccountForm categories={savings.categories} today={today} onSaved={() => { setAdding(false); reload(); }} /></Sheet>}
      {editing && <Sheet title={editing.name} onClose={() => setEditing(null)}><ExpenseForm data={data} expense={editing} onSaved={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
  const big = <BigExpenses data={data} onEdit={setEditing} />;
  if (!accounts.length)
    return frame(
      <div className="grid items-start gap-3.5 lg:grid-cols-2 lg:gap-5">
        <Card title="Add what you have"><Muted>Bank accounts, FDs, funds, PPF, gold: add each once. FDs are worked out for you; the rest you type once a month. Then this shows what you could use and what is locked.</Muted><Btn look="main" wide onClick={() => setAdding(true)}><MoneyIcon name="plus" size={18} /> Add an account</Btn></Card>
        {big}
      </div>
    );

  return frame(
    <>
      {renewalPrompts(accounts, month).map((p) => <RenewalAsk key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />)}
      {ending.length > 0 && <Card label={ending.length === 1 ? "A decision coming up" : "Decisions coming up"} tone="gold">{ending.map((h) => <EndingChoice key={h.id} h={h} data={data} onDone={reload} />)}</Card>}
      {unrecorded.length > 0 && <Need icon="alert" title={`${listed(unrecorded.map((h) => h.name))} ${unrecorded.length === 1 ? "has" : "have"} no amount yet`} sub={`So ${unrecorded.length === 1 ? "it isn’t" : "they aren’t"} counted`}><Btn wide href="/money/savings/update">Record {monthName(month)}</Btn></Need>}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-5">
        <div className="min-w-0 space-y-3.5 lg:space-y-5">
          <Everything data={data} />
          <Accounts data={data} />
        </div>
        <div className="min-w-0 space-y-3.5 lg:space-y-5">
          <Target data={data} />
          {big}
          <div className="grid grid-cols-2 gap-2.5">
            <Btn href="/money/savings/history">Past months</Btn>
            <Btn href="/money/savings/details">Banks and tax</Btn>
          </div>
          <Btn wide href="/money/savings/update">{toRecord(data)?.waiting === false ? `Change ${monthName(month)}’s amounts` : `Record ${monthName(month)}`}</Btn>
        </div>
      </div>
    </>
  );
}

// The total, its line over the last 12 months, and how much of the rise you put in.
function Everything({ data }: { data: MoneyData }) {
  const total = everything(data);
  const year = yearChange(data);
  const since = year && sinceWords(year.since, data.today);
  return (
    <Card label="You have">
      <div>
        <p className="text-[15px] text-bf-muted">You have</p>
        <p title={rs(total)} className="text-[38px] font-extrabold leading-tight tracking-tight lg:text-[46px]">{worded(total)}</p>
      </div>
      <LineGraph values={yearTotals(data)} label={`Your total, month by month${year ? `, ${year.change < 0 ? "down" : "up"} ${rs(Math.abs(year.change))} ${since}` : ""}`} className="h-24 lg:h-32" />
      {year && (
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-[15px] font-bold">
          <span>{year.saved < 0 ? "You used" : "You saved"} {short(Math.abs(year.saved))}</span>
          <span className={year.earned < 0 ? "text-bf-late" : "text-emerald-300"}>It {year.earned < 0 ? "lost" : "earned"} {short(Math.abs(year.earned))} {since}</span>
        </p>
      )}
    </Card>
  );
}

const PAINTS = [["bg-mn-card-blue", "text-mn-on-blue"], ["bg-mn-card-violet", "text-mn-on-violet"], ["bg-mn-card-brown", "text-mn-on-brown"], ["bg-mn-card-grey", "text-mn-on-grey"], ["bg-mn-card-green", "text-mn-on-green"]];

// Each account as a card, the next one lying over its lower edge.
function Accounts({ data }: { data: MoneyData }) {
  const [all, setAll] = useState(false);
  const cards = accountCards(data);
  const shown = all ? cards : cards.slice(0, FIRST);
  if (!cards.length) return null;
  return (
    <section aria-label="Accounts" className="space-y-3.5">
      <ul className="isolate">
        {shown.map((c, i) => {
          const [bg, ink] = PAINTS[i % PAINTS.length];
          const last = i === shown.length - 1;
          return (
            <li key={c.holding.id} className={`relative ${i ? "-mt-[18px]" : ""}`}>
              <Link href={`/money/savings/holding/${c.holding.id}`} className={`flex items-start gap-3 rounded-[22px] px-5 pt-[18px] hover:brightness-125 ${last ? "pb-[22px]" : "pb-9"} ${bg}`}>
                <span className="min-w-0 flex-1"><b className="block break-words text-lg leading-snug">{c.holding.name}</b><span className={`block text-[13px] ${ink}`}>{about(c, data)}</span></span>
                <b className="shrink-0 text-xl tabular-nums">{short(c.value)}</b>
              </Link>
            </li>
          );
        })}
      </ul>
      {cards.length > FIRST && <Btn wide onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${cards.length}`}</Btn>}
    </section>
  );
}

// The total to reach, how far along it is, and when it gets there.
function Target({ data }: { data: MoneyData }) {
  const plan = targetPlan(data);
  if (!plan) return <Card title="Your target"><Muted>Set a total to reach, and this says when you’d get there.</Muted><Btn wide href="/money/plan">Set a target</Btn></Card>;
  const { target, share, reached, month, flat, raise } = plan;
  const pct = Math.floor(Math.min(1, share) * 100);
  const date = reached ? "You’re there." : month === null ? "Not within 60 years as it stands. Saving more each month brings it closer." : `${monthYear(month)}${raise > 0 && flat !== month ? `, or ${flat === null ? "much later" : monthYear(flat)} without raises` : ""}`;
  return (
    <section aria-label="Your target">
      <Link href="/money/what-if" className="block space-y-3 rounded-[22px] bg-bf-s1 p-[18px] hover:bg-bf-s2">
        <span className="flex items-center justify-between gap-3"><b className="text-lg">Target {worded(target)}</b><span className="flex items-center gap-2 font-bold text-emerald-300">{pct}% <MoneyIcon name="next" size={18} className="text-bf-muted" /></span></span>
        <Bar value={share} max={1} label={`${pct}% of your target`} />
        <span className="block text-[13px] text-bf-muted">{date}</span>
      </Link>
    </section>
  );
}

function BigExpenses({ data, onEdit }: { data: MoneyData; onEdit: (e: BigExpense) => void }) {
  const rows = keptRows(data);
  return (
    <Card title="Big expenses ahead" right={<TextLink href="/money/savings/expenses">{rows.length ? "See all" : "Add one"}</TextLink>}>
      {rows.length ? (
        <>
          <ul className="space-y-4">{rows.slice(0, 5).map((e) => <BigRow key={e.id} e={e} today={data.today} onEdit={() => onEdit(data.savings.expenses.find((x) => x.id === e.id)!)} />)}</ul>
          <Muted>Keep {rs(keepEach(data))} a month and {rows.length === 1 ? "it is" : "each is"} ready on time.</Muted>
        </>
      ) : (
        <Muted>Insurance, a trip, a new phone: add them, and a little is kept for each from every salary.</Muted>
      )}
    </Card>
  );
}

// The line under an account's name: what of it can be spent, when it can be used, or what it did since last month.
function about({ holding: h, value, was, locked, toSpend }: AccountCard, { savings, today }: MoneyData): string {
  if (toSpend !== null) return `${rs(toSpend)} to spend, the rest in its FD`;
  if (h.fd) {
    if (fdMatured(h.fd, today)) return "Ended: renew it or use it";
    const end = termEnd(h.fd, today, 0);
    return `FD at ${fdRate(h.fd, today)}%${end ? `, ends ${nearDate(end.date, today)}` : ""}`;
  }
  if (h.spend === "bank") return "For bills and spending";
  if (locked) return /\bnps\b/i.test(h.name) ? "Locked, mostly until you’re 60" : /\bppf\b/i.test(h.name) ? "Locked until its term ends" : "Locked";
  const d = value - was;
  if (was > 0 && Math.abs(d) >= 1) return `${d > 0 ? "Up" : "Down"} ${rs(Math.abs(d))} this month`;
  return categoryOf(h, savings.categories) === "bank" ? "Savings account" : "The same as last month";
}
