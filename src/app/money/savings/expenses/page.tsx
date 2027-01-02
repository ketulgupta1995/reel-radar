"use client";

import { useState } from "react";
import { keepEach, keptRows, keptTotal, period } from "@/lib/money/moneyNow";
import { payExpense, unpayExpense, type BigExpense } from "@/lib/money/savings";
import { dueIn12, fdEvents, monthOf, pastExpenses, shiftMonth } from "@/lib/money/savingsMath";
import { MoneyShell, Sheet } from "../../shared";
import { Btn, Card, Muted, Row, Rows, Tile } from "../../ui";
import { useMoney } from "../../useMoney";
import { dayYear, monthName, rs } from "../../format";
import { ExpenseForm } from "../ExpenseForm";
import { BigRow } from "../parts";

// Money kept for things that come once in a while: a trip, insurance, a phone.
export default function BigExpensesPage() {
  const { data, reload } = useMoney();
  const [editing, setEditing] = useState<BigExpense | null>(null);
  if (!data) return <MoneyShell active="future" />;
  const { today, savings } = data;
  const month = monthOf(today);
  const rows = keptRows(data);
  const events = fdEvents(savings.holdings, month, today).filter((e) => e.kind === "matures");
  const past = pastExpenses(savings.expenses);
  const year = dueIn12(savings.expenses, month);
  const act = (fn: () => void) => () => { fn(); reload(); };
  // Next year's copy of a yearly one, made when this one was paid.
  const again = (e: BigExpense) => e.yearly && savings.expenses.find((x) => x.name === e.name && x.due === shiftMonth(e.due, 12));

  return (
    <MoneyShell active="future" title="Big expenses" kicker={year ? `${rs(year)} in the next 12 months` : undefined} back={{ href: "/money/savings", label: "Money" }}>
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-3.5 lg:space-y-5">
          <Card label="Kept">
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Kept so far" value={rs(keptTotal(data))} sub="in your bank account" tone="good" />
              <Tile label="Keep each month" value={rs(keepEach(data))} sub={`from ${monthName(shiftMonth(period(data).payMonth, 1))}`} />
            </div>
            <Muted>This money stays in the bank account you spend from, so it isn’t counted as money to spend until you use it.</Muted>
          </Card>
          <Card title="Coming up" right={rows.length > 0 && <span className="text-[13px] text-bf-muted">{rs(rows.reduce((n, e) => n + e.amount, 0))}</span>}>
            {rows.length ? (
              <ul className="space-y-[18px]">
                {rows.map((e) => <BigRow key={e.id} e={e} today={today} onEdit={() => setEditing(savings.expenses.find((x) => x.id === e.id)!)} action={<Btn label={`${e.name} is paid`} onClick={act(() => payExpense(e.id, today))}>Paid</Btn>} />)}
              </ul>
            ) : (
              <Muted>Nothing coming up. Add things like insurance, a trip or a new phone, and a little is kept for each from every salary.</Muted>
            )}
          </Card>
        </div>
        <div className="space-y-3.5 lg:space-y-5">
          <Card title="Add a big expense"><ExpenseForm data={data} onSaved={reload} /></Card>
          {events.length > 0 && (
            <Card title="Money coming in">
              <Rows>{events.map((e) => <Row key={e.holdingId} icon="bank" title={`${e.name} ends`} sub={dayYear(e.date)} value={`+${rs(e.amount)}`} tone="good" href={`/money/savings/holding/${e.holdingId}`} />)}</Rows>
            </Card>
          )}
          {past.length > 0 && (
            <Card title="Paid">
              <Rows>
                {past.map((e) => <Row key={e.id} icon="check" title={e.name} sub={`${dayYear(e.paidOn!)}${again(e) ? `, added again for ${Number(e.due.slice(0, 4)) + 1}` : ""}`} value={rs(e.amount)} onClick={() => setEditing(e)} action={<Btn label={`${e.name} isn’t paid`} onClick={act(() => unpayExpense(e.id))}>Undo</Btn>} />)}
              </Rows>
            </Card>
          )}
        </div>
      </div>
      {editing && (
        <Sheet title={editing.name} onClose={() => setEditing(null)}>
          <ExpenseForm data={data} expense={editing} onSaved={() => { setEditing(null); reload(); }} />
        </Sheet>
      )}
    </MoneyShell>
  );
}
