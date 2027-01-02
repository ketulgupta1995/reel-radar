"use client";

import { useState } from "react";
import { valueOf } from "@/lib/money/money";
import { notABill } from "@/lib/money/moneyActions";
import { billGuess, billIdeas, priceChanges, salaryDay, type BillIdea } from "@/lib/money/moneyNow";
import { clearTick, setTick, type Recurring } from "@/lib/money/savings";
import { monthOf, monthlyPlan, paidState, recurringChecklist, type RecurringRow } from "@/lib/money/savingsMath";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { Btn, Card, IconTile, Muted, Row, Rows } from "../ui";
import { useMoney } from "../useMoney";
import { day, monthName, ordinal, rs } from "../format";
import { APP } from "../words";
import { BillForm } from "./BillForm";

const iconOf = (r: Recurring) => (r.kind === "saving" ? "grow" : (r.category ?? "bills"));
type Open = { item: Recurring } | { idea?: BillIdea };

// The monthly plan, what is still to pay this month, and what is paid.
export default function BillsPage() {
  const { data, reload } = useMoney();
  const [open, setOpen] = useState<Open | null>(null);
  if (!data) return <MoneyShell active="bills" />;
  const { recurring, ticks, expenses } = data.savings;
  const month = monthOf(data.today);
  const list = recurringChecklist(recurring, month, ticks, data.txns);
  const rows = [...list.expense.rows, ...list.saving.rows].sort((a, b) => a.day - b.day || a.item.name.localeCompare(b.item.name));
  const toPay = rows.filter((r) => !r.state.paid);
  const paid = rows.filter((r) => r.state.paid);
  const later = recurring.filter((r) => r.startMonth > month);
  const ended = recurring.filter((r) => r.endMonth && r.endMonth < month);
  const plan = monthlyPlan({ income: valueOf(data.settings, "income"), recurring, expenses, month });
  const was = new Map(priceChanges(data, month).map((c) => [c.item.id, c.was]));
  const payday = salaryDay(data.settings);
  const at = (r: RecurringRow) => day(`${month}-${String(r.day).padStart(2, "0")}`);
  const act = (fn: () => void) => () => { fn(); reload(); };

  // Taking a hand tick away is enough, unless a payment would then mark it paid again.
  const undo = ({ item, state }: RecurringRow) => {
    const rest = ticks.filter((t) => t.id !== `${item.id}:${month}`);
    if (state.by === "match" || paidState(item, month, rest, data.txns, recurring).paid) setTick(item.id, month, "unpaid");
    else clearTick(item.id, month);
  };
  const how = (r: RecurringRow) => {
    const tick = ticks.find((t) => t.id === `${r.item.id}:${month}`);
    if (tick?.skip) return "Skipped this month";
    const before = was.get(r.item.id);
    if (r.state.txn) return [day(r.state.txn.date), before !== undefined ? `was ${rs(before)}` : r.state.txn.source === "gpay" || r.state.txn.source === "paytm" ? `found in ${APP[r.state.txn.source]}` : "found in your payments"].join(", ");
    return `${at(r)}, you ticked it`;
  };
  const add = <Btn look="main" wide onClick={() => setOpen({})}><MoneyIcon name="plus" size={18} /> Add a bill or SIP</Btn>;

  return (
    <MoneyShell active="bills" title="Bills and SIPs" kicker={`${monthName(month)}, ${list.paid} of ${list.total} paid`} back={TO_MORE} right={<span className="hidden lg:block">{add}</span>}>
      <div className="grid items-start gap-3.5 lg:grid-cols-3 lg:gap-5">
        <div className="space-y-3.5 lg:space-y-5">
          <Card title="Each month" right={payday && <span className="text-[13px] text-bf-muted">salary on the {ordinal(payday)}</span>}>
            {plan.hasIncome ? (
              <dl className="space-y-2.5 text-[15px]">
                {[["Salary", rs(plan.income)], ["Bills", `− ${rs(plan.recurringExpenses)}`], ["SIPs", `− ${rs(plan.sips)}`], ["For big expenses", `− ${rs(plan.forBigExpenses)}`]].map(([a, b], i) => (
                  <div key={a} className={`flex justify-between gap-3 ${i ? "text-bf-muted" : ""}`}>
                    <dt>{a}</dt>
                    <dd className="font-bold tabular-nums">{b}</dd>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-3 border-t border-bf-line/60 pt-2.5">
                  <dt className="font-bold">Left for daily spending</dt>
                  <dd className={`text-2xl font-extrabold tracking-tight tabular-nums ${plan.leftOver < 0 ? "text-bf-late" : "text-gold"}`}>{plan.leftOver < 0 ? `${rs(plan.shortBy)} short` : rs(plan.leftOver)}</dd>
                </div>
              </dl>
            ) : (
              <><Muted>Add your salary to see what bills, SIPs and big expenses leave for daily spending.</Muted><Btn wide href="/money/plan">Add your salary</Btn></>
            )}
          </Card>
          {billIdeas(data).slice(0, 3).map((idea) => (
            <Card key={idea.key} label={`Is ${idea.payee} a bill?`}>
              <p className="flex items-center gap-3 text-[15px]">
                <IconTile name="bills" />
                <span><b>Is this a bill?</b> You’ve paid {idea.payee} {rs(idea.amount)} around the {ordinal(idea.day)}, three months running.</span>
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <Btn onClick={() => setOpen({ idea })}>Add it</Btn>
                <Btn onClick={act(() => notABill(idea.payee))}>No</Btn>
              </div>
            </Card>
          ))}
        </div>
        <Card title="Still to pay" right={<span className="text-[13px] text-bf-muted">{toPay.length} of {rows.length}</span>}>
          {toPay.length ? (
            <>
              <Rows>
                {toPay.map((r) => {
                  const g = billGuess(data, r.item, month);
                  const saving = r.item.kind === "saving";
                  return <Row key={r.item.id} icon={iconOf(r.item)} title={r.item.name} sub={`${at(r)}${saving ? ", to savings" : g.guess ? ", about" : ""}`} value={rs(g.amount)} tone={saving ? "good" : "ink"} onClick={() => setOpen({ item: r.item })} action={<Btn label={`${r.item.name} is paid`} onClick={act(() => setTick(r.item.id, month, "paid"))}>Paid</Btn>} />;
                })}
              </Rows>
              <Muted>Tap a bill to change or delete it. One that is on your statement is ticked for you.</Muted>
            </>
          ) : (
            <Muted>{rows.length ? `Everything for ${monthName(month)} is paid.` : "Rent, subscriptions, EMIs and SIPs you pay every month go here."}</Muted>
          )}
        </Card>
        {paid.length > 0 && (
          <Card title="Paid" right={<span className="text-[13px] text-bf-muted">{paid.length} of {rows.length}</span>}>
            <Rows>
              {paid.map((r) => <Row key={r.item.id} icon={iconOf(r.item)} title={r.item.name} sub={how(r)} value={rs(r.state.actual ?? r.item.amount)} tone={was.has(r.item.id) ? "late" : r.item.kind === "saving" ? "good" : "ink"} onClick={() => setOpen({ item: r.item })} action={<Btn label={`${r.item.name} isn’t paid`} onClick={act(() => undo(r))}>Undo</Btn>} />)}
            </Rows>
            <Muted>Ticking a bill never adds a payment, so nothing counts twice.</Muted>
          </Card>
        )}
      </div>
      {later.length + ended.length > 0 && (
        <Card title="Not this month">
          <Rows>
            {later.map((r) => <Row key={r.id} icon={iconOf(r)} title={r.name} sub={`Starts in ${monthName(r.startMonth)} ${r.startMonth.slice(0, 4)}`} value={rs(r.amount)} tone="muted" onClick={() => setOpen({ item: r })} />)}
            {ended.map((r) => <Row key={r.id} icon={iconOf(r)} title={r.name} sub={`Ended in ${monthName(r.endMonth!)} ${r.endMonth!.slice(0, 4)}`} value={rs(r.amount)} tone="muted" onClick={() => setOpen({ item: r })} />)}
          </Rows>
        </Card>
      )}
      <div className="lg:hidden">{add}</div>
      {open && (
        <Sheet title={"item" in open ? open.item.name : "Add a bill or SIP"} onClose={() => setOpen(null)}>
          <BillForm item={"item" in open ? open.item : undefined} start={"idea" in open && open.idea ? { name: open.idea.payee, amount: open.idea.amount, day: open.idea.day, match: open.idea.payee, startMonth: open.idea.since } : undefined} data={data} onSaved={() => { setOpen(null); reload(); }} />
        </Sheet>
      )}
    </MoneyShell>
  );
}
