"use client";

import { valueOf } from "@/lib/money";
import { freeToSpend, limitLeft, type Free } from "@/lib/moneyNow";
import { MoneyShell } from "../shared";
import { Btn, COLORS, Card, Muted, Row, Rows } from "../ui";
import { useMoney } from "../useMoney";
import { day, listed, moment, monthName, rs } from "../format";

// How the number on Now is made, line by line, and how far to trust it.
export default function WorkedPage() {
  const { data } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  const free = freeToSpend(data);
  const limit = limitLeft(data);
  const total = free.free < 0 ? `${rs(-free.free)} short` : rs(free.free);
  return (
    <MoneyShell active="now" wide={false} back={{ href: "/money", label: "Now" }} title={free.known ? `How ${total} is worked out` : "How free to spend is worked out"}>
      {!free.known && <Card tone="gold"><Muted>No bank balance is typed in yet, so there is nothing to start from.</Muted><Btn look="main" href="/money/balance">Type your balance</Btn></Card>}
      <Card label="The sum">
        <Rows>
          <Row dot={COLORS.have} title="You have now" sub={have(free)} value={rs(free.have)} />
          <Row dot={COLORS.bills} title="Bills and SIP to come" sub={free.bills.length ? listed(free.bills.map((b) => b.item.name)) : `Nothing until ${day(free.period.until)}`} value={`− ${rs(free.billsTotal)}`} href="/money/bills" />
          <Row dot={COLORS.family} title="Owed to family" sub={free.owed.length ? free.owed.map((o) => `${o.name.split(" ")[0]} ${rs(o.amount)}`).join(", ") : "You owe nobody"} value={`− ${rs(free.owedTotal)}`} />
          <Row dot={COLORS.kept} title="Kept for big expenses" sub={free.kept > 0 ? "Everything kept so far, not only this month’s share" : "Nothing kept yet"} value={`− ${rs(free.kept)}`} href="/money/savings/expenses" />
        </Rows>
        <div className="flex items-end justify-between gap-3">
          <b>Free to spend</b>
          <span className={`text-3xl font-black tracking-tight tabular-nums [font-stretch:112%] ${free.free < 0 ? "text-bf-late" : "text-gold"}`}>{total}</span>
        </div>
      </Card>
      <Card title="How sure is this?">
        <Muted>{sure(free, data.today)}</Muted>
        <Btn wide href="/money/balance">Update the balance</Btn>
      </Card>
      {limit && valueOf(data.settings, "limit:total") && (
        <Card title={limit.left < 0 ? "And your own limit?" : `Why not ${rs(limit.left)}?`}>
          <Muted>
            That’s your own limit for {monthName(data.today.slice(0, 7))}: {rs(limit.limit)}, minus {rs(limit.spent)} spent and {rs(limit.bills)} of bills to come{limit.left < 0 ? `, which puts you ${rs(-limit.left)} over` : ""}. Free to spend is what you could spend. The limit is what you meant to.
          </Muted>
        </Card>
      )}
    </MoneyShell>
  );
}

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
