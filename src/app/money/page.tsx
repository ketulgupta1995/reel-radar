"use client";

import { useState } from "react";
import { peopleOf, type Txn } from "@/lib/money";
import { isSetUp } from "@/lib/moneyActions";
import { canSpend, catchUp, freshSummary } from "@/lib/moneySpend";
import { AddButton } from "./AddPayment";
import { CatchUpList, things } from "./CatchUp";
import { EditPayment } from "./EditPayment";
import { FirstTime } from "./FirstTime";
import { MoneyIcon } from "./MoneyIcon";
import { BillsLate, DaysToPayday, Hero, Latest, NoBalance, OldNumber, Over, RoughNumber, SUMMARY_SEEN, SalaryAsk, Short, SummaryLine } from "./NowParts";
import { MoneyShell, Sheet } from "./shared";
import { Btn, LineLink } from "./ui";
import { hideChosen, showAmounts, useLaptop, useMoney } from "./useMoney";
import { longDay } from "./format";

// Now: what you can spend, how sure that is, the days to payday, and what needs you.
export default function NowPage() {
  const { data, reload, synced, hidden } = useMoney();
  const laptop = useLaptop();
  const [editing, setEditing] = useState<Txn | null>(null);

  if (!data) return <MoneyShell active="now" />;
  // Another device may have answered already, so this waits for the first sync.
  if (!isSetUp(data)) return <MoneyShell active="now">{synced ? <FirstTime data={data} onDone={reload} /> : <p role="status" className="pt-6 text-sm text-bf-muted">Getting your latest numbers…</p>}</MoneyShell>;

  const c = canSpend(data);
  const late = !c.free.period.arrived;
  const todo = laptop ? 0 : catchUp(data).length;
  const summary = freshSummary(data);
  const cards = laptop ? "grid items-start gap-5 lg:grid-cols-2" : "space-y-4";
  return (
    <MoneyShell
      active="now"
      title="Now"
      kicker={longDay(data.today)}
      right={
        <>
          {hideChosen() && <Btn onClick={() => showAmounts(hidden)} label={hidden ? "Show amounts" : "Hide amounts"}><MoneyIcon name="eye" size={18} /> {hidden ? "Show" : "Hide"}</Btn>}
          <span className="lg:hidden"><Btn href="/money/import"><MoneyIcon name="import" size={18} /> Import</Btn></span>
          <AddButton />
        </>
      }
    >
      {late && <SalaryAsk data={data} free={c.free} onChange={reload} />}
      {c.state === "none" ? (
        <div className={cards}>
          <NoBalance data={data} onSaved={reload} />
          <RoughNumber data={data} title="Until then, a rougher number" />
        </div>
      ) : c.state === "ok" ? (
        <Hero c={c} />
      ) : (
        <div className={cards}>
          {c.state === "short" ? <Short data={data} free={c.free} onChange={reload} /> : c.state === "over" ? <Over data={data} c={c} onChange={reload} /> : <OldNumber data={data} c={c} onSaved={reload} />}
        </div>
      )}
      {summary && localStorage.getItem(SUMMARY_SEEN) !== summary && <SummaryLine month={summary} />}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-5">
        <div className="min-w-0 space-y-4 lg:space-y-5">
          {late ? <BillsLate data={data} free={c.free} /> : <DaysToPayday data={data} free={c.free} />}
          {laptop && <CatchUpList data={data} compact onChange={reload} />}
        </div>
        <div className="min-w-0 space-y-4">
          {todo > 0 && <LineLink href="/money/catch-up" icon="alert" tone="gold" title="Catch up" value={things(todo)} />}
          <Latest data={data} laptop={laptop} onOpen={setEditing} />
        </div>
      </div>
      {editing && (
        <Sheet title="Edit payment" onClose={() => setEditing(null)}>
          <EditPayment txn={editing} people={peopleOf(data.settings)} today={data.today} onDone={() => { setEditing(null); reload(); }} />
        </Sheet>
      )}
    </MoneyShell>
  );
}
