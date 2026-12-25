"use client";

import { isSetUp } from "@/lib/moneyActions";
import { balanceOf } from "@/lib/moneyNow";
import { AddButton } from "./AddPayment";
import { FirstTime } from "./FirstTime";
import { MoneyIcon } from "./MoneyIcon";
import { CheckInLine, NoBalance, ThisMonth, Wealth, WorthDoing } from "./NowParts";
import { MoneyShell } from "./shared";
import { Btn } from "./ui";
import { hideChosen, showAmounts, useMoney } from "./useMoney";
import { longDay } from "./format";

// Now: everything you have and where it is heading, what this month can still spend, and what is worth doing.
export default function NowPage() {
  const { data, reload, synced, hidden } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  // Another device may have answered already, so this waits for the first sync.
  if (!isSetUp(data)) return <MoneyShell active="now">{synced ? <FirstTime data={data} onDone={reload} /> : <p role="status" className="pt-6 text-sm text-bf-muted">Getting your latest numbers…</p>}</MoneyShell>;

  return (
    <MoneyShell
      active="now"
      title="Now"
      kicker={longDay(data.today)}
      right={
        <>
          {hideChosen() && <Btn onClick={() => showAmounts(hidden)} label={hidden ? "Show amounts" : "Hide amounts"}><MoneyIcon name="eye" size={18} /> {hidden ? "Show" : "Hide"}</Btn>}
          <span className="hidden lg:block [&>a]:min-h-[48px]"><Btn href="/money/check-in">Check in</Btn></span>
          <AddButton />
        </>
      }
    >
      {!balanceOf(data, "bank") && <NoBalance data={data} onSaved={reload} />}
      <Wealth data={data} onChange={reload} />
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <ThisMonth data={data} />
        <div className="min-w-0 space-y-4 lg:space-y-5"><WorthDoing data={data} /><CheckInLine data={data} /></div>
      </div>
    </MoneyShell>
  );
}
