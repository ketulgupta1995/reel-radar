"use client";

// Money's unpaid bills and SIPs, for the day they're due. They are worked out from this browser's copy of Money each time
// and never made into tasks: the planner's docs aren't encrypted and Money's are, so a bill's name stays out of them.
// Ticking one marks it paid in Money. Imported on demand, so the planner's own bundle doesn't carry Money's code.
import { monthKey } from "@/lib/money/money";
import { loadMoneyData } from "@/lib/money/moneyActions";
import { billsToCome } from "@/lib/money/moneyNow";
import { SAVINGS_DOC, clearTick, setTick } from "@/lib/money/savings";
import { syncKeys } from "@/lib/sync";
import { shiftDate } from "./todos";

export type DueBill = { id: string; name: string; date: string; saving: boolean }; // date: YYYY-MM-DD it's due; saving: a SIP

const SETTINGS_DOC = "money-settings"; // when spending was started fresh, which leaves older bills out
const monthOf = (date: string) => date.slice(0, 7);

// Pull what bills are worked out from: the bills, the settings, and the month's payments (one may have paid a bill).
// Resolves to whether anything changed here.
export async function syncBills(date: string): Promise<boolean> {
  return !!(await syncKeys([SETTINGS_DOC, SAVINGS_DOC, monthKey(monthOf(date))]))?.length;
}

// Today: everything still unpaid this month that is due by now. A later day: what falls due on it. Past days have none.
export function billsOn(date: string, today: string): DueBill[] {
  if (date < today) return [];
  const from = date === today ? `${monthOf(date)}-01` : date;
  return billsToCome(loadMoneyData(), from, shiftDate(date, 1))
    .filter((b) => b.date >= from)
    .map((b) => ({ id: b.item.id, name: b.item.name, date: b.date, saving: b.item.kind === "saving" }));
}

export const payBill = (b: DueBill) => setTick(b.id, monthOf(b.date), "paid");
export const unpayBill = (b: DueBill) => clearTick(b.id, monthOf(b.date));
