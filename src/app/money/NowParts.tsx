"use client";

import { useState, type ReactNode } from "react";
import { setValue, valueOf } from "@/lib/money/money";
import { monthOf, shiftMonth } from "@/lib/money/savingsMath";
import type { MoneyData } from "@/lib/money/moneyNow";
import { checkIn, stillFree } from "@/lib/money/moneyPlan";
import { tips } from "@/lib/money/moneyTips";
import { everything, targetPlan, yearChange, type YearChange } from "@/lib/money/moneyWealth";
import { BalanceBox } from "./BalanceBox";
import { MoneyIcon } from "./MoneyIcon";
import { formatAmount, parseAmount } from "./savings/amount";
import { Bar, Big, Btn, Card, Field, Kicker, LineLink, Muted, TextLink, Tile } from "./ui";
import { dayMonth, dayName, monthName, monthYear, rs, short, worded } from "./format";
import { TIP_ICON, sayTip } from "./suggestions/words";

// ---------------- Everything you have ----------------

export function Wealth({ data, onChange }: { data: MoneyData; onChange: () => void }) {
  const total = everything(data);
  const year = yearChange(data);
  return (
    <Card label="Everything you have">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-16 lg:p-3">
        <div className="min-w-0 space-y-3">
          <Kicker>Everything you have</Kicker>
          <div title={rs(total)}><Big size="lg">{short(total)}</Big></div>
          {total > 0 && year && <Year y={year} today={data.today} />}
          {total === 0 && <><Muted>Add each bank account, FD and fund once, and this shows them together.</Muted><Btn look="main" href="/money/savings">Add what you have</Btn></>}
        </div>
        <div className="min-w-0 space-y-3 border-t border-bf-line/60 pt-4 lg:border-0 lg:pt-0"><Goal data={data} onChange={onChange} /></div>
      </div>
    </Card>
  );
}

function Year({ y, today }: { y: YearChange; today: string }) {
  const since = y.since === `${Number(today.slice(0, 4)) - 1}-12` ? "this year" : y.since === shiftMonth(today.slice(0, 7), -12) ? "in the last 12 months" : `since ${monthName(y.since)}`;
  const saved = y.saved >= 0 ? `${short(y.saved)} you saved` : `${short(-y.saved)} you took out`;
  const earned = y.earned >= 0 ? `${short(y.earned)} it earned` : `${short(-y.earned)} lost to falling prices`;
  return (
    <p className="text-[15px] text-bf-muted">
      <b className={y.change >= 0 ? "text-emerald-300" : "text-bf-late"}>{y.change >= 0 ? "Up" : "Down"} {short(Math.abs(y.change))} {since}</b>: {saved} and {earned}.
    </p>
  );
}

function Goal({ data, onChange }: { data: MoneyData; onChange: () => void }) {
  const t = targetPlan(data);
  if (!t || !valueOf(data.settings, "goal")) return <SetGoal data={data} onChange={onChange} />;
  const pct = Math.floor(t.share * 100);
  return (
    <>
      <div className="flex justify-between gap-3 text-[15px]"><span className="text-bf-muted">{t.reached ? "You’re there" : `${pct}% of the way`}</span><b>{worded(t.target)}</b></div>
      <Bar value={t.share} max={1} label={`${pct}% of the way to ${worded(t.target)}`} />
      <p className="text-[15px] text-bf-muted">
        {t.reached ? <>You reached your target. <TextLink href="/money/settings">Set a new one</TextLink></> : t.month ? <>You’d get there in <b className="text-bf-ink">{monthYear(t.month)}</b>{t.raise > 0 && <> if your salary rises {t.raise}% a year, or {t.flat ? <>in <b className="text-bf-ink">{monthYear(t.flat)}</b></> : "not within 60 years"} if it never does</>}.</> : "At this pace it’s more than 60 years away. Saving more each month brings it closer."}
      </p>
      {!t.reached && <Muted>In today’s prices, with your big expenses taken off.</Muted>}
      <TextLink href="/money/what-if">What if you save more, buy something big or stop earning?</TextLink>
    </>
  );
}

// The three amounts everything else follows from. Asked in place until they are there.
function SetGoal({ data, onChange }: { data: MoneyData; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const start = (key: string) => { const n = valueOf(data.settings, key); return n ? formatAmount(n) : ""; };
  const [target, setTarget] = useState(start("target"));
  const [goal, setGoal] = useState(start("goal"));
  const [home, setHome] = useState(start("budget:home"));
  const [tried, setTried] = useState(false);
  if (!open) return <><p className="text-[15px]"><b>What are you aiming for?</b> <span className="text-bf-muted">A total to reach and an amount to save each month. Then this says when you’ll get there.</span></p><Btn look="main" onClick={() => setOpen(true)}>Set a target</Btn></>;
  const amounts = [target, goal].map(parseAmount);
  const homeAmount = home.trim() ? parseAmount(home) : undefined;
  const bad = (n: number | null | undefined) => (tried && !n ? "Type an amount, like 60,000." : undefined);
  const save = () => {
    setTried(true);
    if (!amounts[0] || !amounts[1] || homeAmount === null) return;
    setValue("target", amounts[0]);
    setValue("goal", amounts[1]);
    setValue("budget:home", homeAmount);
    onChange();
  };
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Field label="Total to reach" inputMode="decimal" autoFocus placeholder="1,00,00,000" value={target} onChange={setTarget} error={bad(amounts[0])} note={amounts[0] ? worded(amounts[0]) : undefined} />
      <Field label="Save each month" inputMode="decimal" value={goal} onChange={setGoal} error={bad(amounts[1])} />
      <Field label="Of the rest, for the family each month" inputMode="decimal" value={home} onChange={setHome} error={tried && homeAmount === null ? "Type an amount, or leave it blank." : undefined} note="Groceries, bills, classes. You can leave it blank." />
      <Btn look="main" wide type="submit">Save</Btn>
    </form>
  );
}

