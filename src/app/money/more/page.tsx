"use client";

import { monthOf, peopleOf } from "@/lib/money/money";
import { keptRows, keptTotal } from "@/lib/money/moneyNow";
import { FAMILY } from "@/lib/money/moneyPlan";
import { entriesFor } from "@/lib/money/moneySpend";
import { tips } from "@/lib/money/moneyTips";
import { recurringChecklist } from "@/lib/money/savingsMath";
import { MoneyShell } from "../shared";
import { Card, NoteLink, Row, Rows } from "../ui";
import { useMoney } from "../useMoney";
import { monthName, rs } from "../format";
import { reach } from "../words";

// Everything that isn't Now, Spending or Money, each with where it stands (a laptop has them in its rail).
export default function MorePage() {
  const { data } = useMoney();
  if (!data) return <MoneyShell active="more" />;
  const month = monthOf(data.today);
  const bills = recurringChecklist(data.savings.recurring, month, data.savings.ticks, data.txns);
  const toPay = bills.total - bills.paid;
  const spent = entriesFor(data, month, FAMILY).reduce((n, e) => n + e.amount, 0);
  const ideas = tips(data).open.length;
  return (
    <MoneyShell active="more" title="More" wide={false}>
      <nav aria-label="More of Money" className="space-y-3.5">
        <NoteLink href="/money/update" icon="import" title="Update your money" sub={reach(data)} />
        <Card label="Pages">
          <Rows>
            <Row icon="target" title="Your plan" sub="Target, salary, monthly saving" href="/money/plan" />
            <Row icon="file" title="Payments" sub="Search every month" href="/money/payments" />
            <Row icon="bills" title="Bills and SIPs" sub={!bills.total ? "Rent, subscriptions and SIPs" : toPay ? `${toPay} still to pay` : `All paid in ${monthName(month)}`} href="/money/bills" />
            <Row icon="calendar" title="Big expenses" sub={keptRows(data).length ? `${rs(keptTotal(data))} kept so far` : "Insurance, a trip, a new phone"} href="/money/savings/expenses" />
            <Row icon="wallet" title="Accounts" sub="Balances, FDs, funds and cash" href="/money/accounts" />
            {peopleOf(data.settings).length > 1 && <Row icon="family" title="Family" sub={`${rs(spent)} spent in ${monthName(month)}`} href="/money/family" />}
            <Row icon="shield" paint="pink" title="Suggestions" sub={ideas ? `${ideas} worth doing` : "Nothing to do right now"} href="/money/suggestions" />
            <Row icon="gear" title="Settings" sub="Limits, tax, names, reminders, backup" href="/money/settings" />
          </Rows>
        </Card>
      </nav>
    </MoneyShell>
  );
}
