"use client";

import { useEffect, useState } from "react";
import type { DueBill } from "@/lib/todos/moneyBills";
import { Icon } from "./Icon";
import { formatShortDate } from "./planner";

const bills = () => import("@/lib/todos/moneyBills");

// Money's unpaid bills for the day shown: this device's copy at once, then after a sync. Read again with `reload`.
export function useBills(date: string | null, today: string | null, synced: boolean): { list: DueBill[]; reload: () => void } {
  const [list, setList] = useState<DueBill[]>([]);
  const [round, setRound] = useState(0);
  useEffect(() => {
    setList([]);
  }, [date]);
  useEffect(() => {
    if (!date || !today || date < today) return;
    let live = true;
    void bills().then(async (m) => {
      if (live) setList(m.billsOn(date, today));
      if (synced && (await m.syncBills(date)) && live) setList(m.billsOn(date, today));
    });
    return () => {
      live = false;
    };
  }, [date, today, synced, round]);
  return { list, reload: () => setRound((n) => n + 1) };
}

// Above the tasks without a time. No amount: that stays in Money. Ticking one marks it paid there.
export function Bills({ list, today, onChanged, onMessage }: { list: DueBill[]; today: string; onChanged: () => void; onMessage: (text: string, undo?: () => void) => void }) {
  if (!list.length) return null;
  const pay = async (b: DueBill) => {
    const m = await bills();
    m.payBill(b);
    onChanged();
    onMessage(`Paid: ${b.name}`, () => {
      m.unpayBill(b);
      onChanged();
      onMessage(`${b.name} is unpaid again`);
    });
  };
  return (
    <ul aria-label="Bills due" className="flex flex-col gap-1.5">
      {list.map((b) => (
        <li key={`${b.id}:${b.date}`} className="flex min-h-[46px] items-center gap-2 rounded-xl bg-bf-s2 pl-3 lg:min-h-10 lg:rounded-[10px]">
          <Icon name="due" className={`shrink-0 text-base ${b.date < today ? "text-bf-late" : "text-bf-muted"}`} />
          <span className="flex min-w-0 flex-1 flex-col py-1.5">
            <span className="break-words text-[15px] font-bold leading-tight lg:text-sm lg:leading-tight">{b.name}</span>
            <span className={`font-bfm text-[11px] ${b.date < today ? "text-bf-late" : "text-bf-muted"}`}>
              {b.saving ? "Saving" : "Bill"} · {b.date < today ? `was due ${formatShortDate(b.date)}` : b.date === today ? "due today" : `due ${formatShortDate(b.date)}`}
            </span>
          </span>
          <button onClick={() => void pay(b)} aria-label={`${b.name} is paid`} className="mr-1.5 min-h-9 shrink-0 rounded-lg bg-bf-ink px-3 text-xs font-extrabold text-bf-bg lg:min-h-7">
            Paid
          </button>
        </li>
      ))}
    </ul>
  );
}
