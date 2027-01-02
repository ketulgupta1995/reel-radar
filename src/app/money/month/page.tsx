"use client";

import { useState } from "react";
import { ME, monthOf, peopleOf } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import { FAMILY, monthPlan } from "@/lib/money/moneyPlan";
import { ALL, categoriesFor, compared, entriesFor, monthEnd } from "@/lib/money/moneySpend";
import { shiftMonth } from "@/lib/money/savingsMath";
import { AddButton } from "../AddPayment";
import { Ring } from "../charts";
import { PAINT, paintOf } from "../colors";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, ROUND, TITLE } from "../shared";
import { Btn, Card, Chips, Muted, Row, Rows, Segments } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { dayMonth, rs } from "../format";
import { categoryName, firstName } from "../words";
import { spendingLink, useSeen, type Seen } from "./address";
import { Compare } from "./Compare";
import { Incomplete, MonthChart, Saved, Watch, baseShort, nameIn } from "./parts";

// Spending: a month's total around a ring, for everyone or for whom you pick, and what it went on.
export default function MonthPage() {
  const { data } = useMoney();
  const laptop = useLaptop();
  const { seenIn, go } = useSeen();
  const [side, setSide] = useState<"compare" | "months">("compare");
  if (!data) return <MoneyShell active="month" />;

  const { month, who, now, past } = seenIn(data);
  const show = (to: Partial<Seen>) => go({ month, who, ...to }, now);
  const name = nameIn(month, now);
  const people = peopleOf(data.settings);
  const members = people.filter((p) => p.id !== ME);
  const count = data.txns.filter((t) => monthOf(t.date) === month).length;
  const empty = !count && !monthPlan(data, month).spent;
  const end = past && who === ALL && !empty ? monthEnd(data, month) : null;
  const arrow = (to: string, icon: "back" | "next", label: string) => (
    <button type="button" onClick={() => show({ month: to })} disabled={to > now} aria-label={label} className={ROUND}><MoneyIcon name={icon} size={18} /></button>
  );
  const before = arrow(shiftMonth(month, -1), "back", "Month before");
  const after = arrow(shiftMonth(month, 1), "next", "Month after");
  const whose = <Segments label="Who it was for" value={who === ALL || who === ME ? who : FAMILY} onChange={(w) => show({ who: w })} options={[{ id: ALL, label: "Everyone" }, { id: FAMILY, label: "Family" }, { id: ME, label: "Me" }]} />;
  const days = past ? "Finished" : data.today.endsWith("-01") ? dayMonth(data.today) : `1 to ${dayMonth(data.today)}`;

  return (
    <MoneyShell
      active="month"
      head={
        laptop ? (
          <header className="flex flex-wrap items-center gap-3 pb-1">
            <div className="min-w-0 flex-1"><p className="text-sm text-bf-muted">{days}</p><h1 className={TITLE}>{name}</h1></div>
            {whose}{before}{after}<AddButton />
          </header>
        ) : (
          <header className="flex items-center gap-3">
            {before}
            <div className="min-w-0 flex-1 text-center"><h1 className={TITLE}>{name}</h1><p className="text-sm text-bf-muted">{days}</p></div>
            {after}
          </header>
        )
      }
    >
      {past && <Incomplete data={data} month={month} />}
      {empty ? (
        <Card label="Nothing recorded"><Muted>Nothing is recorded for {name}. Add its payments, or import that month’s ICICI, Google Pay or Paytm statement.</Muted><Btn look="main" href="/money/import">Import a statement</Btn></Card>
      ) : (
        <>
          {!laptop && whose}
          {members.length > 0 && who !== ALL && who !== ME && <Chips label="Family member" value={who} onChange={(w) => show({ who: w })} options={[{ id: FAMILY, label: "All of them" }, ...members.map((p) => ({ id: p.id, label: firstName(p) }))]} />}
          <div className="grid items-start gap-3.5 lg:grid-cols-2 lg:gap-5">
            <div className="min-w-0 space-y-3.5 lg:space-y-5">
              {end && end.saved !== null ? <Saved end={end} /> : <Spent data={data} seen={{ month, who }} />}
              <Where data={data} seen={{ month, who }} now={now} />
              {end && <Watch end={end} />}
              {!laptop && (
                <div className="grid grid-cols-2 gap-2.5">
                  <Btn href={spendingLink("/money/month/compare", { month, who }, now)}>Compare</Btn>
                  <Btn href={spendingLink("/money/month/months", { month, who: ALL }, now)}>Month by month</Btn>
                </div>
              )}
              <Btn wide href={`/money/payments?month=${month}`}>See {count === 1 ? "the 1 payment" : `all ${count} payments`}</Btn>
            </div>
            {laptop && (
              <div className="min-w-0 space-y-5">
                <Segments label="Beside it" value={side} onChange={setSide} options={[{ id: "compare", label: "Compare" }, { id: "months", label: "Month by month" }]} />
                {side === "compare" ? <Compare data={data} seen={{ month, who }} /> : <MonthChart key={month} data={data} month={month} most={10} open={(m) => ({ onClick: () => { show({ month: m, who: ALL }); window.scrollTo({ top: 0 }); } })} />}
              </div>
            )}
          </div>
        </>
      )}
    </MoneyShell>
  );
}

