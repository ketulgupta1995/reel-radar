"use client";

import { useState } from "react";
import { peopleOf, reviewQueue, valueOf, type Txn } from "@/lib/money";
import { confirmSalary } from "@/lib/moneyActions";
import { setKept, setTick } from "@/lib/savings";
import { billsToCome, daysFrom, forecast, keptRows, lastPaid, limitLeft, monthFlow, roughFree, statementGaps, takeFromKept, unrecorded, usualBy, type BillRow, type Free, type MoneyData } from "@/lib/moneyNow";
import { monthOf, saveEachMonth, shiftMonth } from "@/lib/savingsMath";
import { BalanceBox } from "./BalanceBox";
import { MoneyIcon } from "./MoneyIcon";
import { parseAmount } from "./savings/amount";
import { Big, Btn, COLORS, Card, Field, Kicker, Muted, Need, Row, Rows, SplitBar, TextLink, type Part } from "./ui";
import { day, monthName, nearDay, rs, weekday } from "./format";
import { APP, TxnRow, about, categoryName, nameOf } from "./words";

export const splitOf = (f: Free): Part[] => [
  { label: "Bills and SIP to come", value: f.billsTotal, color: COLORS.bills },
  { label: "Owed to family", value: f.owedTotal, color: COLORS.family },
  { label: "Kept for big expenses", value: f.kept, color: COLORS.kept },
  { label: "Free to spend", value: Math.max(0, f.free), color: COLORS.free },
];

const Plus = ({ rows }: { rows: [string, string][] }) => (
  <dl className="space-y-2 text-[15px]">
    {rows.map(([a, b]) => (
      <div key={a} className="flex justify-between gap-3">
        <dt className="text-bf-muted">{a}</dt>
        <dd className="font-extrabold tabular-nums">{b}</dd>
      </div>
    ))}
  </dl>
);

// ---------------- The number ----------------

