"use client";

import { ALL } from "@/lib/money/moneySpend";
import { MoneyShell } from "../../shared";
import { Card, Muted } from "../../ui";
import { useLaptop, useMoney } from "../../useMoney";
import { spendingLink, useSeen } from "../address";
import { MonthChart, nameIn } from "../parts";

// What came in, was spent and was saved, month by month.
export default function MonthsPage() {
  const { data } = useMoney();
  const laptop = useLaptop();
  const { seenIn } = useSeen();
  if (!data) return <MoneyShell active="month" />;
  const { month, now } = seenIn(data);
  const link = (m: string) => spendingLink("/money/month", { month: m, who: ALL }, now);
  return (
    <MoneyShell active="month" wide={false} title="Month by month" back={{ href: link(month), label: nameIn(month, now) }}>
      <MonthChart key={month} data={data} month={month} most={laptop ? 13 : 7} open={(m) => ({ href: link(m) })} none={<Card label="One month so far"><Muted>From the second month on, this shows them side by side.</Muted></Card>} />
    </MoneyShell>
  );
}
