"use client";

// Pieces of the Spending pages: what isn't complete, the days, the months, and how a finished month ended.

import { useState, type ReactNode } from "react";
import { ME, monthOf, peopleOf } from "@/lib/money/money";
import { monthGaps, type MoneyData } from "@/lib/money/moneyNow";
import { ALL, averageMonth, dayBars, monthBars, type Base, type MonthEnd, type Watch as WatchFor } from "@/lib/money/moneySpend";
import { shiftMonth } from "@/lib/money/savingsMath";
import { PAINT } from "../colors";
import { MoneyIcon, type MoneyIconName } from "../MoneyIcon";
import { Big, Btn, COLORS, Card, Kicker, Muted, Row, Rows } from "../ui";
import { day, listed, longDay, monthName, monthShort, monthYear, rs, tiny } from "../format";
import { APP, categoryName, nameOf } from "../words";

export const nameIn = (month: string, now: string) => (month.slice(0, 4) === now.slice(0, 4) ? monthName(month) : monthYear(month));

// What a month is held against, in two words.
export const baseShort = ({ kind, months }: Base) => (kind === "usual" ? "usual" : monthName(months[0]));

export function Incomplete({ data, month }: { data: MoneyData; month: string }) {
  const gaps = monthGaps(data, month);
  if (!gaps.length) return null;
  const people = peopleOf(data.settings);
  const each = gaps.map((s) => `${s.person === ME ? "" : `${nameOf(people, s.person)}’s `}${APP[s.app]} was imported only up to ${s.months.has(month) ? day(`${month}-${String(s.months.get(month)!.day).padStart(2, "0")}`) : day(s.upTo)}`);
  return (
    <Card label={`${monthName(month)} isn’t complete`} tone="gold">
      <p className="flex gap-3 text-sm">
        <span className="text-gold"><MoneyIcon name="alert" /></span>
        <span><b>{monthName(month)} isn’t complete.</b> {listed(each)}, so it’s left out of your “usual”.</span>
      </p>
      <Btn look="main" wide href="/money/import">Import the rest</Btn>
    </Card>
  );
}

// Everyday spending on each day; the picked one (the dearest at first) says what it went on.
export function DayChart({ data, month, title, who = ALL }: { data: MoneyData; month: string; title: string; who?: string }) {
  const [picked, setPicked] = useState<{ month: string; n: number } | null>(null);
  const days = dayBars(data, month, who);
  const top = Math.max(...days.map((d) => d.amount), 1);
  const upTo = month < monthOf(data.today) ? days.length : Number(data.today.slice(8));
  const n = picked?.month === month ? picked.n : Math.max(0, days.findIndex((d) => d.amount === top));
  const go = (to: number) => setPicked({ month, n: to });
  const on = days[n];
  if (days.reduce((t, d) => t + d.amount, 0) <= 0) return null;
  const arrow = (to: number, icon: MoneyIconName, label: string) => <button type="button" aria-label={label} disabled={to < 0 || to >= upTo} onClick={() => go(to)} className="flex h-11 w-9 shrink-0 items-center justify-center text-bf-muted hover:text-gold disabled:opacity-30"><MoneyIcon name={icon} size={18} /></button>;
  const names = on.categories.map(categoryName);
  return (
    <Card title={title} right={<span className="text-[13px] text-bf-muted">Without bills</span>}>
      <div>
        <div role="group" aria-label="Days" className="flex h-[100px] items-stretch lg:h-[160px]">
          {days.map((d, i) => (
            <button key={d.date} type="button" tabIndex={i === n ? 0 : -1} disabled={i >= upTo} aria-pressed={i === n} aria-label={`${day(d.date)}, ${rs(d.amount)}`} onClick={() => go(i)} className="group flex min-w-0 flex-1 items-end px-[1.5px] lg:px-[3px]">
              <span className={`w-full rounded-sm ${i === n ? "bg-gold" : i >= upTo ? "bg-bf-s2" : "bg-mn-dim group-hover:bg-gold/60"}`} style={{ height: i >= upTo ? 3 : `max(3px, ${(Math.max(0, d.amount) / top) * 100}%)` }} />
            </button>
          ))}
        </div>
        <div aria-hidden className="relative mt-1.5 h-4 text-xs text-bf-muted">
          {[1, 8, 15, 22, days.length].map((d) => <span key={d} className="absolute -translate-x-1/2" style={{ left: `${((d - 0.5) / days.length) * 100}%` }}>{d}</span>)}
        </div>
      </div>
      <div className="flex items-center rounded-2xl bg-bf-s2 py-1.5">
        {arrow(n - 1, "back", "Day before")}
        <div role="status" className="min-w-0 flex-1 text-[15px]">
          <div className="flex justify-between gap-3"><b>{longDay(on.date)}</b><b className="tabular-nums text-gold">{rs(on.amount)}</b></div>
          <div className="text-[13px] text-bf-muted">{names.length ? listed(names) : "Nothing spent"}</div>
        </div>
        {arrow(n + 1, "next", "Day after")}
      </div>
    </Card>
  );
}

