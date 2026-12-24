"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ME, monthOf, peopleOf, valueOf, type CategoryId } from "@/lib/money";
import { billsToCome, forecast, monthFlow, monthGaps, priceChanges, usualBy, whyChanged, type MoneyData, type MonthFlow, type Usual } from "@/lib/moneyNow";
import { daysInMonth, shiftMonth } from "@/lib/savingsMath";
import { useAdding } from "../AddPayment";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell } from "../shared";
import { Bar, Big, Btn, COLORS, Card, IconTile, Kicker, LOOK, Muted, Row, Rows, TONE, TextLink, Tile, type Tone } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { day, listed, monthName, monthYear, rs } from "../format";
import { APP, TxnRow, about, categoryName, nameOf } from "../words";

const GREY = "bg-bf-muted";
const signed = (n: number) => `${n > 0 ? "+" : "−"}${rs(Math.abs(n))}`;
// A change worth a colour: red for clearly more, green for less, grey for about the same.
const changeTone = (d: number, usual: number): Tone => (Math.abs(d) < Math.max(200, usual * 0.08) ? "muted" : d > 0 ? (d > Math.max(500, usual * 0.15) ? "late" : "muted") : "good");
const categoriesOf = (flow: MonthFlow, other?: Partial<Record<CategoryId, number>>) => (Object.keys({ ...flow.byCategory, ...other }) as CategoryId[]).filter((id) => (flow.byCategory[id] ?? 0) || (other?.[id] ?? 0) >= 1).sort((a, b) => (flow.byCategory[b] ?? 0) - (flow.byCategory[a] ?? 0));

