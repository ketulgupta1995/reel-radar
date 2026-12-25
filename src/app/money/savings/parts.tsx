"use client";

// Pieces the Your money screens share.

import { useState, type ReactNode } from "react";
import { inflationOf, slabTax, type KeptRow, type MoneyData } from "@/lib/money/moneyNow";
import { archiveHolding, confirmFdRate, renewHolding, setFdEnding, type Holding } from "@/lib/money/savings";
import { afterTax, fdMatured, fdRate, termEnd, type RenewalPrompt } from "@/lib/money/savingsMath";
import { MoneyIcon } from "../MoneyIcon";
import { Bar, Btn, COLORS, Card, Field } from "../ui";
import { day, dayYear, rs } from "../format";
import { parseRate } from "./amount";
import { dueName } from "./ExpenseForm";

export const pct = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
export const plus = (n: number) => `${n < 0 ? "−" : "+"}${rs(Math.abs(n))}`;
export const nearDate = (date: string, today: string) => (date.slice(0, 4) === today.slice(0, 4) || date.slice(0, 7) <= `${Number(today.slice(0, 4)) + 1}${today.slice(4, 7)}` ? day(date) : dayYear(date));

export const Pairs = ({ rows }: { rows: [ReactNode, ReactNode, string?][] }) => (
  <dl className="space-y-3 text-[15px]">
    {rows.map(([a, b, tone], i) => (
      <div key={i} className="flex justify-between gap-3">
        <dt className="min-w-0 break-words text-bf-muted">{a}</dt>
        <dd className={`shrink-0 font-bold tabular-nums ${tone ?? ""}`}>{b}</dd>
      </div>
    ))}
  </dl>
);

// "Your FD renewed on 14 Dec. Is it still 7.0%?"
export function RenewalAsk({ prompt, onDone }: { prompt: RenewalPrompt; onDone: () => void }) {
  const [rate, setRate] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const save = (n: number) => {
    confirmFdRate(prompt.holdingId, prompt.date, n);
    onDone();
  };
  return (
    <Card label={`${prompt.name} renewed`} tone="gold">
      <p className="flex gap-3 text-sm">
        <span className="text-gold"><MoneyIcon name="bank" /></span>
        <span><b>{prompt.name} renewed on {day(prompt.date)}.</b> Is it still {prompt.rate}%?</span>
      </p>
      {rate === null ? (
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => save(prompt.rate)}>Yes, {prompt.rate}%</Btn>
          <Btn onClick={() => setRate("")}>New rate</Btn>
        </div>
      ) : (
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); const n = parseRate(rate); if (n === null) setBad(true); else save(n); }}>
          <div className="flex-1"><Field label="New rate (%)" autoFocus inputMode="decimal" value={rate} onChange={(v) => { setRate(v); setBad(false); }} error={bad ? "A number from 0 to 100, like 7.1." : undefined} /></div>
          <Btn type="submit">Save</Btn>
        </form>
      )}
    </Card>
  );
}

// An FD that won't renew by itself, near its end or past it: renew it, or use the money.
export function EndingChoice({ h, data, onDone, onRenewed, open = true }: { h: Holding; data: MoneyData; onDone: () => void; onRenewed?: (id: string) => void; open?: boolean }) {
  const [rate, setRate] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { today } = data;
  const tax = h.taxFree ? 0 : slabTax(data.settings);
  const end = termEnd(h.fd!, today, tax);
  if (!end) return null;
  const over = fdMatured(h.fd!, today);
  const now = fdRate(h.fd!, today);
  const after = afterTax(now, tax);
  const inflation = inflationOf(data.settings);
  const gap = after - inflation;
  const act = (fn: () => void) => () => { fn(); onDone(); };
  const renew = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseRate(rate!);
    if (n === null) return setError("A number from 0 to 100, like 7.1.");
    const next = renewHolding(h.id, today, n);
    if (!next) return setError("This FD was already renewed.");
    onDone();
    onRenewed?.(next.id);
  };
  return (
    <div className="space-y-3">
      <div>
        <b>{over ? `${h.name} ended on ${nearDate(end.date, today)}` : `${h.name} ends on ${nearDate(end.date, today)}`}</b>
        <p className="text-sm text-bf-muted">
          {over ? `It came to ${rs(end.before)}. Renew it, or say the money has moved.` : `You’ll get about ${rs(end.before)}. It pays ${now}%${tax ? `, or ${pct(after)} after tax` : ""}, ${Math.abs(gap) < 0.05 ? "level with" : gap < -0.5 ? "under" : gap < 0 ? "just under" : gap < 0.5 ? "just over" : "ahead of"} ${inflation}% inflation.`}
        </p>
      </div>
      {rate !== null ? (
        <form className="flex items-end gap-2" onSubmit={renew}>
          <div className="flex-1"><Field label="New rate (%)" autoFocus inputMode="decimal" value={rate} onChange={(v) => { setRate(v); setError(""); }} error={error || undefined} /></div>
          <Btn type="submit">Renew</Btn>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Btn onClick={over ? () => setRate(String(now)) : act(() => setFdEnding(h.id, "renew"))}>Renew it</Btn>
          <Btn onClick={act(() => (over ? archiveHolding(h.id) : setFdEnding(h.id, "use")))}>{over ? "The money has moved" : "Use the money"}</Btn>
          {open && <Btn href={`/money/savings/holding/${h.id}`}>Open it</Btn>}
        </div>
      )}
    </div>
  );
}

// One big expense: how much is kept, when it's needed, and what to keep each month.
// `onEdit`: the name opens it, and so does an Edit button, beside the amount or, with an `action`, under the bar next to it.
export function BigRow({ e, today, action, onEdit }: { e: KeptRow; today: string; action?: ReactNode; onEdit: () => void }) {
  const late = e.due < today.slice(0, 7);
  const edit = <Btn label={`Edit ${e.name}`} onClick={onEdit}>Edit</Btn>;
  return (
    <li className="space-y-2">
      <div className="flex items-center gap-3 text-[15px]">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onEdit} className="-my-2 min-h-[44px] max-w-full break-words text-left font-bold hover:text-gold">{e.name}</button>
          <div className={`text-[13px] ${late ? "text-bf-late" : "text-bf-muted"}`}>{late ? `Was due in ${dueName(e.due, today)}` : dueName(e.due, today)}{e.yearly && ", every year"}.{e.keptNow < e.amount ? ` ${rs(e.each)} a month` : " Ready"}</div>
          {e.note && <div className="break-words text-[13px] text-bf-muted">{e.note}</div>}
        </div>
        <div className="shrink-0 text-right tabular-nums"><b>{rs(e.keptNow)}</b><div className="text-[13px] text-bf-muted">of {rs(e.amount)}</div></div>
        {!action && edit}
      </div>
      <Bar value={e.keptNow} max={e.amount} color={COLORS.kept} label={`${e.name}: ${rs(e.keptNow)} of ${rs(e.amount)} kept`} />
      {action && <div className="flex justify-end gap-2">{edit}{action}</div>}
    </li>
  );
}
