"use client";

import { useState, type ReactNode } from "react";
import { setValue, valueOf } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import { assumed, lasts, monthsTo, saveFor, yourPlan, type Try } from "@/lib/money/moneyWealth";
import { saveExpense, setInflation } from "@/lib/money/savings";
import { MAX_NAME } from "@/lib/money/savingsLimits";
import { monthOf, monthsBetween, shiftMonth } from "@/lib/money/savingsMath";
import { MoneyShell } from "../shared";
import { Bar, Big, Btn, COLORS, Card, Chips, Field, INPUT, Kicker, Muted } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { formatAmount, parseAmount } from "../savings/amount";
import { listed, monthYear, rs, worded } from "../format";

const BACK = { href: "/money/savings", label: "Money" };
const FAR = 720; // how far the sums look, in months
const months = (n: number) => `${n} month${n === 1 ? "" : "s"}`;
const span = (n: number) => [n >= 12 && `${Math.floor(n / 12)} year${n < 24 ? "" : "s"}`, n % 12 > 0 && months(n % 12)].filter(Boolean).join(" ");

// Try saving more, a raise, a big purchase or months without pay against the target. Nothing is saved until "Make this my plan".
export default function WhatIfPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="future" />;
  const target = valueOf(data.settings, "target");
  return (
    <MoneyShell active="future" title="Your target" kicker="Nothing changes until you say so" back={BACK}>
      {target && valueOf(data.settings, "goal") ? <Trying data={data} target={target} reload={reload} /> : <Card label="No target yet"><Muted>Set a total to reach and an amount to save each month first. Then you can try changes to it here.</Muted><Btn look="main" wide href="/money/plan">Set a target</Btn></Card>}
    </MoneyShell>
  );
}

