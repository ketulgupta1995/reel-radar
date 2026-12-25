import { ME, type MoneySettings, type Txn, type Value } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import type { BigExpense, Holding, Recurring, SavingsDoc } from "@/lib/money/savings";

// Builders for the Money tests. Everything here is made up.

let n = 0;
export const pay = (date: string, payee: string, amount: number, extra: Partial<Txn> = {}): Txn => ({ id: `t${++n}`, date, payee, amount, category: "food", kind: "spend", personId: ME, source: "manual", updatedAt: 1, ...extra });
export const upi = (date: string, payee: string, amount: number, extra: Partial<Txn> = {}): Txn => pay(date, payee, amount, { id: `gpay:${++n}`, source: "gpay", ...extra });
export const val = (key: string, value: number, extra: Partial<Value> = {}): Value => ({ key, value, updatedAt: 1, ...extra });
export const bill = (name: string, amount: number, day: number, extra: Partial<Recurring> = {}): Recurring => ({ id: name.toLowerCase().replace(/ /g, "-"), name, amount, day, kind: "expense", category: "bills", startMonth: "2026-01", updatedAt: 1, ...extra });
export const big = (name: string, amount: number, due: string, extra: Partial<BigExpense> = {}): BigExpense => ({ id: name.toLowerCase().replace(/ /g, "-"), name, amount, due, yearly: false, updatedAt: 1, ...extra });
export const at = (date: string, time = "09:00") => new Date(`${date}T${time}:00`).getTime();
export const bank = (balances: [string, number][], extra: Partial<Holding> = {}): Holding => ({ id: "bank-1", name: "Salary bank", categoryId: "bank", spend: "bank", balances: balances.map(([d, value]) => ({ at: d.includes("T") ? new Date(d).getTime() : at(d), value })), updatedAt: 1, ...extra });

export const data = (today: string, parts: { txns?: Txn[]; settings?: Partial<MoneySettings>; savings?: Partial<SavingsDoc>; time?: string } = {}): MoneyData => ({
  today,
  now: at(today, parts.time ?? "12:00"),
  txns: parts.txns ?? [],
  settings: { people: [], values: [], rules: [], months: [], ...parts.settings },
  savings: { categories: [], holdings: [], snapshots: [], expenses: [], recurring: [], ticks: [], ...parts.savings },
});