const IN = COLORS.kept, REGULAR = COLORS.spend, ONE_OFF = PAINT.violet.bg;

// Money in beside money spent for each month, one-offs on top of the regular part; the picked month (the page's at first)
// says its amounts. The average is of the last six finished months, whichever are shown. `open`: how a month is opened.
// `none`: what stands there when there is one month only.
export function MonthChart({ data, month, most, open, none = null }: { data: MoneyData; month: string; most: number; open: (m: string) => { href: string } | { onClick: () => void }; none?: ReactNode }) {
  const [picked, setPicked] = useState(month);
  const bars = monthBars(data, month, most);
  const on = bars.find((b) => b.month === picked) ?? bars.at(-1);
  if (!on || bars.length < 2) return none;
  const now = monthOf(data.today);
  const top = Math.max(...bars.flatMap((b) => [b.income, b.spent]), 1);
  const step = stepFor(top);
  const lines = Array.from({ length: Math.ceil(top / step) }, (_, i) => (i + 1) * step);
  const high = lines.at(-1)!;
  const at = (n: number) => `${(Math.max(0, n) / high) * 100}%`;
  const parts = bars.filter((b) => b.part);
  const average = averageMonth(monthBars(data, now, 7), now);
  const line = (label: string, value: number, color?: string, bold = false) => (
    <li className={`flex items-center gap-2.5 ${bold ? "font-bold" : color ? "" : "pl-5 text-[13px] text-bf-muted"}`}>
      {color && <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${color}`} />}
      <span className="min-w-0 flex-1">{label}</span>
      <span className="tabular-nums">{rs(value)}</span>
    </li>
  );
  return (
    <>
    <Card label="Month by month">
      <ul aria-hidden className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-bf-muted">
        {([["In", IN], ["Spent", REGULAR], ["One-off", ONE_OFF]] as const).map(([name, color]) => <li key={name} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${color}`} />{name}</li>)}
      </ul>
      <div className="relative h-[180px] pr-10 pt-2 lg:h-[240px]">
        <div aria-hidden className="absolute inset-x-0 bottom-6 top-2">
          {[0, ...lines].map((n) => (
            <div key={n} className="absolute inset-x-0 border-t border-bf-line/60" style={{ bottom: at(n) }}>
              {n > 0 && <span className="absolute right-0 top-0.5 text-xs tabular-nums text-bf-muted">{tiny(n)}</span>}
            </div>
          ))}
        </div>
        <div role="group" aria-label="Months" className="relative flex h-full">
          {bars.map((b) => {
            const is = b === on;
            return (
              <button key={b.month} type="button" aria-pressed={is} aria-label={`${monthYear(b.month)}: ${rs(b.income)} in, ${rs(b.spent)} spent`} onClick={() => setPicked(b.month)} className={`flex min-w-0 flex-1 flex-col rounded-2xl ${is ? "bg-bf-ink/10" : "hover:bg-bf-ink/5"}`}>
                <span className="flex w-full flex-1 items-end justify-center gap-[3px] px-1">
                  <span className={`max-w-[22px] flex-1 rounded-t-md ${IN}`} style={{ height: at(b.income) }} />
                  <span className="flex h-full max-w-[22px] flex-1 flex-col justify-end gap-[2px]">
                    {b.oneOff > 0 && <span className={`rounded-t-md ${ONE_OFF}`} style={{ height: at(b.oneOff) }} />}
                    <span className={`${b.oneOff > 0 ? "" : "rounded-t-md"} ${REGULAR}`} style={{ height: at(b.regular) }} />
                  </span>
                </span>
                <span className={`flex h-6 w-full items-center justify-center text-xs ${is ? "font-extrabold text-gold" : "text-bf-muted"}`}>{monthShort(b.month)}</span>
              </button>
            );
          })}
        </div>
      </div>
      {parts.length > 0 && <Muted>{listed(parts.map((b) => monthName(b.month)))} {parts.length === 1 ? "isn’t" : "aren’t"} complete, so the average skips {parts.length === 1 ? "it" : "them"}.</Muted>}
    </Card>
    <Card label="The month you picked">
      <div role="status" className="space-y-3 text-[15px]">
        <h2 className="text-lg font-bold">{nameIn(on.month, now)}{on.month === now && " so far"}</h2>
        <ul className="space-y-2">
          {line("Money in", on.income, IN, true)}
          {on.salary > 0 && line(on.guessed ? "Your usual salary" : "Salary", on.salary)}
          {on.other >= 1 && line("Interest and other", on.other)}
          {line("Spent", on.spent, undefined, true)}
          {line("Regular", on.regular, REGULAR)}
          {line("One-off", on.oneOff, ONE_OFF)}
        </ul>
        {!on.part && <p className={`flex justify-between gap-3 border-t border-bf-line/60 pt-2 font-bold ${on.left < 0 ? "text-bf-late" : "text-emerald-300"}`}><span>{on.left < 0 ? "Spent more than came in" : "Saved"}</span><span className="tabular-nums">{rs(Math.abs(on.left))}</span></p>}
        {on.guessed && <Muted>No salary is recorded for this month, so your usual one is used.</Muted>}
      </div>
      {on.month !== month && <Btn wide {...open(on.month)}>Open {monthName(on.month)}</Btn>}
    </Card>
    {average && (
      <Card title="An average month">
        <dl className="grid grid-cols-3 gap-2">
          {([["In", average.income, ""], ["Spent", average.spent, ""], [average.left < 0 ? "Overspent" : "Saved", Math.abs(average.left), average.left < 0 ? "text-bf-late" : "text-emerald-300"]] as const).map(([name, n, tone]) => (
            <div key={name} className="min-w-0"><dt className="text-[13px] text-bf-muted">{name}</dt><dd className={`text-[17px] font-bold tabular-nums ${tone}`}>{rs(n)}</dd></div>
          ))}
        </dl>
        <Muted>{monthName(average.months[0])} to {monthName(average.months.at(-1)!)}, one-offs included.{average.guessed.length > 0 && ` ${listed(average.guessed.map(monthName))} ${average.guessed.length === 1 ? "uses" : "use"} your usual salary.`}</Muted>
      </Card>
    )}
    </>
  );
}
// Round steps for the lines behind the bars: two to four of them.
const stepFor = (top: number) => {
  const ten = 10 ** Math.floor(Math.log10(top));
  return [0.5, 1, 2, 2.5, 5].map((n) => n * ten).find((s) => top / s <= 4)!;
};