function Trying({ data, target, reload }: { data: MoneyData; target: number; reload: () => void }) {
  const laptop = useLaptop();
  const plan = yourPlan(data);
  const [tried, setTried] = useState<Partial<Try>>({});
  const [name, setName] = useState("");
  const [done, setDone] = useState("");
  const t: Try = { ...plan, ...tried };
  const put = (changes: Partial<Try>) => { setDone(""); setTried({ ...tried, ...changes }); };

  const last = lasts(data);
  const month = monthOf(data.today);
  const now = monthsTo(data, target, plan);
  const then = monthsTo(data, target, t);
  const flat = monthsTo(data, target, { ...t, raise: 0 });
  const when = (n: number | null) => (n === null ? "More than 60 years" : n === 0 ? "Already there" : monthYear(shiftMonth(month, n)));
  const most = Math.max(now ?? FAR, then ?? FAR, 1);
  const diff = now === null || then === null ? null : then - now;
  const salary = valueOf(data.settings, "income");

  const changes = [
    t.save !== plan.save && `saves ${rs(t.save)} a month`,
    t.raise !== plan.raise && (t.raise ? `counts on a ${t.raise}% raise each year` : "counts on no raise"),
    t.buy > 0 && `adds ${rs(t.buy)} to your big expenses`,
  ].filter((x): x is string => !!x);
  const make = () => {
    if (t.save !== plan.save) setValue("goal", t.save);
    if (t.raise !== plan.raise) setValue("raise", t.raise, true);
    if (t.buy > 0) saveExpense({ name: name.trim() || "Big purchase", amount: t.buy, due: shiftMonth(month, t.buyAt), yearly: false });
    setTried({});
    setName("");
    setDone("This is your plan now.");
    reload();
  };

  const result = (
    <Card label="The result">
      <Kicker>You’d reach {worded(target)} in</Kicker>
      <Big tone="gold">{when(then)}</Big>
      <p role="status" className={`text-[15px] font-bold ${diff !== null && diff <= 0 ? "text-emerald-300" : "text-bf-late"}`}>{then === null ? "This doesn’t reach your target within 60 years." : diff === null ? "Your plan today doesn’t get there within 60 years." : diff === 0 ? "The same month as your plan." : `${span(Math.abs(diff))} ${diff > 0 ? "later" : "sooner"} than your plan`}</p>
      <Line label="Your plan today" value={when(now)}><Bar value={now ?? FAR} max={most} color={COLORS.grey} label={`Your plan today: ${when(now)}`} /></Line>
      <Line label="With these changes" value={when(then)}><Bar value={then ?? FAR} max={most} label={`With these changes: ${when(then)}`} /></Line>
      <div className="rounded-2xl bg-bf-s2 p-3"><Line label="If your salary never rises" value={when(flat)} /></div>
      <Muted>{worded(target)} in today’s prices. Big expenses are already taken off.</Muted>
    </Card>
  );
  const controls = (
    <Card title="What if you…">
      <Step label="Save each month" note={`Your plan is ${rs(plan.save)}${salary && salary > t.save ? `. This leaves ${rs(salary - t.save)} of your salary to spend` : ""}`} value={t.save} by={5000} onChange={(save) => put({ save })} />
      <Hr />
      <Step label="Get a raise each year" note="A raise isn’t certain. Your saving goes up with it" unit="%" value={t.raise} by={1} max={30} onChange={(raise) => put({ raise })}>
        <Chips label="Raise each year" value={String(t.raise)} onChange={(v) => put({ raise: Number(v) })} options={[{ id: "0", label: "No raise" }, { id: "5", label: "5%" }, { id: "7", label: "7%" }]} />
      </Step>
      <Hr />
      <Step label="Buy something big" note="In today’s prices" value={t.buy} by={50000} onChange={(buy) => put({ buy })}>
        {t.buy > 0 && (
          <>
            <Chips label="When you’d buy it" value={String(t.buyAt)} onChange={(v) => put({ buyAt: Number(v) })} options={[{ id: "6", label: "In 6 months" }, { id: "12", label: "1 year" }, { id: "24", label: "2 years" }, { id: "36", label: "3 years" }]} />
            <Field label="What is it?" placeholder="Big purchase" maxLength={MAX_NAME} value={name} onChange={setName} />
          </>
        )}
      </Step>
      <Hr />
      <Step label="Stop earning" note={last ? `From next month, spending ${rs(last.usual)} a month` : "From next month"} unit=" months" value={t.off} by={1} max={120} onChange={(off) => put({ off })} />
    </Card>
  );
  const pay = (
    <Card title="If your pay stopped">
      {last ? (
        <>
          <Big>{last.months >= FAR ? "60 years or more" : months(last.months)}</Big>
          <Muted>is how long your bank and FD money, {rs(last.ready)}, would last at {rs(last.usual)} a month.</Muted>
          {last.market > 0 && <div className="border-t border-bf-line/60 pt-3"><Line label="Shares and funds, if you sold them" value={`${last.more} more month${last.more === 1 ? "" : "s"}`} /></div>}
          <Muted>PF and other locked money is left out.</Muted>
        </>
      ) : <Muted>Once a month of spending is recorded, this says how long your money would last.</Muted>}
    </Card>
  );
  const keep = (
    <section aria-label="Your plan" className="space-y-3">
      {done ? <p role="status" className="text-sm font-bold text-emerald-300">{done}</p> : <Muted>{changes.length ? `“Make this my plan” ${listed(changes)}.${t.off ? " Months without pay are only a test." : ""}` : t.off ? "Months without pay are only a test, so there is nothing to save." : "Nothing is changed yet. Try one of the above."}</Muted>}
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2.5 [&>button]:min-h-[52px]">
        <Btn disabled={!changes.length && !t.off} onClick={() => { setTried({}); setName(""); }}>Undo all</Btn>
        <Btn look="main" disabled={!changes.length || !t.save} onClick={make}>Make this my plan</Btn>
      </div>
    </section>
  );
  const byYear = now !== 0 && <ByYear data={data} target={target} t={t} plan={plan.save} salary={salary} onTry={(save) => put({ save })} />;
  const assumes = <Assumes data={data} reload={reload} />;
  if (laptop)
    return (
      <div className="grid grid-cols-2 items-start gap-5">
        <div className="space-y-5">{byYear}{controls}{keep}</div>
        <div className="space-y-5">{result}<div className="grid items-start gap-5 xl:grid-cols-2">{pay}{assumes}</div></div>
      </div>
    );
  return <>{result}{byYear}{controls}{keep}{pay}{assumes}</>;
}

// The other way round: pick a year, and see what each month would have to save to get there by its end.
function ByYear({ data, target, t, plan, salary, onTry }: { data: MoneyData; target: number; t: Try; plan: number; salary?: number; onTry: (save: number) => void }) {
  const month = monthOf(data.today);
  const first = Number(month.slice(0, 4)) + 1;
  const [year, setYear] = useState(first + 9);
  const far = monthsBetween(month, `${year}-12`);
  const fine = year >= first && far <= FAR;
  const need = fine ? saveFor(data, target, far, t) : null;
  const flat = fine && t.raise > 0 ? saveFor(data, target, far, { ...t, raise: 0 }) : null;
  const more = (need ?? 0) - plan;
  return (
    <Card title="Get there by a year">
      <Step label="Reach it by the end of" note="Pick a year" unit=" year" value={year} by={1} max={first + 58} onChange={setYear} />
      {!fine ? <Muted>Pick a year from {first} to {first + 58}.</Muted> : need === null ? <Muted>No amount gets there by then.</Muted> : (
        <>
          <div role="status" className="space-y-1">
            <Kicker>Save each month</Kicker>
            <Big>{rs(need)}</Big>
            <p className="text-[15px] text-bf-muted">
              {more === 0 ? "The same as your plan." : <><b className={more > 0 ? "text-bf-late" : "text-emerald-300"}>{rs(Math.abs(more))} {more > 0 ? "more" : "less"}</b> than your plan.</>}
              {salary && need > salary ? " That’s more than your salary." : ""}
            </p>
          </div>
          {flat !== null && <Muted>This goes up {t.raise}% a year with your salary. If it never rises, it’s {rs(flat)} a month.</Muted>}
          <Btn wide disabled={need === t.save || need === 0} onClick={() => onTry(need)}>{need === t.save ? "Shown in the result" : "Try this amount"}</Btn>
        </>
      )}
    </Card>
  );
}

