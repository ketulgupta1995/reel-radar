"use client";

import { useState } from "react";
import { saveExpense } from "@/lib/savings";
import { MAX_NAME } from "@/lib/savingsLimits";
import { afford } from "@/lib/moneySpend";
import type { MoneyData } from "@/lib/moneyNow";
import { MoneyIcon, type MoneyIconName } from "./MoneyIcon";
import { Sheet } from "./Sheet";
import { Btn, Field, IconTile, Muted, TONE } from "./ui";
import { dayMonth, monthName, rs } from "./format";

const COUNT = ["", "one salary", "two salaries", "three salaries", "four salaries", "five salaries", "six salaries"];

// "Can I afford it?": what buying it now would leave, and when it doesn't fit, what would work instead.
export function Afford({ data, amount, name, onChange, onSaved, onClose }: { data: MoneyData; amount: number; name: string; onChange: () => void; onSaved: () => void; onClose: () => void }) {
  const [saving, setSaving] = useState(false);
  const [what, setWhat] = useState(name);
  const [saved, setSaved] = useState("");
  const a = afford(data, amount);
  const over = !!a.limit && a.limit.after < 0;
  const short = !!a.bank && a.bank.after < 0;
  const until = data.settings.values.some((v) => v.key === "salaryDay") ? "before payday" : "this month";
  const why = !a.limit && !a.bank
    ? "Type your bank balance or set a spending limit, and this can answer."
    : a.fits
      ? "It fits, with your bills, family and big expenses already taken off."
      : over && !short
        ? a.bank ? "Your bank can pay for it, but your own limit can’t." : "It’s more than your own limit has left."
        : over ? "Neither your limit nor your bank has room for it." : a.limit ? "Your limit has room, but the bank needs that money for something else." : "The bank needs that money for something else.";
  const keep = () => {
    saveExpense({ name: what.trim(), amount, due: a.save!.due, yearly: false });
    setSaved(`${what.trim()} is in your big expenses. ${rs(a.save!.each)} is kept for it from each salary.`);
    setSaving(false);
    onSaved();
  };
  return (
    <Sheet
      title="Can I afford it?"
      onClose={onClose}
      footer={<div className="grid grid-cols-2 gap-2.5"><Btn onClick={onChange}>I bought it</Btn><Btn look="main" onClick={onClose}>Done</Btn></div>}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-bf-s2 p-3 pl-4">
          <div className="min-w-0"><div className="truncate text-[13px] text-bf-muted">{name || "This costs"}</div><div className="text-2xl font-black tracking-tight tabular-nums [font-stretch:112%]">{rs(amount)}</div></div>
          <Btn look="raised" onClick={onChange}>Change</Btn>
        </div>
        <div role="status">
          <p className={`text-[34px] font-black leading-tight tracking-tight [font-stretch:112%] ${!a.limit && !a.bank ? "" : a.fits ? "text-emerald-300" : "text-bf-late"}`}>{!a.limit && !a.bank ? "Can’t say yet" : a.fits ? "Yes, you can" : `Not ${until}`}</p>
          <p className="mt-1 text-[15px] text-bf-muted">{why}</p>
        </div>
        <ul className="divide-y divide-bf-line/60">
          {a.limit && <Line icon="target" title="Your limit" sub={a.limit.after + amount >= 0 ? `${rs(a.limit.after + amount)} left before this` : "Used up already"} after={a.limit.after} bad="over" />}
          {a.bank && <Line icon="bank" title="Your bank" sub="After bills, family and big expenses" after={a.bank.after} bad="short" />}
        </ul>
        {saved ? (
          <p role="status" className="text-sm text-emerald-300">{saved}</p>
        ) : (a.later || a.save) && (
          <section aria-label="Better ways" className="space-y-2.5">
            <h3 className="text-[17px] font-extrabold">Better ways</h3>
            {a.later && (
              <div className="flex items-center gap-3 rounded-xl bg-bf-s2 p-3.5">
                <span className="text-gold"><MoneyIcon name="calendar" /></span>
                <div className="text-[15px]"><b>Buy it after {dayMonth(a.later.date)}</b><div className="text-[13px] text-bf-muted">Leaves about {rs(a.later.left)} after bills and usual spending</div></div>
              </div>
            )}
            {a.save && !saving && (
              <button type="button" onClick={() => setSaving(true)} className="flex w-full items-center gap-3 rounded-xl bg-bf-s2 p-3.5 text-left hover:bg-bf-line/60">
                <span className="text-emerald-300"><MoneyIcon name="target" /></span>
                <span className="flex-1 text-[15px]"><b>Save up for it</b><span className="block text-[13px] text-bf-muted">{rs(a.save.each)} from {COUNT[a.save.months] ?? `${a.save.months} salaries`}, ready in {monthName(a.save.due)}</span></span>
                <MoneyIcon name="next" size={18} className="text-bf-muted" />
              </button>
            )}
            {a.save && saving && (
              <form className="space-y-3 rounded-xl bg-bf-s2 p-3.5" onSubmit={(e) => { e.preventDefault(); if (what.trim()) keep(); }}>
                <Field label="What are you saving for?" autoFocus maxLength={MAX_NAME} value={what} onChange={setWhat} />
                <Muted>It joins your big expenses: {rs(a.save.each)} is set aside from each salary until {monthName(a.save.due)}.</Muted>
                <Btn look="main" wide type="submit" disabled={!what.trim()}>Keep {rs(a.save.each)} a month</Btn>
              </form>
            )}
          </section>
        )}
      </div>
    </Sheet>
  );
}

const Line = ({ icon, title, sub, after, bad }: { icon: MoneyIconName; title: string; sub: string; after: number; bad: string }) => (
  <li className="flex items-center gap-3 py-3 text-[15px]">
    <IconTile name={icon} />
    <div className="min-w-0 flex-1"><b>{title}</b><div className="text-[13px] text-bf-muted">{sub}</div></div>
    <b className={`shrink-0 tabular-nums ${after < 0 ? TONE.late : TONE.good}`}>{rs(Math.abs(after))} {after < 0 ? bad : "left"}</b>
  </li>
);
