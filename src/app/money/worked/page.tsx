"use client";

import type { Free, MoneyData } from "@/lib/money/moneyNow";
import { stillFree } from "@/lib/money/moneyPlan";
import { MoneyShell } from "../shared";
import { Btn, COLORS, Card, Muted, Row, Rows, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { listed, moment, monthName, rs } from "../format";

const Sum = ({ label, value }: { label: string; value: number }) => (
  <div className="flex items-end justify-between gap-3">
    <b>{label}</b>
    <span className={`shrink-0 text-3xl font-black tracking-tight tabular-nums [font-stretch:112%] ${value < 0 ? "text-bf-late" : "text-gold"}`}>{rs(Math.abs(value))}</span>
  </div>
);

// How "still free to spend" is made: the month's plan and the bank, line by line; the lower one decides.
export default function WorkedPage() {
  const { data } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  const { plan: p, bank: free, amount, by } = stillFree(data);
  const month = monthName(p.month);
  return (
    <MoneyShell active="now" wide={false} back={{ href: "/money", label: "Now" }} title={amount === null ? "How this is worked out" : `How ${rs(Math.abs(amount))}${amount < 0 ? " over" : ""} is worked out`}>
      {p.left !== null && free.known && <Card label="Which one decides"><p className="text-[15px]">There are two answers, and the lower one decides. {by === "plan" ? <>Now it’s <b>your plan for {month}</b>.</> : <>Now it’s <b>your bank</b>.</>}</p></Card>}
      {p.left !== null ? (
        <Card title={`Your plan for ${month}`} right={<TextLink href="/money/settings">Change</TextLink>}>
          <Rows>
            {p.goal && p.budget === p.salary - p.goal ? (
              <>
                <Row dot={COLORS.have} title="Salary" value={rs(p.salary)} />
                <Row dot={COLORS.kept} title="Kept back to save" value={`− ${rs(p.goal)}`} />
              </>
            ) : <Row dot={COLORS.have} title="Your spending limit" value={rs(p.budget!)} />}
            <Row dot={COLORS.bills} title="Spent on the family home" value={`− ${rs(p.home.spent)}`} href="/money/month" />
            <Row dot={COLORS.free} title="Spent on you" value={`− ${rs(p.me.spent)}`} href="/money/month" />
            {p.notRecorded > 0 && <Row dot={COLORS.grey} title="Not recorded" sub="It left the bank between two check-ins" value={`− ${rs(p.notRecorded)}`} />}
            {p.toCome > 0 && <Row dot={COLORS.family} title="Bills still to come" sub="SIPs don’t count: they are savings" value={`− ${rs(p.toCome)}`} href="/money/bills" />}
          </Rows>
          <Sum label={p.left < 0 ? "Over by" : "Left to spend"} value={p.left} />
        </Card>
      ) : (
        <Card tone="gold" label="No plan yet"><Muted>Add your salary and what you want to save each month, and this can say what is left to spend.</Muted><Btn look="main" href="/money/settings">Set them</Btn></Card>
      )}
      {!free.known ? (
        <Card tone="gold" label="No balance yet"><Muted>No bank balance is typed in yet, so this can’t say what the bank can cover.</Muted><Btn look="main" href="/money/check-in">Type your balance</Btn></Card>
      ) : (
        <>
          <Card title="Your bank">
            <Rows>
              <Row dot={COLORS.have} title="You have now" sub={[`Bank ${rs(free.bank!.value)}`, free.cash && `cash ${rs(free.cash.value)}`].filter(Boolean).join(", ")} value={rs(free.have + free.sweep)} />
              {free.sweep > 0 && <Row dot={COLORS.grey} title="In its sweep-in FD" sub="Safe savings, not counted as spending money" value={`− ${rs(free.sweep)}`} />}
              <Row dot={COLORS.bills} title="Bills and SIP to come" sub={free.bills.length ? listed(free.bills.map((b) => b.item.name)) : `Nothing more in ${month}`} value={`− ${rs(free.billsTotal)}`} href="/money/bills" />
              <Row dot={COLORS.family} title="Owed to family" sub={free.owed.length ? free.owed.map((o) => `${o.name.split(" ")[0]} ${rs(o.amount)}`).join(", ") : "You owe nobody"} value={`− ${rs(free.owedTotal)}`} />
              <Row dot={COLORS.kept} title="Kept for big expenses" sub={free.kept > 0 ? (free.sweep > 0 ? "The part the sweep-in FD doesn’t hold" : "Everything kept so far, not only this month’s share") : free.sweep > 0 ? "The sweep-in FD holds it" : "Nothing kept yet"} value={`− ${rs(free.kept)}`} href="/money/savings/expenses" />
            </Rows>
            <Sum label={free.free < 0 ? "Your bank is short by" : "Your bank could cover"} value={free.free} />
          </Card>
          <Card title="How sure is this?"><Muted>{sure(free, data)}</Muted><Btn wide href="/money/check-in">Check in now</Btn></Card>
        </>
      )}
    </MoneyShell>
  );
}

function sure({ bank, cash, bills }: Free, { today }: MoneyData): string {
  const guesses = bills.filter((b) => b.guess).map((b) => b.item.name);
  return [
    `Your bank balance was typed in ${moment(bank!.at, today)}: ${rs(bank!.typed)}.`,
    Math.round(bank!.value) !== Math.round(bank!.typed) && `What’s recorded since then ${bank!.value < bank!.typed ? "took off" : "added"} ${rs(Math.abs(bank!.value - bank!.typed))}.`,
    cash && `Cash was counted ${moment(cash.at, today)}.`,
    guesses.length > 0 ? `${listed(guesses)} ${guesses.length === 1 ? "is a guess" : "are guesses"} from the last 3 bills.` : bills.length > 0 && "The bills have fixed amounts.",
    "Payments since then that you haven’t added show up at your next check-in.",
  ].filter(Boolean).join(" ");
}
