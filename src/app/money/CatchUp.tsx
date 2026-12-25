"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ME, deleteTxn, peopleOf, type Txn } from "@/lib/money";
import { payFamily } from "@/lib/moneyActions";
import type { MoneyData } from "@/lib/moneyNow";
import { catchUp, type CatchUp } from "@/lib/moneySpend";
import { BalanceBox } from "./BalanceBox";
import { MoneyIcon, type MoneyIconName } from "./MoneyIcon";
import { Btn, Card, Muted } from "./ui";
import { day, inr, rs } from "./format";
import { APP, nameOf } from "./words";

type Line = { icon: MoneyIconName; tone: string; title: ReactNode; sub: string; action: ReactNode };

// The few things that keep the numbers right. On a laptop they are lines in one card on Now (`compact`), on a phone a
// page of cards, where the balance is typed in place.
export function CatchUpList({ data, compact = false, onChange }: { data: MoneyData; compact?: boolean; onChange: () => void }) {
  const [paid, setPaid] = useState<{ txn: Txn; words: string } | null>(null);
  const items = catchUp(data);
  const people = peopleOf(data.settings);

  const lineOf = (i: CatchUp): Line => {
    if (i.id === "balance") return { icon: "bank", tone: "text-gold", title: "Check your bank balance", sub: i.days === null ? "Not typed in yet" : `Last typed ${i.days} days ago`, action: <Btn href="/money/balance">Type it</Btn> };
    if (i.id === "gap") return { icon: "alert", tone: i.gap.missing > 0 ? "text-bf-late" : "text-gold", title: i.gap.missing > 0 ? `${rs(i.gap.missing)} isn’t recorded` : `${rs(-i.gap.missing)} more than expected`, sub: i.gap.missing > 0 ? "Your bank has less than expected" : "Money came in that isn’t recorded", action: <Btn href="/money/balance">{i.gap.missing > 0 ? "Find it" : "Look"}</Btn> };
    if (i.id === "payday") return { icon: "cash", tone: "text-gold", title: "When does your salary come?", sub: "Then this counts to payday, not the month’s end", action: <Btn href="/money/settings">Set it</Btn> };
    if (i.id === "sort") return { icon: "other", tone: "text-sky-300", title: `${i.payees} payee${i.payees === 1 ? "" : "s"} to sort`, sub: `${rs(i.total)} has no sure category`, action: <Btn href="/money/sort">Sort</Btn> };
    if ("source" in i) return { icon: "file", tone: "text-gold", title: `${i.source.person === ME ? "" : `${nameOf(people, i.source.person)}’s `}${APP[i.source.app]}${compact ? ` stops at ${day(i.source.upTo)}` : ""}`, sub: `Stops at ${day(i.source.upTo)}, ${i.source.days} days missing`, action: <Btn href="/money/import">Import</Btn> };
    const name = i.person.name.split(" ")[0];
    return {
      icon: "family", tone: "text-pink-300",
      title: <Link href={`/money/family#${i.person.id}`} className="hover:text-gold">You owe {name} {rs(i.amount)}</Link>,
      sub: i.since ? `Since you paid on ${day(i.since)}` : "You haven’t paid them yet",
      action: <Btn onClick={() => { setPaid({ txn: payFamily(i.person, i.amount), words: `Saved: you paid ${name} ${inr(i.amount)}.` }); onChange(); }}>I’ve paid</Btn>,
    };
  };

  const undo = paid && (
    <p role="status" className="flex items-center justify-between gap-3 text-sm text-emerald-300">
      {paid.words}
      <button type="button" onClick={() => { deleteTxn(paid.txn); setPaid(null); onChange(); }} className="min-h-[44px] px-2 font-bold text-gold hover:underline">Undo</button>
    </p>
  );
  if (compact)
    return !items.length && !paid ? null : (
      <Card title="Catch up" right={items.length > 0 && <span className="text-sm text-bf-muted">{things(items.length)}</span>}>
        {undo}
        <ul className="space-y-1">
          {items.map((i) => {
            const l = lineOf(i);
            return (
              <li key={i.id} className="flex min-h-[47px] items-center gap-3 text-[15px]">
                <span className={l.tone}><MoneyIcon name={l.icon} /></span>
                <b className="min-w-0 flex-1 break-words" title={l.sub}>{l.title}</b>
                {l.action}
              </li>
            );
          })}
        </ul>
      </Card>
    );
  return (
    <>
      {undo}
      {items.map((i) => {
        const l = lineOf(i);
        const typed = i.id === "balance" && i.expected !== null;
        return (
          <section key={i.id} aria-label={i.id === "balance" ? "Check your balance" : undefined} className="space-y-3.5 rounded-2xl bg-bf-s1 p-4">
            <div className="flex items-center gap-3">
              <span className={`${l.tone} ${typed ? "self-start" : ""}`}><MoneyIcon name={l.icon} size={22} /></span>
              <div className="min-w-0 flex-1 text-[15px]">
                <b className="break-words">{l.title}</b>
                <div className="text-[13px] text-bf-muted">{i.id === "balance" && i.expected !== null ? `It should be about ${rs(i.expected)}. If it isn’t, we’ll help you find what’s missing.` : l.sub}</div>
              </div>
              {!typed && l.action}
            </div>
            {typed && <BalanceBox kind="bank" inline label="What does your bank app say now?" button="Save" onSaved={onChange} />}
          </section>
        );
      })}
      {items.length ? <p className="px-6 text-center text-sm text-bf-muted">Do these and Now, Month and Future are all correct.</p> : <Card label="All done"><p className="flex gap-3 text-[15px]"><span className="text-emerald-300"><MoneyIcon name="check" /></span><b>All caught up.</b></p><Muted>Now, Month and Future have everything they need.</Muted></Card>}
    </>
  );
}
export const things = (n: number) => `${n} quick thing${n === 1 ? "" : "s"}`;
