"use client";

import Link from "next/link";
import { ME, monthOf, peopleOf } from "@/lib/money/money";
import { keptRows, keptTotal, sources, type MoneyData } from "@/lib/money/moneyNow";
import { FAMILY } from "@/lib/money/moneyPlan";
import { catchUp, entriesFor } from "@/lib/money/moneySpend";
import { tips } from "@/lib/money/moneyTips";
import { recurringChecklist } from "@/lib/money/savingsMath";
import { things } from "../CatchUp";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell } from "../shared";
import { LineLink } from "../ui";
import { useMoney } from "../useMoney";
import { day, monthName, rs } from "../format";
import { nameOf } from "../words";

// Everything that isn't Now, Spending or Money, each with where it stands (a laptop has them in its rail).
export default function MorePage() {
  const { data } = useMoney();
  if (!data) return <MoneyShell active="more" />;
  const month = monthOf(data.today);
  const bills = recurringChecklist(data.savings.recurring, month, data.savings.ticks, data.txns);
  const spent = entriesFor(data, month, FAMILY).reduce((n, e) => n + e.amount, 0);
  const family = peopleOf(data.settings).length > 1;
  const kept = keptRows(data).length;
  const todo = catchUp(data).length;
  const ideas = tips(data).open.length;
  return (
    <MoneyShell active="more" title="More" kicker="Everything else" wide={false}>
      <nav aria-label="More of Money" className="space-y-3">
        <Link href="/money/import" className="flex min-h-[64px] items-center gap-4 rounded-2xl bg-gold px-5 py-4 text-bf-ontag hover:bg-gold/90">
          <MoneyIcon name="import" />
          <span><b className="block text-[17px] font-black">Import a statement</b><span className="text-[13px] font-bold">{reach(data)}</span></span>
        </Link>
        {todo > 0 && <LineLink href="/money/catch-up" icon="alert" tone="gold" title="Catch up" sub="What keeps the numbers right" value={things(todo)} />}
        <LineLink href="/money/suggestions" icon="target" title="Suggestions" sub={ideas ? `${ideas} worth doing` : "Nothing to do right now"} />
        <LineLink href="/money/payments" icon="file" title="Payments" sub="Search every month" />
        <LineLink href="/money/bills" icon="bills" title="Bills and SIPs" sub={bills.total ? `${bills.paid} of ${bills.total} paid in ${monthName(month)}` : "Rent, subscriptions and SIPs"} />
        <LineLink href="/money/accounts" icon="wallet" title="Accounts" sub="Balances, FDs and funds" />
        {family && <LineLink href="/money/family" icon="family" title="Family" sub={`${rs(spent)} spent in ${monthName(month)}`} />}
        <LineLink href="/money/savings/expenses" icon="calendar" title="Big expenses" sub={kept ? `${rs(keptTotal(data))} kept for ${kept === 1 ? "one" : kept}` : "Insurance, a trip, a new phone"} />
        <LineLink href="/money/settings" icon="gear" title="Settings" sub="Target, salary, reminders, backup" />
      </nav>
    </MoneyShell>
  );
}

// "Yours is up to 25 Dec, Meera's to 14 Dec": how far each person's statements reach.
function reach(data: MoneyData): string {
  const people = peopleOf(data.settings);
  const best = new Map<string, string>();
  for (const s of sources(data)) if ((best.get(s.person) ?? "") < s.upTo) best.set(s.person, s.upTo);
  const parts = [...best].sort((a, b) => Number(b[0] === ME) - Number(a[0] === ME)).map(([id, d], i) => `${id === ME ? "Yours" : `${nameOf(people, id)}’s`} ${i ? "" : "is up "}to ${day(d)}`);
  return parts.length ? parts.join(", ") : "ICICI, Google Pay or Paytm, read on this device";
}
