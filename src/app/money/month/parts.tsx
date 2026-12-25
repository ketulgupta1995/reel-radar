"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ME, monthOf, peopleOf, type CategoryId } from "@/lib/money";
import { monthGaps, usualBy, type MoneyData, type MonthFlow, type Usual } from "@/lib/moneyNow";
import { dayBars, differs, monthEnd, type Watch } from "@/lib/moneySpend";
import { MoneyIcon, type MoneyIconName } from "../MoneyIcon";
import { SUMMARY_SEEN } from "../NowParts";
import { Btn, COLORS, Card, Muted, Row, Rows } from "../ui";
import { day, listed, longDay, monthName, monthYear, ordinal, rs } from "../format";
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

// Everyday spending on each day; the picked one (the dearest at first) says who got it.
export function DayChart({ data, month, title }: { data: MoneyData; month: string; title: string }) {
  const [picked, setPicked] = useState<{ month: string; n: number } | null>(null);
  const days = dayBars(data, month);
  const top = Math.max(...days.map((d) => d.amount), 1);
  const upTo = month < monthOf(data.today) ? days.length : Number(data.today.slice(8));
  const n = picked?.month === month ? picked.n : Math.max(0, days.findIndex((d) => d.amount === top));
  const go = (to: number) => setPicked({ month, n: to });
  const on = days[n];
  const flow = days.reduce((t, d) => t + d.amount, 0);
  const usual = usualIn(data, month);
  const diff = usual ? Math.round(flow - usual.total) : 0;
  if (flow <= 0) return null;
  const arrow = (to: number, icon: MoneyIconName, label: string) => <button type="button" aria-label={label} disabled={to < 0 || to >= upTo} onClick={() => go(to)} className="flex h-11 w-9 shrink-0 items-center justify-center text-bf-muted hover:text-gold disabled:opacity-30"><MoneyIcon name={icon} size={18} /></button>;
  const names = on.payees.length > 4 ? [...on.payees.slice(0, 3), `${on.payees.length - 3} more`] : on.payees;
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

// A finished month in a few lines, and what the next one should look out for. Opening it takes its line off Now.
export function Summary({ data, month }: { data: MoneyData; month: string }) {
  useEffect(() => {
    if ((localStorage.getItem(SUMMARY_SEEN) ?? "") < month) localStorage.setItem(SUMMARY_SEEN, month);
  }, [month]);
  const s = monthEnd(data, month);
  const { saved, goal } = s;
  const watch = (w: Watch) => {
    if (w.kind === "price") return <Row key={w.id} icon="bills" title={`${w.change.item.name} costs more`} sub={`Up from ${rs(w.change.was)} to ${rs(w.change.now)}`} href="/money/bills" />;
    if (w.kind === "expense") return <Row key={w.id} icon="target" title={`${w.name} is due in ${monthName(w.due)}`} sub={`${rs(w.needs)} still to keep for it`} href="/money/savings/expenses" />;
    if (w.kind === "fd") return <Row key={w.id} icon="bank" title={`${w.name} ends on ${day(w.date)}`} sub="Renew it, or use the money" href="/money/savings" />;
    return <Row key={w.id} icon={w.category} title={`${categoryName(w.category)} was ${rs(w.diff)} over usual`} sub="See who got it" href={`/money/month/${w.category}?month=${month}`} />;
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
        {s.changed.length ? <>{listed(s.changed.map((c) => `${categoryName(c.id)} was ${c.diff > 0 ? "up" : "down"} ${rs(Math.abs(c.diff))}`))}.</> : usualIn(data, month) ? "Everyday spending was about the same as usual." : "Your first month. From the next one, this says what changed."}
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
