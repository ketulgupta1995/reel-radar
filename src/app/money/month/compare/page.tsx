"use client";

import { peopleOf } from "@/lib/money/money";
import { ALL } from "@/lib/money/moneySpend";
import { MoneyShell } from "../../shared";
import { useMoney } from "../../useMoney";
import { whoName } from "../../words";
import { spendingLink, useSeen } from "../address";
import { Compare } from "../Compare";
import { nameIn } from "../parts";

// A month against usual, the family's part and yours, and its days.
export default function ComparePage() {
  const { data } = useMoney();
  const { seenIn } = useSeen();
  if (!data) return <MoneyShell active="month" />;
  const { month, who, now } = seenIn(data);
  const name = nameIn(month, now);
  return (
    <MoneyShell active="month" wide={false} title="Compare" kicker={who === ALL ? name : `${name}, ${whoName(peopleOf(data.settings), who)}`} back={{ href: spendingLink("/money/month", { month, who }, now), label: name }}>
      <Compare data={data} seen={{ month, who }} />
    </MoneyShell>
  );
}
