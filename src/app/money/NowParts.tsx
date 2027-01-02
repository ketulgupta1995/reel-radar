"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { MoneyData } from "@/lib/money/moneyNow";
import { stillFree } from "@/lib/money/moneyPlan";
import { tips } from "@/lib/money/moneyTips";
import { everything, yearChange, yearTotals } from "@/lib/money/moneyWealth";
import { daysInMonth, monthOf, shiftMonth } from "@/lib/money/savingsMath";
import { BalanceBox } from "./BalanceBox";
import { LineGraph, Ring } from "./charts";
import { MoneyIcon } from "./MoneyIcon";
import { Btn, Card, COLORS, Legend, Muted, Row, Rows, TextLink } from "./ui";
import { dayMonth, monthName, ordinal, rs, worded } from "./format";
import { TIP_ICON, sayTip } from "./suggestions/words";

// ---------------- What you can spend ----------------

export function CanSpend({ data }: { data: MoneyData }) {
  const f = stillFree(data);
  const { plan, amount } = f;
  const over = amount !== null && amount <= -1;
  const less = plan.goal && plan.left !== null && plan.left < 0 ? plan.goal + plan.left : null;
  const day = Number(data.today.slice(8));
  let words: ReactNode = null;
  if (amount === null) words = <>Say what you want to save each month, or type your bank balance, and this shows what you can spend.</>;
  else if (less !== null) words = less > 0 ? <>That still saves about <b className="text-bf-ink">{rs(less)}</b> of the {rs(plan.goal!)} you wanted.</> : <>At this rate nothing is saved this month.</>;
  else if (over) words = <>Your bank’s everyday money doesn’t cover what is still to pay.</>;
  else if (f.by === "bank" && plan.left !== null) words = <>That’s what your bank’s everyday money has free. Your plan has {rs(plan.left)} left.</>;
  else if (f.state === "fast") words = <span className="text-gold">A bit fast for the {ordinal(day)}.</span>;
  const perDay = Math.round(f.perDay / 100) * 100 || f.perDay;
  return (
    <section aria-label={monthName(plan.month)} className="flex flex-col items-center gap-3.5 text-center lg:rounded-[26px] lg:bg-bf-s1 lg:p-7">
      <Ring
        label={`${monthName(plan.month)}’s money`}
        slices={[{ label: "Spent", value: plan.spent, ink: "text-mn-ash" }, { label: "Bills to come", value: plan.toCome, ink: "text-mn-blue" }, { label: "Can spend", value: Math.max(0, amount ?? 0), ink: "text-gold" }]}
      >
        <span className="text-[15px] text-bf-muted">{over ? "Over by" : "Can spend"}</span>
        <span className={`max-w-full whitespace-nowrap font-extrabold leading-tight tracking-tight tabular-nums ${amount !== null && Math.abs(amount) >= 1e6 ? "text-[28px]" : "text-[38px]"} ${over ? "text-bf-late" : "text-gold"}`}>{amount === null ? "–" : rs(Math.abs(amount))}</span>
        <span className="text-[15px] text-bf-muted">until {dayMonth(`${plan.month}-${daysInMonth(plan.month)}`)}</span>
        {!over && f.perDay > 0 && <b className="text-[15px] tabular-nums">{rs(perDay)} a day</b>}
      </Ring>
      <Legend parts={[{ label: "Spent", value: plan.spent, color: COLORS.grey }, ...(plan.toCome > 0 ? [{ label: "Bills to come", value: plan.toCome, color: COLORS.bills }] : [])]} />
      {words && <p role="note" className="max-w-sm text-[15px] text-bf-muted">{words}</p>}
      <div className="flex flex-wrap justify-center gap-x-6 py-2">
        <TextLink href="/money/worked">How it’s worked out <MoneyIcon name="next" size={16} className="ml-1" /></TextLink>
        {plan.goal === undefined && <TextLink href="/money/plan">Set an amount to save</TextLink>}
      </div>
    </section>
  );
}

// ---------------- Everything you have ----------------

// "in 12 months", or "since August" when the records are younger.
export const sinceWords = (since: string, today: string) => (since === shiftMonth(monthOf(today), -12) ? "in 12 months" : `since ${monthName(since)}`);

export function YouHave({ data }: { data: MoneyData }) {
  const total = everything(data);
  const year = yearChange(data);
  if (!total) return <Card label="You have"><Muted>Add each bank account, FD and fund once, and this shows everything you have.</Muted><Btn look="main" wide href="/money/savings">Add what you have</Btn></Card>;
  const up = !!year && year.change >= 0;
  return (
    <section aria-label="You have">
      <Link href="/money/savings" className="flex items-center gap-4 rounded-[22px] bg-bf-s1 p-[18px] hover:bg-bf-s2">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-bf-muted">You have</span>
          <span title={rs(total)} className="block text-[30px] font-extrabold leading-tight tracking-tight">{worded(total)}</span>
          {year && <span className={`block text-[13px] font-bold ${up ? "text-emerald-300" : "text-bf-late"}`}><span aria-hidden>{up ? "▲" : "▼"}</span> <span className="sr-only">{up ? "Up" : "Down"}</span> {worded(Math.abs(year.change))} {sinceWords(year.since, data.today)}</span>}
        </span>
        <span className="w-[116px] shrink-0"><LineGraph values={yearTotals(data)} label="Your total, month by month" className="h-14" /></span>
      </Link>
    </section>
  );
}

// ---------------- What to do ----------------

export function Suggestions({ data }: { data: MoneyData }) {
  if (!tips(data).open.length) return null;
  return (
    <Card title="Suggestions" right={<TextLink href="/money/suggestions">See all</TextLink>}>
      <TipRows data={data} most={3} />
    </Card>
  );
}
export const TipRows = ({ data, most }: { data: MoneyData; most?: number }) => (
  <Rows>
    {tips(data).open.slice(0, most).map((t) => {
      const { title, sub } = sayTip(t);
      return <Row key={t.id} icon={TIP_ICON[t.id]} title={title} sub={sub} href={`/money/suggestions/${t.id}`} />;
    })}
  </Rows>
);

// ---------------- No balance yet ----------------

export function NoBalance({ data, onSaved }: { data: MoneyData; onSaved: () => void }) {
  const account = data.savings.holdings.find((h) => h.spend === "bank" && !h.archivedMonth);
  return (
    <Card title="What’s in your bank now?" tone="gold">
      <Muted>One number is enough. After that, importing your bank statement keeps everything right.</Muted>
      {account ? <BalanceBox kind="bank" label={`Balance in ${account.name}`} button="Save balance" onSaved={onSaved} /> : <Btn look="main" wide href="/money/balance">Pick the account you spend from</Btn>}
    </Card>
  );
}