const Hr = () => <div className="border-t border-bf-line/60" />;
const Line = ({ label, value, children }: { label: string; value: string; children?: ReactNode }) => (
  <div className="space-y-2">
    <div className="flex justify-between gap-3 text-sm"><span className="text-bf-muted">{label}</span><b className="text-right">{value}</b></div>
    {children}
  </div>
);

// An amount with a button either side; it can be typed too.
function Step({ label, note, value, by, max = 1e9, unit, onChange, children }: { label: string; note: string; value: number; by: number; max?: number; unit?: string; onChange: (n: number) => void; children?: ReactNode }) {
  const [draft, setDraft] = useState<string | null>(null);
  const to = (n: number) => { setDraft(null); onChange(Math.min(max, Math.max(0, n))); };
  const typed = (v: string) => {
    setDraft(v);
    const n = v.trim() ? parseAmount(v.replace("%", "")) : 0;
    if (n !== null && n <= max) onChange(unit === " months" ? Math.floor(n) : n);
  };
  const press = (n: number, sign: string, name: string) => <button type="button" aria-label={`${label}: ${name}`} disabled={n < 0 && value <= 0} onClick={() => to(value + n)} className="h-11 w-11 shrink-0 rounded-full bg-bf-s2 text-2xl font-bold hover:text-gold disabled:opacity-40">{sign}</button>;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div className="min-w-0 flex-[3_1_190px]"><b className="text-[15px]">{label}</b><p className="text-[13px] text-bf-muted">{note}</p></div>
        <div className="flex flex-[1_1_210px] items-center gap-2">
          {press(-by, "−", "less")}
          <input aria-label={label} inputMode="decimal" value={draft ?? (unit ? `${value}${unit === "%" ? "%" : ""}` : `₹${formatAmount(value)}`)} onFocus={(e) => e.target.select()} onChange={(e) => typed(e.target.value)} onBlur={() => setDraft(null)} className={`${INPUT} min-w-0 flex-1 !px-1 text-center tabular-nums`} />
          {press(by, "+", "more")}
        </div>
      </div>
      {children}
    </div>
  );
}

const share = (v: string, max: number) => { const n = Number(v.replace("%", "").trim()); return v.trim() && Number.isFinite(n) && n >= 0 && n <= max ? n : null; };

// What the dates lean on, and a way to change each one.
function Assumes({ data, reload }: { data: MoneyData; reload: () => void }) {
  const a = assumed(data);
  const [open, setOpen] = useState(false);
  const own = valueOf(data.settings, "grow") !== undefined;
  return (
    <Card title="What this assumes">
      {open ? (
        <>
          <Rate label="Your money grows, after tax (% a year)" value={a.grow} onSave={(n) => { setValue("grow", n, true); reload(); }} note={own ? undefined : "Worked out from your own accounts’ rates"} />
          {own && <Btn onClick={() => { setValue("grow", undefined); reload(); }}>Work it out from my accounts</Btn>}
          {!own && <Rate label="Shares and funds in it (% a year)" value={a.funds} onSave={(n) => { setValue("grow:funds", n, true); reload(); }} />}
          <Rate label="Prices rise (% a year)" value={a.prices} onSave={(n) => { setInflation(n); reload(); }} />
          <Btn wide onClick={() => setOpen(false)}>Done</Btn>
        </>
      ) : (
        <>
          <Line label="Your money grows, after tax" value={`${a.grow}% a year`} />
          {!own && <Line label="Shares and funds in it" value={`${a.funds}% a year`} />}
          <Line label="Prices rise" value={`${a.prices}% a year`} />
          <Btn wide onClick={() => setOpen(true)}>Change these</Btn>
        </>
      )}
    </Card>
  );
}

function Rate({ label, value, note, onSave }: { label: string; value: number; note?: string; onSave: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const save = () => {
    if (draft === null) return;
    const n = share(draft, 20);
    if (n === null) return setBad(true);
    setDraft(null);
    setBad(false);
    if (n !== value) onSave(n);
  };
  return <Field label={label} inputMode="decimal" value={draft ?? String(value)} note={note} error={bad ? "A number from 0 to 20." : undefined} onChange={setDraft} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} />;
}