export function Hero({ data, free }: { data: MoneyData; free: Free }) {
  const limit = limitLeft(data);
  const { period: p } = free;
  const spoken = free.billsTotal + free.owedTotal + free.kept;
  const parts = splitOf(free);
  return (
    <Card label="Free to spend">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-center lg:gap-8 lg:p-2">
        <div className="space-y-3">
          <Kicker>{!p.arrived ? "Until your salary comes" : p.set ? "Free to spend until payday" : "Free to spend this month"}</Kicker>
          <Big size="lg" tone="gold">{rs(free.free)}</Big>
          <p className="text-[15px] text-bf-muted">
            {free.perDay !== null ? (
              <>
                <span className="text-bf-ink">About <b>{rs(free.perDay)} a day</b></span> for {p.days} day{p.days === 1 ? "" : "s"}. {p.set ? `Salary comes on ${day(p.until)}.` : ""}
              </>
            ) : (
              <>{monthName(p.payMonth)}’s number starts when you say it has arrived, so a late salary never shows money you don’t have.</>
            )}
          </p>
        </div>
        <div className="space-y-3">
          <p className="text-sm text-bf-muted lg:order-first">You have {rs(free.have)}. {spoken > 0 ? `${rs(spoken)} of it is already spoken for.` : "None of it is spoken for."}</p>
          <SplitBar parts={parts} label="What you have" tall={false} />
          <dl className="hidden grid-cols-2 gap-x-6 gap-y-2 text-sm lg:grid">
            {parts.map((x) => (
              <div key={x.label} className="flex items-center gap-2">
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded ${x.color}`} />
                <dt className="min-w-0 flex-1 text-bf-muted">{x.label}</dt>
                <dd className="font-extrabold tabular-nums">{rs(x.value)}</dd>
              </div>
            ))}
          </dl>
          {limit && limit.left < free.free && (
            <p className="border-t border-bf-line/60 pt-3 text-sm text-bf-muted">
              Your own <b className="text-bf-ink">{rs(limit.limit)} limit</b> for {monthName(monthOf(data.today))}{" "}
              {limit.left >= 0 ? <>leaves less: <b className="text-bf-ink">{rs(limit.left)}</b>, about {rs(limit.perDay)} a day.</> : <>is <b className="text-bf-late">{rs(-limit.left)} over</b>, with bills to come.</>}
            </p>
          )}
          <Btn wide href="/money/worked">See how this is worked out</Btn>
        </div>
      </div>
    </Card>
  );
}

export function RoughNumber({ data, title }: { data: MoneyData; title: string }) {
  const rough = roughFree(data);
  if (!rough) return null;
  return (
    <Card title={title}>
      <Big tone={rough.free < 0 ? "late" : "ink"}>{rough.free < 0 ? `${rs(-rough.free)} over` : rs(rough.free)}</Big>
      <Plus rows={[["Salary", rs(rough.income)], ["Bills, SIPs, big expenses", `− ${rs(rough.planned)}`], ["Daily spending so far", `− ${rs(rough.daily)}`]]} />
      <Muted>This comes from your plan, so it works even if you never type a balance.</Muted>
    </Card>
  );
}

// The balance is too old to trust: say so, and ask for a new one in place.
export const OldBalance = ({ free, onSaved }: { free: Free; onSaved: () => void }) => (
  <Card label="Free to spend" >
    <Kicker>Free to spend, as of {day(new Date(free.bank!.at).toLocaleDateString("en-CA"))}</Kicker>
    <Big tone="muted">{free.free < 0 ? `About ${rs(-free.free)} short` : `About ${rs(free.free)}`}</Big>
    <div className="space-y-3 rounded-2xl border border-gold p-4">
      <p className="flex gap-3 text-sm">
        <span className="text-gold"><MoneyIcon name="alert" /></span>
        <span><b>Your balance is {free.bank!.daysOld} days old.</b> Anything you’ve spent since that isn’t recorded here isn’t in this number.</span>
      </p>
      <BalanceBox kind="bank" label="Bank balance now" button="Update" onSaved={onSaved} />
    </div>
  </Card>
);

export function NoBalance({ data, onSaved }: { data: MoneyData; onSaved: () => void }) {
  const account = data.savings.holdings.find((h) => h.spend === "bank" && !h.archivedMonth);
  return (
    <Card title="What’s in your bank now?" tone="gold">
      <Muted>One number is enough. From then on, payments, bills and your salary keep it up to date.</Muted>
      {account ? <BalanceBox kind="bank" label={`Balance in ${account.name}`} button="Save balance" onSaved={onSaved} /> : <Btn look="main" wide href="/money/balance">Pick the account you spend from</Btn>}
    </Card>
  );
}

// ---------------- Short of money ----------------

export function Short({ data, free, onChange }: { data: MoneyData; free: Free; onChange: () => void }) {
  const short = -free.free;
  const needs = free.billsTotal + free.owedTotal;
  const safe = free.have >= needs;
  const rows = keptRows(data);
  const use = Math.min(short, free.kept);
  const after = takeFromKept(rows, use);
  const month = free.period.arrived ? free.period.payMonth : shiftMonth(free.period.payMonth, -1);
  const changed = rows.filter((e) => e.id in after);
  const more = changed.reduce((n, e) => n + saveEachMonth({ ...e, kept: after[e.id], keptMonth: month }, free.period.payMonth) - e.each, 0);
  const until = changed.map((e) => e.due).sort().at(-1);
  const sip = free.bills.find((b) => b.item.kind === "saving");
  return (
    <>
      <Card label="Free to spend">
        <Kicker>Until payday</Kicker>
        <Big tone="late">{rs(short)} short</Big>
        <p className="text-[15px]">
          {safe ? <b className="text-emerald-300">Your bills are safe.</b> : <b className="text-bf-late">Your bills need {rs(needs - free.have)} more than you have.</b>} You have {rs(free.have)}. Bills, SIP and family need {rs(needs)}.
        </p>
        {safe && free.kept > 0 && <Muted>What’s short is the money kept for big expenses: {rs(free.have - needs)} is there, and it should be {rs(free.kept)}.</Muted>}
        <Btn wide href="/money/worked">See how this is worked out</Btn>
      </Card>
      <Card title="What you can do">
        <ul className="space-y-2">
          {use > 0 && (
            <Need icon="target" tone="text-emerald-300" title={`Use ${rs(use)} of the big-expense money`} sub={`You’d keep about ${rs(more)} more a month until ${monthName(until!)}`} action={<Btn look="raised" onClick={() => { setKept(after, month); onChange(); }}>Do it</Btn>} />
          )}
          {sip && <Need icon="grow" tone="text-sky-300" title="Skip this month’s SIP" sub={`${sip.item.name}, ${rs(sip.amount)} due on ${day(sip.date)}. Stop it with your bank or fund too`} action={<Btn look="raised" onClick={() => { setTick(sip.item.id, monthOf(sip.date), "paid", true); onChange(); }}>Skip</Btn>} />}
          <Need icon="wallet" tone="text-gold" title="Move money in from savings" sub="Type the new balance once it arrives" action={<Btn look="raised" href="/money/balance">Update</Btn>} />
        </ul>
      </Card>
    </>
  );
}

// ---------------- Salary due ----------------

const LATER_KEY = "reel-radar-money-salary-later"; // the day "Not yet" was tapped on this device

export function SalaryAsk({ data, free, onChange }: { data: MoneyData; free: Free; onChange: () => void }) {
  const [later, setLater] = useState(() => localStorage.getItem(LATER_KEY));
  const [text, setText] = useState<string | null>(null);
  const { until, payMonth } = free.period;
  const income = valueOf(data.settings, "income")!;
  const late = daysFrom(until, data.today);
  const dueToday = billsToCome(data, data.today, tomorrow(data.today)).filter((b) => b.date <= data.today);
  const other = text === null ? null : parseAmount(text);
  const yes = (n: number) => { confirmSalary(n); onChange(); };
  return (
    <>
      {later !== data.today && (
        <Card tone="gold" label="Has your salary come?">
          <p className="flex gap-3 text-sm">
            <span className="text-gold"><MoneyIcon name="cash" /></span>
            <span><b>Has your salary come?</b> {rs(income)} {late === 0 ? "is due today." : `was due on ${day(until)}, ${late} day${late === 1 ? "" : "s"} ago.`}</span>
          </p>
          {text === null ? (
            <div className="flex flex-col gap-2">
              <Btn look="main" onClick={() => yes(income)}>Yes, {rs(income)}</Btn>
              <Btn onClick={() => setText("")}>A different amount</Btn>
              <Btn onClick={() => { localStorage.setItem(LATER_KEY, data.today); setLater(data.today); }}>Not yet</Btn>
            </div>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (other) yes(other); }}>
              <Field label={`${monthName(payMonth)}’s salary`} inputMode="decimal" autoFocus value={text} onChange={setText} note="Only this month’s. Your usual salary stays as it is." />
              <Btn look="main" type="submit" disabled={!other}>It came</Btn>
              <Btn onClick={() => setText(null)}>Back</Btn>
            </form>
          )}
        </Card>
      )}
      {dueToday.length > 0 && (
        <Card title={`${dueToday.length === 1 ? dueToday[0].item.name : `${dueToday.length} bills`} ${dueToday.length === 1 ? "is" : "are"} due`}>
          <Rows>{dueToday.map((b) => <BillLine key={`${b.item.id}${b.date}`} b={b} />)}</Rows>
          {dueToday.reduce((n, b) => n + b.amount, 0) > free.free && <Muted>If your salary is late, paying now would use {free.kept > 0 ? "some of your big-expense money" : "money you need for other bills"}.</Muted>}
        </Card>
      )}
    </>
  );
}
const tomorrow = (today: string) => {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-CA");
};

// ---------------- The cards under it ----------------

export function NeedsYou({ data, free }: { data: MoneyData; free: Free }) {
  const people = peopleOf(data.settings);
  const gap = unrecorded(data);
  const sort = reviewQueue(data.txns, data.settings.rules).length;
  const paid = lastPaid(data.txns);
  const rows = [
    gap && gap.missing >= 100 && <Need key="gap" icon="alert" tone="text-bf-late" title={`${rs(gap.missing)} isn’t recorded`} sub="Your bank has less than expected" action={<Btn look="raised" href="/money/balance">Find it</Btn>} />,
    gap && gap.missing <= -100 && <Need key="gap" icon="alert" tone="text-gold" title={`${rs(-gap.missing)} more than expected`} sub="Money came in that isn’t recorded" action={<Btn look="raised" href="/money/balance">Look</Btn>} />,
    !free.period.set && <Need key="pay" icon="cash" tone="text-gold" title="When does your salary come?" sub="Then this counts to payday, not the month’s end" action={<Btn look="raised" href="/money/settings">Set it</Btn>} />,
    ...statementGaps(data).map((s) => <Need key={s.key} icon="file" tone="text-gold" title={`${s.person === "me" ? "" : `${nameOf(people, s.person)}’s `}${APP[s.app]} stops at ${day(s.upTo)}`} sub={`${s.days} days may be missing`} action={<Btn look="raised" href="/money/import">Import</Btn>} />),
    sort > 0 && <Need key="sort" icon="other" tone="text-sky-300" title={`${sort} payee${sort === 1 ? "" : "s"} to sort`} sub="So your categories are right" action={<Btn look="raised" href="/money/payments">Sort</Btn>} />,
    ...free.owed.map((o) => <Need key={o.id} icon="family" tone="text-pink-300" title={`You owe ${o.name.split(" ")[0]} ${rs(o.amount)}`} sub={paid[o.id] ? `Since you paid on ${day(paid[o.id])}` : "You haven’t paid them yet"} action={<Btn look="raised" href={`/money/family#${o.id}`}>Open</Btn>} />),
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <Card title="Needs you" right={<span className="text-sm text-bf-muted">{rows.length}</span>}>
      <ul className="space-y-2">{rows}</ul>
    </Card>
  );
}

export const BillLine = ({ b }: { b: BillRow }) => (
  <Row icon={b.item.kind === "saving" ? "grow" : (b.item.category ?? "bills")} title={b.item.name} sub={[weekday(b.date), b.item.kind === "saving" ? "moves to savings" : b.guess && "usual amount"].filter(Boolean).join(", ")} value={rs(b.amount)} tone={b.item.kind === "saving" ? "good" : "ink"} />
);

export const BeforePayday = ({ data, free }: { data: MoneyData; free: Free }) => (
  <Card title={free.period.set ? "Before payday" : "Still to pay this month"} right={<TextLink href="/money/bills">All bills</TextLink>}>
    {free.bills.length ? <Rows>{free.bills.map((b) => <BillLine key={`${b.item.id}${b.date}`} b={b} />)}</Rows> : <Muted>{data.savings.recurring.length ? "Nothing left to pay." : "No bills added yet. Add rent, subscriptions and SIPs, and they’re taken off before you spend."}</Muted>}
  </Card>
);

export function ThisMonth({ data }: { data: MoneyData }) {
  const month = monthOf(data.today);
  const flow = monthFlow(data, month);
  const usual = usualBy(data, month, Number(data.today.slice(8)));
  const diff = usual ? Math.round(flow.daily - usual.total) : 0;
  const cats = usual ? (Object.keys({ ...flow.byCategory, ...usual.byCategory }) as (keyof typeof flow.byCategory)[]).map((id) => ({ id, d: (flow.byCategory[id] ?? 0) - (usual.byCategory[id] ?? 0) })).sort((a, b) => (diff > 0 ? b.d - a.d : a.d - b.d)) : [];
  const same = Math.abs(diff) < Math.max(200, (usual?.total ?? 0) * 0.05);
  return (
    <Card title="This month" right={<TextLink href="/money/month">Open</TextLink>}>
      <p className="text-[15px]">
        Spent <b>{rs(flow.spent)}</b>.{" "}
        {usual ? (
          same ? "Daily spending is about the same as usual by now." : <>Daily spending is <b className={diff > 0 ? "text-bf-late" : "text-emerald-300"}>{rs(Math.abs(diff))} {diff > 0 ? "more" : "less"}</b> than usual by now{cats[0] && Math.abs(cats[0].d) >= Math.abs(diff) / 3 ? `, mostly ${categoryName(cats[0].id).toLowerCase()}` : ""}.</>
        ) : (
          <>Heading for about {rs(forecast(data).total)}.</>
        )}
      </p>
    </Card>
  );
}

export function Latest({ data, count, onOpen }: { data: MoneyData; count: number; onOpen: (t: Txn) => void }) {
  const people = peopleOf(data.settings);
  const list = data.txns.slice(0, count);
  return (
    <Card title="Latest payments" right={<TextLink href="/money/payments">All</TextLink>}>
      {list.length ? <Rows>{list.map((t) => <TxnRow key={t.id} t={t} sub={about(t, people, nearDay(t.date, data.today))} onOpen={() => onOpen(t)} />)}</Rows> : <Muted>Nothing yet. Add a payment, or import a Google Pay or Paytm statement.</Muted>}
    </Card>
  );
}