// What a finished month saved, against the goal.
export function Saved({ end }: { end: MonthEnd }) {
  const { goal, spent } = end;
  const saved = end.saved!;
  const more = goal && saved >= 0 ? saved - goal : null;
  return (
    <Card label={saved >= 0 ? "You saved" : "You overspent"}>
      <div>
        <Kicker>{saved >= 0 ? "You saved" : "You spent more than came in"}</Kicker>
        <Big tone={saved >= 0 ? "good" : "late"}>{rs(Math.abs(saved))}</Big>
      </div>
      <p className="text-[15px] text-bf-muted">{more !== null && (more >= 0 ? <><b className="text-bf-ink">{rs(more)} more</b> than your goal. </> : <><b className="text-bf-late">{rs(-more)} short</b> of your goal. </>)}You spent {rs(spent)}.</p>
    </Card>
  );
}

// What the month after it should look out for.
export function Watch({ end }: { end: MonthEnd }) {
  const row = (w: WatchFor) => {
    if (w.kind === "price") return <Row key={w.id} icon="bills" title={`${w.change.item.name} costs more`} sub={`Up from ${rs(w.change.was)} to ${rs(w.change.now)}`} href="/money/bills" />;
    if (w.kind === "expense") return <Row key={w.id} icon="calendar" title={`${w.name} is due in ${monthName(w.due)}`} sub={`${rs(w.needs)} still to keep for it`} href="/money/savings/expenses" />;
    if (w.kind === "fd") return <Row key={w.id} icon="bank" title={`${w.name} ends on ${day(w.date)}`} sub="Renew it, or use the money" href="/money/savings" />;
    return <Row key={w.id} icon={w.category} title={`${categoryName(w.category)} went up ${rs(w.diff)}`} sub="See where it went" href={`/money/month/${w.category}?month=${end.month}`} />;
  };
  if (!end.watch.length) return null;
  return <Card title={`Watch in ${monthName(shiftMonth(end.month, 1))}`}><Rows>{end.watch.slice(0, 4).map(row)}</Rows></Card>;
}