// ---------------- This month ----------------

const STATE = { good: ["On track", "text-emerald-300"], fast: ["A bit fast", "text-gold"], over: ["Over", "text-bf-late"] } as const;

export function ThisMonth({ data }: { data: MoneyData }) {
  const f = stillFree(data);
  const { plan } = f;
  const [word, tone] = STATE[f.state];
  const over = f.amount !== null && f.amount <= -1;
  const less = plan.goal && plan.left !== null && plan.left < 0 ? plan.goal + plan.left : null;
  let words: ReactNode = null;
  if (f.amount === null) words = "Say what you want to save each month, or type your bank balance, and this shows what is left.";
  else if (less !== null) words = less > 0 ? <>That still saves about <b className="text-bf-ink">{rs(less)}</b> of the {rs(plan.goal!)} you wanted.</> : "At this rate nothing is saved this month.";
  else if (over) words = "Your bank’s everyday money doesn’t cover what is still to pay.";
  else if (plan.goal && plan.budget !== null) words = f.by === "plan" ? <>Stay within that and you’ll save your <b className="text-bf-ink">{rs(plan.goal)}</b> this month.</> : <>That’s what your bank’s everyday money has free. Your plan has {rs(plan.left!)} left.</>;
  return (
    <Card title={monthName(plan.month)} right={f.amount !== null && <span className={`text-sm font-bold ${tone}`}>{word}</span>}>
      <div className="grid grid-cols-2 gap-2">
        <Tile label="Spent so far" value={rs(plan.spent)} sub={plan.budget !== null ? `of ${rs(plan.budget)}` : undefined} />
        <Tile label={over ? "Over by" : "Still free to spend"} value={f.amount === null ? "–" : rs(Math.abs(f.amount))} tone={over ? "late" : "gold"} sub={!over && f.perDay > 0 ? `about ${rs(Math.round(f.perDay / 100) * 100 || f.perDay)} a day` : undefined} />
      </div>
      {words && <Muted>{words}</Muted>}
      <div className="flex flex-wrap justify-between gap-x-4"><TextLink href="/money/worked">How it’s worked out</TextLink>{plan.goal === undefined && <TextLink href="/money/settings">Set an amount to save</TextLink>}</div>
    </Card>
  );
}

// ---------------- What to do ----------------

export function WorthDoing({ data }: { data: MoneyData }) {
  const { open } = tips(data);
  if (!open.length) return null;
  return (
    <Card title="Worth doing" right={open.length > 3 ? <TextLink href="/money/suggestions">All {open.length}</TextLink> : open.length > 1 && <span className="text-[13px] text-bf-muted">most urgent first</span>}>
      <TipRows data={data} most={3} />
    </Card>
  );
}
export const TipRows = ({ data, most }: { data: MoneyData; most?: number }) => (
  <ul className="divide-y divide-bf-line/60">
    {tips(data).open.slice(0, most).map((t) => {
      const { title, sub } = sayTip(t);
      const { icon, tone } = TIP_ICON[t.id];
      return (
        <li key={t.id} className="flex items-center gap-3.5 py-2.5 first:pt-0 last:pb-0">
          <span className={tone}><MoneyIcon name={icon} size={22} /></span>
          <div className="min-w-0 flex-1 text-[15px]"><b>{title}</b><div className="break-words text-[13px] text-bf-muted">{sub}</div></div>
          <Btn href={`/money/suggestions/${t.id}`} label={`${t.id === "about" ? "Answer" : "See why"}: ${title}`}>{t.id === "about" ? "Answer" : "See why"}</Btn>
        </li>
      );
    })}
  </ul>
);

export function CheckInLine({ data }: { data: MoneyData }) {
  const c = checkIn(data);
  if (!c) return null;
  const name = c.kind === "month" ? `${monthName(monthOf(data.today))} check-in` : "check-in";
  const when = c.next === data.today ? "Today’s check-in" : c.due ? `Your ${name} is waiting` : `Next check-in on ${dayName(c.next)}`;
  return <LineLink href="/money/check-in" icon="clock" tone="gold" title={when} sub={c.next > data.today ? undefined : c.kind === "month" ? "Every account, about 3 minutes" : `Since ${dayMonth(c.next)}`} value={c.numbers === 1 ? "1 number" : `${c.numbers} numbers`} />;
}

// ---------------- No balance yet ----------------

export function NoBalance({ data, onSaved }: { data: MoneyData; onSaved: () => void }) {
  const account = data.savings.holdings.find((h) => h.spend === "bank" && !h.archivedMonth);
  return (
    <Card title="What’s in your bank now?" tone="gold">
      <Muted>One number is enough. After that, one a week keeps everything right.</Muted>
      {account ? <BalanceBox kind="bank" label={`Balance in ${account.name}`} button="Save balance" onSaved={onSaved} /> : <Btn look="main" wide href="/money/balance">Pick the account you spend from</Btn>}
    </Card>
  );
}
