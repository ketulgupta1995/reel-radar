"use client";

import { CatchUpList } from "../CatchUp";
import { MoneyShell } from "../shared";
import { useMoney } from "../useMoney";

// The weekly round: what is missing or unsorted, each with the button that deals with it.
export default function CatchUpPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  return (
    <MoneyShell active="now" title="Catch up" kicker="About two minutes, once a week" back={{ href: "/money", label: "Now" }} wide={false}>
      <CatchUpList data={data} onChange={reload} />
    </MoneyShell>
  );
}
