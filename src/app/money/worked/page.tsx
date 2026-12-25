"use client";

import { monthOf, updateTxn, type Txn } from "@/lib/money";
import type { Free, MoneyData } from "@/lib/moneyNow";
import { addDays, canSpend, type CanSpend } from "@/lib/moneySpend";
import { MoneyShell } from "../shared";
import { Btn, COLORS, Card, Muted, Row, Rows, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { day, listed, moment, rs } from "../format";

const Sum = ({ label, value }: { label: string; value: number }) => (
  <div className="flex items-end justify-between gap-3">
    <b>{label}</b>
    <span className={`shrink-0 text-3xl font-black tracking-tight tabular-nums [font-stretch:112%] ${value < 0 ? "text-bf-late" : "text-gold"}`}>{rs(Math.abs(value))}</span>
  </div>
);

// How the number on Now is made: your limit and the bank, line by line, the lower one decides, and how far to trust it.
export default function WorkedPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  const c = canSpend(data);
  const { free, limit } = c;
  const unit = c.by === "limit" ? "over" : "short";
  const title = c.state === "none" ? "How this is worked out" : `How ${c.state === "old" ? "about " : ""}${rs(Math.abs(c.left))}${c.left < 0 ? ` ${unit}` : ""} is worked out`;
  const left = limit ? leftOut(data, c) : [];
  return (
    <MoneyShell active="now" wide={false} back={{ href: "/money", label: "Now" }} title={title}>
      {limit && free.known && <Card label="Which one decides"><p className="text-[15px]">There are two answers, and the lower one decides. {c.by === "limit" ? <>Now it’s <b>your own limit</b>.</> : <>Now it’s <b>your bank</b>.</>}</p></Card>}
      {c.state === "old" && (
        <Card title="Why “about”?">
          <Muted>What’s recorded stops at {day(c.seen.date!)}. The {c.seen.days} days since then are taken off at your usual day’s spending, {rs(c.usual)} in all: {rs(c.known)} − {rs(c.usual)} is about {rs(c.left)}.</Muted>
        </Card>
      )}
      {limit && (
        <Card title="Your limit" right={<TextLink href="/money/settings">Change</TextLink>}>
          <Rows>
            <Row dot={COLORS.have} title="Your limit" sub={`${day(limit.from)} to ${day(addDays(limit.until, -1))}, ${free.period.set ? "payday to payday" : "a calendar month"}`} value={rs(limit.limit)} />
            <Row dot={COLORS.grey} title="Spent" sub={`Bills ${rs(limit.bills)}, everyday ${rs(limit.daily)}${limit.oneOffs ? `, one-offs ${rs(limit.oneOffs)}` : ""}`} value={`− ${rs(limit.total - limit.unknown)}`} href={`/money/month${monthOf(limit.from) === monthOf(data.today) ? "" : `?month=${monthOf(limit.from)}`}`} />
            {limit.unknown > 0 && <Row dot={COLORS.late} title="Left the bank unrecorded" sub="Nobody has said what it was" value={`− ${rs(limit.unknown)}`} href="/money/balance" />}
            <Row dot={COLORS.bills} title="Bills to come" sub="SIPs don’t count: they are savings" value={`− ${rs(limit.toCome)}`} href="/money/bills" />
          </Rows>
          <Sum label={limit.left < 0 ? "Over your limit by" : "Left of your limit"} value={limit.left} />
          {left.length > 0 && (
            <>
              <Muted>You left {left.length === 1 ? "this" : "these"} out of the limit:</Muted>
              <Rows>{left.map((t) => <Row key={t.id} icon={t.category} title={t.payee} sub={`${day(t.date)}, ${rs(t.amount)}`} action={<Btn label={`Count ${t.payee}`} onClick={() => { updateTxn(t, { offLimit: undefined }); reload(); }}>Count it</Btn>} />)}</Rows>
            </>
          )}
        </Card>
      )}
      {!free.known ? (
        <Card tone="gold"><Muted>No bank balance is typed in yet, so this can’t say what the bank can cover.</Muted><Btn look="main" href="/money/balance">Type your balance</Btn></Card>
      ) : (
        <>
          <Card title="Your bank">
            <Rows>
              <Row dot={COLORS.have} title="You have now" sub={have(free)} value={rs(free.have)} />
              <Row dot={COLORS.bills} title="Bills and SIP to come" sub={free.bills.length ? listed(free.bills.map((b) => b.item.name)) : `Nothing until ${day(free.period.until)}`} value={`− ${rs(free.billsTotal)}`} href="/money/bills" />
              <Row dot={COLORS.family} title="Owed to family" sub={free.owed.length ? free.owed.map((o) => `${o.name.split(" ")[0]} ${rs(o.amount)}`).join(", ") : "You owe nobody"} value={`− ${rs(free.owedTotal)}`} />
              <Row dot={COLORS.kept} title="Kept for big expenses" sub={free.kept > 0 ? "Everything kept so far, not only this month’s share" : "Nothing kept yet"} value={`− ${rs(free.kept)}`} href="/money/savings/expenses" />
            </Rows>
            <Sum label={free.free < 0 ? "Your bank is short by" : "Your bank could cover"} value={free.free} />
          </Card>
          <Card title="How sure is this?">
            <Muted>{sure(free, data.today)}</Muted>
            <Btn wide href="/money/balance">Update the balance</Btn>
          </Card>
        </>
      )}
    </MoneyShell>
  );
}

const leftOut = (data: MoneyData, c: CanSpend): Txn[] => data.txns.filter((t) => t.offLimit && t.date >= c.limit!.from && t.date < c.limit!.until);

const have = ({ bank, cash }: Free) => [bank && `Bank ${rs(bank.value)}`, cash && `cash ${rs(cash.value)}`].filter(Boolean).join(", ") || "No balance typed in";

function sure({ bank, cash, bills }: Free, today: string): string {
  const guesses = bills.filter((b) => b.guess).map((b) => b.item.name);
  return [
    bank && `Your bank balance was typed in ${moment(bank.at, today)}: ${rs(bank.typed)}.`,
    bank && Math.round(bank.value) !== Math.round(bank.typed) && `What’s recorded since then ${bank.value < bank.typed ? "took off" : "added"} ${rs(Math.abs(bank.value - bank.typed))}.`,
    cash && `Cash was counted ${moment(cash.at, today)}.`,
    guesses.length > 0 ? `${listed(guesses)} ${guesses.length === 1 ? "is a guess" : "are guesses"} from the last 3 bills.` : bills.length > 0 && "The bills have fixed amounts.",
    "Payments made since then and not imported yet aren’t in it.",
  ].filter(Boolean).join(" ");
}