const shownIn = (data: MoneyData, { month, who }: Seen) => categoriesFor(entriesFor(data, month, who).filter((e) => !e.txn?.unknown || e.txn.home !== undefined)).filter((r) => Math.abs(r.amount) >= 1);

// The total in a ring of its categories, how it compares, and a line when it's over what the month could spend.
function Spent({ data, seen }: { data: MoneyData; seen: Seen }) {
  const { month, who } = seen;
  const plan = monthPlan(data, month);
  const rows = shownIn(data, seen);
  const everyone = who === ALL;
  const total = everyone ? plan.spent : rows.reduce((n, r) => n + r.amount, 0);
  const c = compared(data, month, who);
  const diff = Math.round(c?.diff ?? 0);
  const part = who === ME ? plan.me : who === FAMILY ? plan.home : null;
  const overPart = (p: { spent: number; budget: number | undefined }) => (plan.part || p.budget === undefined ? 0 : Math.round(p.spent - p.budget));
  const over = everyone && plan.left !== null && plan.left <= -1 ? <>{rs(-plan.left)} over the {rs(plan.budget!)} this month could spend{plan.toCome > 0 && `, with ${rs(plan.toCome)} of bills still to come`}.</>
    : everyone && overPart(plan.me) > 0 ? <>Your own part is {rs(overPart(plan.me))} over its {rs(plan.me.budget!)}.</>
    : part && overPart(part) > 0 ? <>{rs(overPart(part))} over its {rs(part.budget!)}.</> : null;
  return (
    <section aria-label="Spent" className="flex flex-col items-center gap-3.5 pt-1 text-center lg:rounded-[22px] lg:bg-bf-s1 lg:p-[22px]">
      <Ring label="Spent" slices={[...rows.map((r) => ({ label: categoryName(r.id), value: r.amount, ink: PAINT[paintOf(r.id)].ink })), ...(everyone ? [{ label: "Not recorded", value: plan.notRecorded, ink: PAINT.ash.ink }] : [])]}>
        <span className="text-[15px] text-bf-muted">Spent</span>
        <span className={`whitespace-nowrap font-extrabold leading-tight tracking-tight tabular-nums ${Math.abs(total) >= 1e6 ? "text-[28px]" : "text-[36px]"}`}>{rs(total)}</span>
        {c && (diff ? <b className={`text-[13px] leading-snug ${diff > 0 ? "text-bf-late" : "text-emerald-300"}`}>{rs(Math.abs(diff))} {diff > 0 ? "more" : "less"}<br />than {baseShort(c.base)}</b> : <span className="text-[13px] text-bf-muted">the same as {baseShort(c.base)}</span>)}
      </Ring>
      {over && <p role="note" className="text-[15px] font-bold text-bf-late">{over}</p>}
    </section>
  );
}

// Every category, the biggest first, each opening its own page.
function Where({ data, seen, now }: { data: MoneyData; seen: Seen; now: string }) {
  const rows = shownIn(data, seen);
  const lost = seen.who === ALL ? monthPlan(data, seen.month).notRecorded : 0;
  const total = rows.reduce((n, r) => n + r.amount, lost);
  const share = (n: number) => { const p = Math.round((n / total) * 100); return n <= 0 || total <= 0 ? "Money back" : p < 1 ? "Under 1% of spending" : `${p}% of spending`; };
  return (
    <Card label="Where it went">
      {rows.length || lost >= 1 ? (
        <Rows>
          {rows.map((r) => <Row key={r.id} icon={r.id} title={categoryName(r.id)} sub={share(r.amount)} value={rs(r.amount)} href={spendingLink(`/money/month/${r.id}`, seen, now)} />)}
          {lost >= 1 && <Row icon="alert" paint="ash" title="Not recorded" sub={`${share(lost)}, it left the bank without a payment here`} value={rs(lost)} href={seen.month === now ? "/money/balance" : undefined} />}
        </Rows>
      ) : <Muted>No payments here yet.</Muted>}
    </Card>
  );
}