export default function MonthPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [picked, setPicked] = useState("");
  const adding = useAdding(data, reload);
  useEffect(() => {
    const read = () => {
      const m = new URLSearchParams(window.location.search).get("month");
      setPicked(m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : "");
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  if (!data) return <MoneyShell active="month" />;

  const now = monthOf(data.today);
  const month = picked && picked <= now ? picked : now;
  const go = (m: string) => {
    setPicked(m === now ? "" : m);
    window.history.replaceState(null, "", m === now ? "/money/month" : `/money/month?month=${m}`);
  };
  const past = month < now;
  const flow = monthFlow(data, month);
  const name = month.slice(0, 4) === now.slice(0, 4) ? monthName(month) : monthYear(month);
  const count = data.txns.filter((t) => monthOf(t.date) === month).length;
  const arrow = (to: string, icon: "back" | "next", label: string) => (
    <button type="button" onClick={() => go(to)} disabled={to > now} aria-label={label} className={`${LOOK.plain} !px-3 disabled:opacity-30`}>
      <MoneyIcon name={icon} size={20} />
    </button>
  );
  const props = { data, flow, month };

  return (
    <MoneyShell active="month">
      <header className="flex items-center justify-between gap-3">
        <span className="lg:hidden">{arrow(shiftMonth(month, -1), "back", "Month before")}</span>
        <div className="text-center lg:text-left">
          <Kicker>{past ? "Finished" : `${Number(data.today.slice(8))} of ${daysInMonth(month)} days`}</Kicker>
          <h1 className="mt-1 text-[32px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">{name}</h1>
        </div>
        <span className="lg:hidden">{arrow(shiftMonth(month, 1), "next", "Month after")}</span>
        <div className="hidden gap-2 lg:flex">
          {arrow(shiftMonth(month, -1), "back", "Month before")}
          {arrow(shiftMonth(month, 1), "next", "Month after")}
          <Btn href="/money/payments">Search every month</Btn>
          {!past && adding.button}
        </div>
      </header>

      {past && <Incomplete data={data} month={month} />}
      {!count && !flow.spent ? (
        <Card label="Nothing recorded"><Muted>Nothing is recorded for {name}. Import that month’s Google Pay or Paytm statement to fill it in.</Muted><Btn href="/money/import">Import a statement</Btn></Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] lg:gap-5">
          <div className="space-y-4 lg:space-y-5">
            <Spent {...props} past={past} />
            {laptop ? <DailyTable {...props} past={past} /> : <Daily {...props} past={past} />}
            {flow.oneOffTxns.length > 0 && (
              <Card title="One-offs">
                <Rows>{flow.oneOffTxns.map((t) => <TxnRow key={t.id} t={t} sub={about(t, peopleOf(data.settings), day(t.date))} />)}</Rows>
                <Muted>Counted in {monthName(month)}, but {flow.oneOffTxns.length === 1 ? "it doesn’t" : "they don’t"} make a normal month look expensive.</Muted>
              </Card>
            )}
          </div>
          <div className="space-y-4 lg:space-y-5">
            <Limits {...props} past={past} />
            <Goal {...props} past={past} />
            {past ? <Compared {...props} /> : <Bills {...props} />}
            <Whose {...props} />
            <Btn wide href={`/money/payments?month=${month}`}>See {count === 1 ? "the 1 payment" : `all ${count} payments`}</Btn>
          </div>
        </div>
      )}
      {!past && adding.rest}
    </MoneyShell>
  );
}

type Part = { data: MoneyData; flow: MonthFlow; month: string; past?: boolean };

function Incomplete({ data, month }: { data: MoneyData; month: string }) {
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

function Spent({ data, flow, month, past }: Part) {
  const f = past ? null : forecast(data);
  const top = Math.max(flow.income, flow.bills, flow.daily, flow.saved, flow.oneOffs, 1);
  const lines: [string, number, string][] = [["Salary", flow.income, COLORS.kept], ["Bills", flow.bills, COLORS.bills], ["Daily spending", flow.daily, COLORS.free], ...(flow.oneOffs ? [["One-offs", flow.oneOffs, COLORS.family] as [string, number, string]] : []), ["Moved to savings", flow.saved, GREY]];
  return (
    <Card label="Spent">
      <div className="grid gap-5 lg:grid-cols-2 lg:items-center lg:gap-8 lg:p-1.5">
        <div className="space-y-3">
          <Kicker>{!past ? "Spent so far" : monthGaps(data, month).length ? "Spent, as far as recorded" : "Spent"}</Kicker>
          <Big>{rs(flow.spent)}</Big>
          {f && <p className="text-[15px]">Heading for <b>{rs(f.total)}</b> by {day(`${month}-${daysInMonth(month)}`)}: {rs(f.bills)} of bills and about {rs(f.daily)} of daily spending{flow.oneOffs ? `, plus ${rs(flow.oneOffs)} of one-offs` : ""}.</p>}
        </div>
        <dl className="space-y-2.5">
          {lines.filter(([label, v]) => v || label !== "Salary").map(([label, v, color]) => (
            <div key={label} className="space-y-1">
              <div className="flex justify-between gap-3 text-sm"><dt>{label === "Salary" && flow.income !== (valueOf(data.settings, "income") ?? 0) ? "Income" : label}</dt><dd className="font-extrabold tabular-nums">{rs(v)}</dd></div>
              <Bar value={v} max={top} color={color} label={`${label} ${rs(v)}`} />
            </div>
          ))}
        </dl>
      </div>
    </Card>
  );
}

const monthsIn = (u: Usual) => listed([...u.months].reverse().map(monthName));
const leftOut = (u: Usual) => (u.left.length ? ` ${listed(u.left.map(monthName))} ${u.left.length === 1 ? "is" : "are"} left out: ${u.left.length === 1 ? "it isn’t" : "they aren’t"} complete.` : "");
const usualOf = ({ data, month, past }: Part) => usualBy(data, month, past ? 31 : Number(data.today.slice(8)));

function Daily(p: Part) {
  const { flow, month } = p;
  const usual = usualOf(p);
  const cats = categoriesOf(flow, usual?.byCategory);
  if (!cats.length) return null;
  const top = Math.max(...cats.flatMap((id) => [flow.byCategory[id] ?? 0, usual?.byCategory[id] ?? 0]), 1);
  const diff = usual ? flow.daily - usual.total : 0;
  return (
    <Card title="Daily spending" right={usual && Math.abs(diff) >= 1 && <span className={`text-[13px] ${TONE[changeTone(diff, usual.total)]}`}>{rs(Math.abs(diff))} {diff > 0 ? "over" : "under"} usual</span>}>
      <Muted>{usual ? `The white line is your usual${p.past ? "" : " by this day"}, from ${monthsIn(usual)}.${leftOut(usual)}` : "After one complete month, this shows what is usual for you."}</Muted>
      <ul className="space-y-4">
        {cats.map((id) => {
          const v = flow.byCategory[id] ?? 0;
          const u = usual?.byCategory[id] ?? 0;
          const tone = changeTone(v - u, u);
          return (
            <li key={id} className="relative flex items-center gap-3">
              <IconTile name={id} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-baseline justify-between gap-3 text-[15px]">
                  <Link href={`/money/month/${id}?month=${month}`} className="font-bold after:absolute after:inset-0 hover:text-gold">{categoryName(id)}</Link>
                  <span className="tabular-nums">{usual && Math.abs(v - u) >= 1 && <span className={`mr-2 text-[13px] ${TONE[tone]}`}>{signed(v - u)}</span>}<b>{rs(v)}</b></span>
                </div>
                <Bar value={v} max={top} mark={usual ? u : undefined} color={tone === "late" || !usual ? COLORS.free : GREY} label={`${categoryName(id)} ${rs(v)}${usual ? `, usually ${rs(u)}` : ""}`} />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function DailyTable(p: Part) {
  const { flow, month } = p;
  const usual = usualOf(p);
  const cats = categoriesOf(flow, usual?.byCategory);
  if (!cats.length) return null;
  const cell = "border-b border-bf-line/60 px-3 py-3";
  return (
    <Card title="Daily spending">
      <table className="w-full text-[15px]">
        <thead className="text-[13px] text-bf-muted">
          <tr>{["Category", p.past ? "Spent" : "So far", ...(usual ? [p.past ? "Usual" : "Usual by now", "Change", "Why"] : [])].map((h, i) => <th key={h} scope="col" className={`border-b border-bf-line/60 px-3 pb-2 font-semibold ${i === 0 || h === "Why" ? "text-left" : "text-right"}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {cats.map((id) => {
            const v = flow.byCategory[id] ?? 0;
            const u = usual?.byCategory[id] ?? 0;
            return (
              <tr key={id}>
                <th scope="row" className={`${cell} text-left`}><Link href={`/money/month/${id}?month=${month}`} className="font-bold hover:text-gold">{categoryName(id)}</Link></th>
                <td className={`${cell} text-right font-extrabold tabular-nums`}>{rs(v)}</td>
                {usual && <><td className={`${cell} text-right tabular-nums text-bf-muted`}>{rs(u)}</td><td className={`${cell} text-right font-bold tabular-nums ${TONE[changeTone(v - u, u)]}`}>{Math.abs(v - u) >= 1 ? signed(v - u) : "–"}</td><td className={`${cell} text-bf-muted`}>{whyChanged(flow, id, usual)}</td></>}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-extrabold"><th scope="row" className="px-3 pt-3 text-left">Total</th><td className="px-3 pt-3 text-right tabular-nums">{rs(flow.daily)}</td>{usual && <><td className="px-3 pt-3 text-right tabular-nums">{rs(usual.total)}</td><td className="px-3 pt-3 text-right tabular-nums">{Math.abs(flow.daily - usual.total) >= 1 ? signed(flow.daily - usual.total) : "–"}</td><td /></>}</tr>
        </tfoot>
      </table>
      <Muted>{usual ? `“Usual” is ${monthsIn(usual)}.${leftOut(usual)}` : "After one complete month, this shows what is usual for you."}</Muted>
    </Card>
  );
}

function Limits({ data, flow, past }: Part) {
  const all = valueOf(data.settings, "limit:total");
  const limits = data.settings.values.filter((v) => v.key.startsWith("limit:") && v.key !== "limit:total" && v.value > 0).map((v) => ({ id: v.key.slice(6) as CategoryId, limit: v.value }));
  const heading = all && !past ? forecast(data).total - all : 0;
  const line = (label: string, v: number, limit: number) => (
    <div className="space-y-1.5">
      <div className="flex justify-between gap-3 text-sm"><b>{label}</b><span className={v > limit ? "text-bf-late" : "text-bf-muted"}>{v > limit ? `${rs(v - limit)} over ${rs(limit)}` : `${rs(limit - v)} left of ${rs(limit)}`}</span></div>
      <Bar value={v} max={limit} color={v / limit > 0.95 ? COLORS.late : COLORS.free} label={`${label}: ${rs(v)} of ${rs(limit)}`} />
    </div>
  );
  return (
    <Card title="Your limits" right={<TextLink href="/money/settings">Change</TextLink>}>
      {!all && !limits.length && <Muted>No limits set. One for everything is a good start.</Muted>}
      {all ? line("Everything", flow.spent, all) : null}
      {heading > 0 && flow.spent <= all! && <p className="text-sm text-bf-late">You’re heading {rs(heading)} over.</p>}
      {limits.map((l) => <div key={l.id}>{line(categoryName(l.id), flow.all[l.id] ?? 0, l.limit)}</div>)}
    </Card>
  );
}

function Goal({ data, flow, past }: Part) {
  const goal = valueOf(data.settings, "goal");
  if (!goal || !flow.income) return null;
  const left = flow.income - (past ? flow.spent : forecast(data).total);
  const good = left >= goal;
  return (
    <Card title="Savings goal" right={<span className="text-[13px] text-bf-muted">{rs(goal)} a month</span>}>
      <Bar value={Math.max(0, left)} max={Math.max(goal * 1.2, left)} mark={goal} color={good ? COLORS.kept : COLORS.free} label={`${rs(Math.max(0, left))} of ${rs(goal)}`} />
      <p className="text-[15px]"><b className={good ? "text-emerald-300" : "text-bf-late"}>{past ? (good ? "Reached." : `${rs(goal - left)} short.`) : good ? "On course." : `Heading ${rs(goal - left)} short.`}</b> Salary minus everything you{past ? " spent left" : "’ll spend leaves about"} {rs(left)}.</p>
    </Card>
  );
}

function Bills({ data, flow, month }: Part) {
  const toCome = billsToCome(data, `${month}-01`, `${shiftMonth(month, 1)}-01`).filter((b) => b.item.kind === "expense").reduce((n, b) => n + b.amount, 0);
  return (
    <Card title="Bills" right={<TextLink href="/money/bills">Open</TextLink>}>
      <p className="text-[15px]"><b>{rs(flow.bills)}</b> paid{toCome > 0 ? <>, <b>{rs(toCome)}</b> to come.</> : ". Nothing to come."}</p>
      {priceChanges(data, month).map((c) => <p key={c.item.id} className={`text-sm ${c.now > c.was ? "text-bf-late" : "text-emerald-300"}`}>{c.item.name} went {c.now > c.was ? "up" : "down"} from {rs(c.was)} to {rs(c.now)}.</p>)}
    </Card>
  );
}

function Compared({ data, flow, month }: Part) {
  const prev = monthFlow(data, shiftMonth(month, -1));
  if (!prev.spent) return null;
  return (
    <Card title={`Compared with ${monthName(prev.month)}`}>
      <Rows>
        {categoriesOf(flow, prev.byCategory).slice(0, 6).map((id) => {
          const v = flow.byCategory[id] ?? 0;
          const d = v - (prev.byCategory[id] ?? 0);
          return <Row key={id} icon={id} title={categoryName(id)} sub={Math.abs(d) < 1 ? "The same" : `${d > 0 ? "Up" : "Down"} ${rs(Math.abs(d))}`} value={rs(v)} href={`/money/month/${id}?month=${month}`} />;
        })}
      </Rows>
    </Card>
  );
}

function Whose({ data, flow }: Part) {
  const people = peopleOf(data.settings);
  const rows = Object.entries(flow.byPerson).filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => Number(b[0] === ME) - Number(a[0] === ME) || b[1] - a[1]);
  if (people.length < 2 || !rows.length) return null;
  return (
    <Card title="Whose spending">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{rows.map(([id, v]) => <Tile key={id} label={id === ME ? "You" : nameOf(people, id)} value={rs(v)} />)}</div>
    </Card>
  );
}
