"use client";

import type { Free, MoneyData } from "@/lib/money/moneyNow";
import { stillFree } from "@/lib/money/moneyPlan";
import { daysInMonth } from "@/lib/money/savingsMath";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell } from "../shared";
import { Btn, Card, Muted, Row, Rows } from "../ui";
import { useMoney } from "../useMoney";
import { dayMonth, listed, moment, monthName, rs } from "../format";

const Sum = ({ label, value, big = false }: { label: string; value: number; big?: boolean }) => (
  <div className="flex items-center justify-between gap-3">
    <b className={big ? "text-base" : "text-[15px]"}>{label}</b>
    <span className={`shrink-0 font-extrabold tracking-tight tabular-nums ${big ? "text-[30px] leading-tight" : "text-xl"} ${value < 0 ? "text-bf-late" : big ? "text-gold" : ""}`}>{rs(Math.abs(value))}</span>
  </div>
);

// How "Can spend" is made: the month's plan and the bank, line by line; the lower one decides.
export default function WorkedPage() {
  const { data } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  const { plan: p, bank: free, by } = stillFree(data);
  const month = monthName(p.month);
  const both = p.left !== null && free.known;
  return (
    <MoneyShell active="now" wide={false} back={{ href: "/money", label: "Now" }} title="Can spend" kicker={`Until ${dayMonth(`${p.month}-${daysInMonth(p.month)}`)}`}>
      {p.left !== null ? (
        <Card title={`Your plan for ${month}`}>
          <Rows lines>
            {p.goal && p.budget === p.salary - p.goal ? (
              <>
                <Row title="Salary" value={rs(p.salary)} />
                <Row title="Saved first" value={`− ${rs(p.goal)}`} tone="good" />
              </>
            ) : <Row title="Your spending limit" value={rs(p.budget!)} />}
            <Row title="Spent on the family" value={`− ${rs(p.home.spent)}`} href="/money/month#family" />
            <Row title="Spent on you" value={`− ${rs(p.me.spent)}`} href="/money/month#me" />
            {p.notRecorded > 0 && <Row title="Not recorded" sub="It left the bank without a payment here" value={`− ${rs(p.notRecorded)}`} href="/money/balance" />}
            {p.toCome > 0 && <Row title="Bills still to come" sub="SIPs don’t count: they are savings" value={`− ${rs(p.toCome)}`} href="/money/bills" />}
          </Rows>
          <Sum big={by === "plan"} label={p.left < 0 ? "Over by" : by === "plan" ? "Can spend" : "Left in the plan"} value={p.left} />
        </Card>
      ) : (
        <Card tone="gold" label="No plan yet"><Muted>Add your salary and what you want to save each month, and this can say what is left to spend.</Muted><Btn look="main" wide href="/money/plan">Set them</Btn></Card>
      )}
      {!free.known ? (
        <Card tone="gold" label="No balance yet"><Muted>No bank balance is known yet, so this can’t say what the bank can cover.</Muted><Btn look="main" wide href="/money/balance">Type your balance</Btn></Card>
      ) : (
        <>
          <Card title="Your bank">
            {both && <p className="flex items-center gap-2.5 text-[15px]"><MoneyIcon name={by === "plan" ? "check" : "alert"} className={by === "plan" ? "text-emerald-300" : "text-gold"} /> {by === "plan" ? "Your bank can cover it" : "Your bank has less free than your plan"}</p>}
            <Rows lines>
              <Row title="You have now" sub={[`Bank ${rs(free.bank!.value)}`, free.cash && `cash ${rs(free.cash.value)}`].filter(Boolean).join(", ")} value={rs(free.have + free.sweep)} />
              {free.sweep > 0 && <Row title="In its sweep-in FD" sub="Safe savings, not counted as spending money" value={`− ${rs(free.sweep)}`} />}
              <Row title="Bills and SIPs to come" sub={free.bills.length ? listed(free.bills.map((b) => b.item.name)) : `Nothing more in ${month}`} value={`− ${rs(free.billsTotal)}`} href="/money/bills" />
              <Row title="Kept for big expenses" sub={free.kept > 0 ? (free.sweep > 0 ? "The part the sweep-in FD doesn’t hold" : "Everything kept so far, not only this month’s share") : free.sweep > 0 ? "The sweep-in FD holds it" : "Nothing kept yet"} value={`− ${rs(free.kept)}`} href="/money/savings/expenses" />
            </Rows>
            <Sum big={by === "bank"} label={free.free < 0 ? "Your bank is short by" : by === "bank" ? "Can spend" : "Free in the bank"} value={free.free} />
            {both && <Muted>The lower of the two is used. Now that is {by === "plan" ? "your plan" : "your bank"}.</Muted>}
          </Card>
          <Card title="How sure is this?"><Muted>{sure(free, data)}</Muted></Card>
        </>
      )}
      <div className="grid grid-cols-2 gap-2.5"><Btn href="/money/plan">Change the plan</Btn><Btn href="/money/update">Update</Btn></div>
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
    "Payments you haven’t added show up with the next statement.",
  ].filter(Boolean).join(" ");
}
