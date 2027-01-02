"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ME, monthOf, peopleOf, type CategoryId } from "@/lib/money/money";
import { monthGaps, usualBy, type MoneyData, type MonthFlow, type Usual } from "@/lib/money/moneyNow";
import { ALL, averageMonth, compared, dayBars, differs, monthBars, monthEnd, type Watch } from "@/lib/money/moneySpend";
import { MoneyIcon, type MoneyIconName } from "../MoneyIcon";
import { Btn, COLORS, Card, Muted, Row, Rows, TextLink } from "../ui";
import { day, listed, longDay, monthName, monthShort, monthYear, ordinal, rs, tiny } from "../format";
import { APP, categoryName, nameOf } from "../words";

// The month in the address (?month=YYYY-MM), or "" for this one. Read in an effect: the first render has no address.
export function useMonthInAddress(): [string, (m: string) => void] {
  const [picked, setPicked] = useState("");
  useEffect(() => {
    const read = () => {
      const m = new URLSearchParams(window.location.search).get("month");
      setPicked(m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : "");
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  return [picked, setPicked];
}
export const nameIn = (month: string, now: string) => (month.slice(0, 4) === now.slice(0, 4) ? monthName(month) : monthYear(month));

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
      <Btn wide href="/money/import">Import the rest</Btn>
    </Card>
  );
}

export const monthsIn = (u: Usual) => listed([...u.months].reverse().map(monthName));
export const leftOut = (u: Usual) => (u.left.length ? ` ${listed(u.left.map(monthName))} ${u.left.length === 1 ? "is" : "are"} left out: ${u.left.length === 1 ? "it isn’t" : "they aren’t"} complete.` : "");
export const usualIn = (data: MoneyData, month: string) => usualBy(data, month, month < monthOf(data.today) ? 31 : Number(data.today.slice(8)));

// Each category of everyday spending as a bar against a white line at its usual; red when well over.
export function CategoryBars({ data, flow }: { data: MoneyData; flow: MonthFlow }) {
  const { month } = flow;
  const past = month < monthOf(data.today);
  const usual = usualIn(data, month);
  const of = (id: CategoryId) => [flow.byCategory[id] ?? 0, usual?.byCategory[id] ?? 0] as const;
  const cats = (Object.keys({ ...flow.byCategory, ...usual?.byCategory }) as CategoryId[]).filter((id) => of(id).some((n) => n >= 1)).sort((a, b) => of(b)[0] - of(a)[0]);
  if (!cats.length) return <Muted>No everyday spending yet.</Muted>;
  const top = Math.max(...cats.flatMap(of), 1);
  const at = (n: number) => `${Math.max(0, (n / top) * 100)}%`;
  return (
    <>
      <ul className="-my-1">
        {cats.map((id) => {
          const [v, u] = of(id);
          const over = !!usual && v > u && differs(v - u, u);
          return (
            <li key={id} className="relative flex min-h-[38px] items-center gap-3 text-sm">
              <span className={over ? "text-bf-late" : "text-bf-muted"}><MoneyIcon name={id} size={18} /></span>
              <Link href={`/money/month/${id}?month=${month}`} className="w-[78px] shrink-0 truncate font-bold after:absolute after:inset-0 hover:text-gold lg:w-[90px]">{categoryName(id)}</Link>
              <span role="img" aria-label={`${rs(v)}${usual ? `, usually ${rs(u)}` : ""}`} className="relative h-2.5 min-w-0 flex-1 rounded-full bg-bf-s2">
                <span className={`absolute inset-y-0 left-0 rounded-full ${over ? COLORS.late : usual ? "bg-gold/50" : COLORS.free}`} style={{ width: at(v) }} />
                {u > 0 && <span className="absolute -top-1 h-[18px] w-[3px] -translate-x-1/2 rounded bg-bf-ink" style={{ left: at(u) }} />}
              </span>
              <b className="w-[62px] shrink-0 text-right tabular-nums">{rs(v)}</b>
            </li>
          );
        })}
      </ul>
      <Muted>{usual ? `The white line is your usual${past ? "" : ` by the ${ordinal(Number(data.today.slice(8)))}`}, from ${monthsIn(usual)}.${leftOut(usual)}` : "After one complete month, this shows what is usual for you."}</Muted>
    </>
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
  const flow = days.reduce((t, d) => t + d.amount, 0);
  const usual = who === ALL ? usualIn(data, month) : null;
  const diff = usual ? Math.round(flow - usual.total) : 0;
  if (flow <= 0) return null;
  const arrow = (to: number, icon: MoneyIconName, label: string) => <button type="button" aria-label={label} disabled={to < 0 || to >= upTo} onClick={() => go(to)} className="flex h-11 w-9 shrink-0 items-center justify-center text-bf-muted hover:text-gold disabled:opacity-30"><MoneyIcon name={icon} size={18} /></button>;
  const names = on.categories.map(categoryName);
  return (
    <Card title={title} right={usual && Math.abs(diff) >= 1 && <span className={`shrink-0 text-[13px] font-bold ${diff <= 0 ? "text-emerald-300" : differs(diff, usual.total) ? "text-bf-late" : "text-bf-muted"}`}>{rs(Math.abs(diff))} {diff > 0 ? "over" : "under"} usual</span>}>
      <div>
        <div role="group" aria-label="Days" className="flex h-[100px] items-stretch lg:h-[300px]">
          {days.map((d, i) => (
            <button key={d.date} type="button" tabIndex={i === n ? 0 : -1} disabled={i >= upTo} aria-pressed={i === n} aria-label={`${day(d.date)}, ${rs(d.amount)}`} onClick={() => go(i)} className="group flex min-w-0 flex-1 items-end px-[1.5px] lg:px-[3px]">
              <span className={`w-full rounded-sm ${i === n ? "bg-gold" : i >= upTo ? "bg-bf-s2" : "bg-gold/50 group-hover:bg-gold/75"}`} style={{ height: i >= upTo ? 3 : `max(3px, ${(Math.max(0, d.amount) / top) * 100}%)` }} />
            </button>
          ))}
        </div>
        <div aria-hidden className="relative mt-1.5 h-4 text-xs text-bf-muted">
          {[1, 8, 15, 22, days.length].map((d) => <span key={d} className="absolute -translate-x-1/2" style={{ left: `${((d - 0.5) / days.length) * 100}%` }}>{d}</span>)}
        </div>
      </div>
      <div className="flex items-center rounded-xl bg-bf-s2 py-1.5">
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

const IN = COLORS.kept, REGULAR = COLORS.free, ONE_OFF = COLORS.have;

// Money in beside money spent for each month, one-offs on top of the regular part; the picked month (the page's at first)
// says its amounts. The average is of the last six finished months, whichever are shown. `onOpen` shows that month on the page.
export function MonthChart({ data, month, most, onOpen }: { data: MoneyData; month: string; most: number; onOpen: (m: string) => void }) {
  const [picked, setPicked] = useState(month);
  const bars = monthBars(data, month, most);
  const on = bars.find((b) => b.month === picked) ?? bars.at(-1);
  if (!on || bars.length < 2) return null;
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
      {color && <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-sm ${color}`} />}
      <span className="min-w-0 flex-1">{label}</span>
      <span className="tabular-nums">{rs(value)}</span>
    </li>
  );
  return (
    <Card title="Month by month">
      <ul aria-hidden className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-bf-muted">
        {([["Money in", IN], ["Regular spending", REGULAR], ["One-off", ONE_OFF]] as const).map(([name, color]) => <li key={name} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-sm ${color}`} />{name}</li>)}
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
              <button key={b.month} type="button" aria-pressed={is} aria-label={`${monthYear(b.month)}: ${rs(b.income)} in, ${rs(b.spent)} spent`} onClick={() => setPicked(b.month)} className={`flex min-w-0 flex-1 flex-col rounded-lg ${is ? "bg-bf-ink/10" : "hover:bg-bf-ink/5"}`}>
                <span className="flex w-full flex-1 items-end justify-center gap-[3px] px-1">
                  <span className={`max-w-[22px] flex-1 rounded-t-sm ${IN}`} style={{ height: at(b.income) }} />
                  <span className="flex h-full max-w-[22px] flex-1 flex-col justify-end gap-[2px]">
                    {b.oneOff > 0 && <span className={`rounded-t-sm ${ONE_OFF}`} style={{ height: at(b.oneOff) }} />}
                    <span className={`${b.oneOff > 0 ? "" : "rounded-t-sm"} ${REGULAR}`} style={{ height: at(b.regular) }} />
                  </span>
                </span>
                <span className={`flex h-6 w-full items-center justify-center text-xs ${is ? "font-extrabold text-gold" : "text-bf-muted"}`}>{monthShort(b.month)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div role="status" className="space-y-2 rounded-xl bg-bf-s2 p-3 text-[15px]">
        <div className="flex items-center justify-between gap-3">
          <b>{nameIn(on.month, now)}{on.month === now && " so far"}</b>
          {on.month !== month && <TextLink onClick={() => onOpen(on.month)}>Open {monthName(on.month)}</TextLink>}
        </div>
        <ul className="space-y-1">
          {line("Money in", on.income, IN, true)}
          {on.salary > 0 && line(on.guessed ? "Your usual salary" : "Salary", on.salary)}
          {on.other >= 1 && line("Interest and other", on.other)}
          {line("Spent", on.spent, undefined, true)}
          {line("Regular", on.regular, REGULAR)}
          {line("One-off", on.oneOff, ONE_OFF)}
        </ul>
        {!on.part && <p className={`flex justify-between gap-3 border-t border-bf-line/60 pt-2 font-bold ${on.left < 0 ? "text-bf-late" : "text-emerald-300"}`}><span>{on.left < 0 ? "Spent more than came in" : "Left"}</span><span className="tabular-nums">{rs(Math.abs(on.left))}</span></p>}
        {on.guessed && <Muted>No salary is recorded for this month, so your usual one is used.</Muted>}
      </div>
      {average && (
        <div>
          <h3 className="text-[15px] font-extrabold">Average month</h3>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {([["Money in", average.income, ""], ["Spent", average.spent, ""], [average.left < 0 ? "Overspent" : "Left", Math.abs(average.left), average.left < 0 ? "text-bf-late" : "text-emerald-300"]] as const).map(([name, n, tone]) => (
              <div key={name} className="min-w-0"><dt className="text-[13px] text-bf-muted">{name}</dt><dd className={`text-[17px] font-extrabold tabular-nums ${tone}`}>{rs(n)}</dd></div>
            ))}
          </dl>
          <Muted>{monthName(average.months[0])} to {monthName(average.months.at(-1)!)}, one-offs included.{average.guessed.length > 0 && ` ${listed(average.guessed.map(monthName))} ${average.guessed.length === 1 ? "uses" : "use"} your usual salary.`}</Muted>
        </div>
      )}
      {parts.length > 0 && <Muted>{listed(parts.map((b) => monthName(b.month)))} {parts.length === 1 ? "isn’t" : "aren’t"} complete, so the average skips {parts.length === 1 ? "it" : "them"}.</Muted>}
    </Card>
  );
}
// Round steps for the lines behind the bars: two to four of them.
const stepFor = (top: number) => {
  const ten = 10 ** Math.floor(Math.log10(top));
  return [0.5, 1, 2, 2.5, 5].map((n) => n * ten).find((s) => top / s <= 4)!;
};

// A finished month in a few lines, and what the next one should look out for.
export function Summary({ data, month }: { data: MoneyData; month: string }) {
  const s = monthEnd(data, month);
  const { saved, goal } = s;
  const watch = (w: Watch) => {
    if (w.kind === "price") return <Row key={w.id} icon="bills" title={`${w.change.item.name} costs more`} sub={`Up from ${rs(w.change.was)} to ${rs(w.change.now)}`} href="/money/bills" />;
    if (w.kind === "expense") return <Row key={w.id} icon="target" title={`${w.name} is due in ${monthName(w.due)}`} sub={`${rs(w.needs)} still to keep for it`} href="/money/savings/expenses" />;
    if (w.kind === "fd") return <Row key={w.id} icon="bank" title={`${w.name} ends on ${day(w.date)}`} sub="Renew it, or use the money" href="/money/savings" />;
    return <Row key={w.id} icon={w.category} title={`${categoryName(w.category)} went up ${rs(w.diff)}`} sub="See where it went" href={`/money/month/${w.category}?month=${month}`} />;
  };
  return (
    <Card title={`${monthName(month)} in short`}>
      {saved !== null && (
        <p className="text-lg">
          {saved >= 0 ? <>You kept <b className="text-emerald-300">{rs(saved)}</b> of your salary</> : <>You spent <b className="text-bf-late">{rs(-saved)}</b> more than came in</>}
          {goal && saved >= 0 ? saved >= goal ? <>, <b>{rs(saved - goal)} more</b> than your goal.</> : <>, <b className="text-bf-late">{rs(goal - saved)} short</b> of your goal.</> : "."}
        </p>
      )}
      <p className="text-[15px] text-bf-muted">
        {s.changed.length ? <>{listed(s.changed.map((c) => `${categoryName(c.id)} was ${c.diff > 0 ? "up" : "down"} ${rs(Math.abs(c.diff))}`))}.</> : compared(data, month) ? "Every category was about the same as before." : "Your first month. From the next one, this says what changed."}
      </p>
      {s.watch.length > 0 && (
        <div>
          <h3 className="text-[15px] font-extrabold">Watch in {monthName(nextOf(month))}</h3>
          <Rows>{s.watch.slice(0, 4).map(watch)}</Rows>
        </div>
      )}
    </Card>
  );
}
const nextOf = (month: string) => `${month.endsWith("-12") ? Number(month.slice(0, 4)) + 1 : month.slice(0, 4)}-${String((Number(month.slice(5)) % 12) + 1).padStart(2, "0")}`;
