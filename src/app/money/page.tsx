"use client";

import { GoalNote } from "@/components/GoalNote";
import { SAVINGS_SOURCE } from "@/lib/todos/goals";
import { isSetUp } from "@/lib/money/moneyActions";
import { balanceOf } from "@/lib/money/moneyNow";
import { AddButton } from "./AddPayment";
import { FirstTime } from "./FirstTime";
import { MoneyIcon } from "./MoneyIcon";
import { CanSpend, NoBalance, Suggestions, YouHave } from "./NowParts";
import { MoneyShell, ROUND } from "./shared";
import { NoteLink } from "./ui";
import { hideAmounts, useMoney } from "./useMoney";
import { longDay } from "./format";
import { reach } from "./words";

// Now: what this month can still spend, everything you have, and what is worth doing.
export default function NowPage() {
  const { data, reload, synced, hidden } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  // Another device may have answered already, so this waits for the first sync.
  if (!isSetUp(data)) return <MoneyShell active="now">{synced ? <FirstTime data={data} onDone={reload} /> : <p role="status" className="pt-6 text-sm text-bf-muted">Getting your latest numbers…</p>}</MoneyShell>;

  return (
    <MoneyShell
      active="now"
      title={longDay(data.today)}
      right={
        <>
          <button type="button" onClick={() => hideAmounts(!hidden)} aria-label={hidden ? "Show amounts" : "Hide amounts"} className={ROUND}><MoneyIcon name={hidden ? "eye" : "eyeOff"} /></button>
          <AddButton />
        </>
      }
    >
      {!balanceOf(data, "bank") && <NoBalance data={data} onSaved={reload} />}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-5">
        <CanSpend data={data} />
        <div className="min-w-0 space-y-3.5 lg:space-y-5">
          <YouHave data={data} />
          <GoalNote source={SAVINGS_SOURCE} />
          <NoteLink href="/money/update" icon="import" title="Update your money" sub={reach(data)} />
          <Suggestions data={data} />
        </div>
      </div>
    </MoneyShell>
  );
}
