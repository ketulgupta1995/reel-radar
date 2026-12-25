"use client";

import { useId, useState } from "react";
import { exportMoney, valueOf } from "@/lib/money/money";
import { finishSetup } from "@/lib/money/moneyActions";
import type { MoneyData } from "@/lib/money/moneyNow";
import { MoneyIcon } from "./MoneyIcon";
import { parseAmount } from "./savings/amount";
import { Btn, Card, Field, INPUT } from "./ui";
import { inr } from "./format";

const NEW = "new";
const LATER = "";

// Shown once, until answered on any device. Nothing here is required: blanks can be filled in later.
export function FirstTime({ data, onDone }: { data: MoneyData; onDone: () => void }) {
  const { savings, settings, txns } = data;
  const hasData = txns.length > 0 || savings.holdings.length > 0;
  const live = savings.holdings.filter((h) => !h.archivedMonth && !h.fd && h.spend !== "cash");
  const banks = [...live.filter((h) => h.categoryId === "bank"), ...live.filter((h) => h.categoryId !== "bank")];
  const open = savings.expenses.filter((e) => !e.paidOn);
  const [account, setAccount] = useState(banks.find((h) => h.spend === "bank")?.id ?? banks.find((h) => h.categoryId === "bank")?.id ?? (banks.length ? LATER : NEW));
  const [name, setName] = useState("");
  const [day, setDay] = useState(String(valueOf(settings, "salaryDay") ?? ""));
  const [income, setIncome] = useState(valueOf(settings, "income")?.toLocaleString("en-IN") ?? "");
  const [kept, setKeptText] = useState("");
  const [tried, setTried] = useState(false);
  const id = useId();

  const dayNo = day.trim() === "" ? undefined : Number(day);
  const badDay = dayNo !== undefined && !(Number.isInteger(dayNo) && dayNo >= 1 && dayNo <= 31);
  const amountOf = (t: string) => (t.trim() ? parseAmount(t) : undefined);
  const salary = amountOf(income);
  const keptNow = amountOf(kept);
  const error = "Type an amount, like 44,000";

  const finish = () => {
    setTried(true);
    if (badDay || salary === null || keptNow === null) return;
    if (hasData) exportMoney();
    finishSetup({ ...(account === NEW ? { accountName: name } : account !== LATER ? { accountId: account } : {}), day: dayNo, income: salary, kept: open.length ? keptNow : undefined });
    onDone();
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="pt-4 text-[34px] font-black leading-[1.05] tracking-tight [font-stretch:112%] lg:text-5xl">{hasData ? "Your money, in a new layout" : "Your money, in one place"}</h1>
      {hasData && (
        <Card label="What came along">
          <ul className="space-y-3">
            {["All your payments, family and limits", "Every past month of savings", "Bills, big expenses and FD details", "A backup file is saved to this device when you press Open Money"].map((t) => (
              <li key={t} className="flex gap-3 text-[15px]">
                <span className="text-emerald-300"><MoneyIcon name="check" /></span>
                {t}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="A few quick questions">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={id} className="text-[13px] text-bf-muted">Which account do you spend from?</label>
          <select id={id} value={account} onChange={(e) => setAccount(e.target.value)} className={INPUT}>
            {banks.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            <option value={NEW}>Another account</option>
            <option value={LATER}>I’ll say later</option>
          </select>
          {account !== NEW && account !== LATER && <span className="text-[13px] text-bf-muted">Already in your savings, so it isn’t counted twice</span>}
        </div>
        {account === NEW && <Field label="Its name" value={name} maxLength={80} placeholder="Salary bank" onChange={setName} />}
        <div className="grid grid-cols-2 gap-2">
          <Field label="What day does your salary come?" inputMode="numeric" placeholder="1" value={day} onChange={setDay} error={tried && badDay ? "A day from 1 to 31" : undefined} />
          <div className="flex flex-col justify-end">
            <Field label="Salary each month" inputMode="decimal" value={income} onChange={setIncome} error={tried && salary === null ? error : undefined} />
          </div>
        </div>
        {open.length > 0 && (
          <Field
            label="Kept already for big expenses"
            inputMode="decimal"
            placeholder="0"
            value={kept}
            onChange={setKeptText}
            note={`Split across your ${open.length === 1 ? "one big expense" : `${open.length} big expenses`}, ${inr(open.reduce((n, e) => n + e.amount, 0))} in all. You can change it later`}
            error={tried && keptNow === null ? error : undefined}
          />
        )}
        <Btn look="main" wide onClick={finish}>Open Money</Btn>
      </Card>
      {hasData && (
        <Card title="Where things went">
          <dl className="space-y-3 text-[15px]">
            {[["Everything you have", "Now, Money"], ["Payments and bills", "Spending, More"], ["Import", "Spending, More"], ["Settings", "More"]].map(([a, b]) => (
              <div key={a} className="flex justify-between gap-3">
                <dt className="text-bf-muted">{a}</dt>
                <dd className="font-extrabold">{b}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </div>
  );
}
