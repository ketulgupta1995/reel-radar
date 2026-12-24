"use client";

import { useState } from "react";
import { peopleOf, type Txn } from "@/lib/money";
import { isSetUp } from "@/lib/moneyActions";
import { freeToSpend } from "@/lib/moneyNow";
import { useAdding } from "./AddPayment";
import { EditPayment } from "./EditPayment";
import { FirstTime } from "./FirstTime";
import { MoneyIcon } from "./MoneyIcon";
import { BeforePayday, Hero, Latest, NeedsYou, NoBalance, OldBalance, RoughNumber, SalaryAsk, Short, ThisMonth } from "./NowParts";
import { MoneyShell, Sheet } from "./shared";
import { Btn, LOOK } from "./ui";
import { hideChosen, showAmounts, useLaptop, useMoney } from "./useMoney";
import { weekday } from "./format";
import Link from "next/link";

// Now: what is free to spend until payday, and what needs you.
export default function NowPage() {
  const { data, reload, synced, hidden } = useMoney();
  const laptop = useLaptop();
  const [editing, setEditing] = useState<Txn | null>(null);
  const adding = useAdding(data, reload);

  if (!data) return <MoneyShell active="now" />;
  // Another device may have answered already, so this waits for the first sync.
  if (!isSetUp(data)) return <MoneyShell active="now">{synced ? <FirstTime data={data} onDone={reload} /> : <p role="status" className="pt-6 text-sm text-bf-muted">Getting your latest numbers…</p>}</MoneyShell>;

  const free = freeToSpend(data);
  const late = !free.period.arrived;
  return (
    <MoneyShell
      active="now"
      title="Now"
      kicker={weekday(data.today)}
      right={
        <>
          {hideChosen() && <Btn onClick={() => showAmounts(hidden)} label={hidden ? "Show amounts" : "Hide amounts"}><MoneyIcon name="eye" size={18} /> {hidden ? "Show" : "Hide"}</Btn>}
          <span className="hidden lg:block"><Btn href="/money/import">Import a statement</Btn></span>
          {adding.button}
          <Link href="/money/accounts" aria-label="Accounts" className={`${LOOK.plain} w-11 !px-0 lg:hidden`}><MoneyIcon name="wallet" /></Link>
        </>
      }
    >
      {late && <SalaryAsk data={data} free={free} onChange={reload} />}
      {!free.known ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <NoBalance data={data} onSaved={reload} />
          <RoughNumber data={data} title="Until then, a rougher number" />
        </div>
      ) : free.stale ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <OldBalance free={free} onSaved={reload} />
          <RoughNumber data={data} title="No balance? A rougher number" />
        </div>
      ) : free.free <= -1 ? (
        <Short data={data} free={free} onChange={reload} />
      ) : (
        <Hero data={data} free={free} />
      )}
      <div className="grid items-start gap-4 lg:grid-cols-3 lg:gap-5">
        <NeedsYou data={data} free={free} />
        <div className="space-y-4 lg:space-y-5">
          <BeforePayday data={data} free={free} />
          <ThisMonth data={data} />
        </div>
        <Latest data={data} count={laptop ? 5 : 3} onOpen={setEditing} />
      </div>
      {adding.rest}
      {editing && (
        <Sheet title="Edit payment" onClose={() => setEditing(null)}>
          <EditPayment txn={editing} people={peopleOf(data.settings)} today={data.today} onDone={() => { setEditing(null); reload(); }} />
        </Sheet>
      )}
    </MoneyShell>
  );
}
