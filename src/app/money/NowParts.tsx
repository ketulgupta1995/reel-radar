"use client";

import { useState } from "react";
import Link from "next/link";
import { monthOf, peopleOf, setValue, updateTxn, valueOf, type Txn } from "@/lib/money";
import { confirmSalary } from "@/lib/moneyActions";
import { setKept, setTick } from "@/lib/savings";
import { billsToCome, daysFrom, keptRows, roughFree, takeFromKept, type BillRow, type Free, type MoneyData } from "@/lib/moneyNow";
import { addDays, dayStrip, mainSource, pushedOver, usualDay, type CanSpend } from "@/lib/moneySpend";
import { saveEachMonth, shiftMonth } from "@/lib/savingsMath";
import { BalanceBox } from "./BalanceBox";
import { MoneyIcon } from "./MoneyIcon";
import { parseAmount } from "./savings/amount";
import { AmountField, Big, Btn, COLORS, Card, Field, Kicker, LineLink, Muted, Need, Row, Rows, SplitBar, TextLink, Tile, type Part } from "./ui";
import { clock, day, dayMonth, dayName, inr, listed, monthName, nearDay, rs, tiny, weekday } from "./format";
import { APP, TxnRow, about, categoryName, iconOf, amountOf, toneOf } from "./words";

export const splitOf = (f: Free): Part[] => [
  { label: "Bills and SIP to come", value: f.billsTotal, color: COLORS.bills },
  { label: "Owed to family", value: f.owedTotal, color: COLORS.family },
  { label: "Kept for big expenses", value: f.kept, color: COLORS.kept },
  { label: "Free to spend", value: Math.max(0, f.free), color: COLORS.free },
];

const Plus = ({ rows }: { rows: [string, string][] }) => (
  <dl className="space-y-2 text-[15px]">
    {rows.map(([a, b]) => (
      <div key={a} className="flex justify-between gap-3">
        <dt className="text-bf-muted">{a}</dt>
        <dd className="font-extrabold tabular-nums">{b}</dd>
      </div>
    ))}
  </dl>
);

export function RoughNumber({ data, title }: { data: MoneyData; title: string }) {
  const rough = roughFree(data);
  if (!rough) return null;
  return (
    <Card title={title}>
      <Big tone={rough.free < 0 ? "late" : "ink"}>{rough.free < 0 ? `${rs(-rough.free)} over` : rs(rough.free)}</Big>
      <Plus rows={[["Salary", rs(rough.income)], ["Bills, SIPs, big expenses", `− ${rs(rough.planned)}`], ["Daily spending so far", `− ${rs(rough.daily)}`]]} />
      <Muted>This comes from your plan, so it works even if you never type a balance.</Muted>
    </Card>
  );
}

// ---------------- The number ----------------

const Status = ({ c }: { c: CanSpend }) => {
  if (!c.seen.date) return null;
  const fresh = c.seen.days === 0;
  return (
    <span className={`flex items-center gap-1.5 text-[13px] font-bold ${c.state === "old" ? "text-gold" : fresh ? "text-emerald-300" : "text-bf-muted"}`}>
      <MoneyIcon name={c.state === "old" ? "alert" : "check"} size={16} />
      {c.state === "old" ? `${c.seen.days} days old` : fresh ? "Up to date" : c.seen.days === 1 ? "Up to yesterday" : `Up to ${day(c.seen.date)}`}
    </span>
  );
};

// What the lower of the two is made of: your limit, or the money in the bank.
const partsOf = (c: CanSpend): Part[] =>
  c.by === "limit" && c.limit
    ? [
        { label: "Spent", value: c.limit.total, color: COLORS.grey },
        { label: "Bills to come", value: c.limit.toCome, color: COLORS.bills },
        { label: `Left of ${rs(c.limit.limit)}`, value: Math.max(0, c.limit.left), color: COLORS.free },
      ]
    : splitOf(c.free);

export function Hero({ c }: { c: CanSpend }) {
  const { period: p } = c.free;
  const parts = partsOf(c);
  const limited = c.by === "limit" && c.limit;
  return (
    <Card label="You can spend">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-center lg:gap-16 lg:p-3">
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-3 lg:justify-start">
            <Kicker>{!p.arrived ? "Until your salary comes" : "You can spend"}</Kicker>
            <Status c={c} />
          </div>
          <Big size="lg" tone="gold">{rs(c.left)}</Big>
          {c.today ? (
            <>
              <div className="grid grid-cols-2 gap-2 lg:hidden">
                <Tile label="Left for today" value={rs(c.today.left)} />
                {c.today.after !== null && <Tile label="Each day after" value={rs(c.today.after)} />}
              </div>
              <p className="hidden text-lg text-bf-muted lg:block"><b className="text-bf-ink">{rs(c.today.left)} left for today</b>{c.today.after !== null && `, then ${rs(c.today.after)} a day until ${day(p.until)}`}</p>
            </>
          ) : (
            <p className="text-[15px] text-bf-muted">{monthName(p.payMonth)}’s number starts when you say it has arrived, so a late salary never shows money you don’t have.</p>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <SplitBar parts={parts} label={limited ? "Your limit" : "What you have"} />
          <dl className="hidden grid-cols-3 gap-4 lg:grid">
            {parts.filter((x) => x.value > 0).map((x) => (
              <div key={x.label}>
                <dt className="flex items-center gap-2 text-sm text-bf-muted"><span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded ${x.color}`} /> {x.label}</dt>
                <dd className="text-xl font-extrabold tabular-nums">{rs(x.value)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[15px] text-bf-muted">
            <Pace c={c} />{" "}
            {limited ? c.free.known && `Your bank could cover ${rs(Math.max(0, c.free.free))}.` : c.limit && `That’s what your bank has free. Your own limit has ${rs(c.limit.left)} left.`}{" "}
            <Worked />
          </p>
        </div>
      </div>
    </Card>
  );
}
const Worked = () => <Link href="/money/worked" className="font-bold text-bf-ink underline decoration-bf-line underline-offset-4 hover:text-gold">How it’s worked out</Link>;

function Pace({ c }: { c: CanSpend }) {
  if (c.end === null) return null;
  const n = <b className={c.end < 0 ? "text-bf-late" : "text-emerald-300"}>{rs(Math.abs(c.end))} {c.by === "limit" ? (c.end < 0 ? "over" : "under") : c.end < 0 ? "short" : "left"}</b>;
  return c.by === "limit" ? <>At your usual pace you’ll finish {n} your {rs(c.limit!.limit)} limit.</> : <>At your usual pace you’ll have {n} at {c.free.period.set ? "payday" : "the end of the month"}.</>;
}

// Payments stop some days ago: a guess, how it was made, and the two ways to make it exact.
export function OldNumber({ data, c, onSaved }: { data: MoneyData; c: CanSpend; onSaved: () => void }) {
  const source = mainSource(data);
  const date = c.seen.date!;
  const from = addDays(date, 1);
  const over = c.left < 0;
  return (
    <>
      <Card label="You can spend">
        <div className="flex items-center justify-between gap-3"><Kicker>{over ? "You may be over by about" : "You can spend about"}</Kicker><Status c={c} /></div>
        <Big size="lg" tone={over ? "late" : "soft"}>{rs(Math.abs(c.left))}</Big>
        <p className="text-[15px] text-bf-muted">This is a guess, because {source ? "payments stop" : "your balance was typed"} {source ? "at" : "on"} {dayMonth(date)}.</p>
        <dl className="space-y-1.5 text-sm">
          {([[COLORS.free, `Left ${c.by === "limit" ? "of your limit" : "in your bank"} on ${day(date)}`, rs(c.known)], [COLORS.grey, `Your usual ${c.seen.days} days since`, `− ${rs(c.usual)}`]] as const).map(([color, label, v]) => (
            <div key={label} className="flex items-center gap-2.5"><span aria-hidden className={`h-2.5 w-2.5 rounded ${color}`} /><dt className="flex-1 text-bf-muted">{label}</dt><dd className="font-extrabold tabular-nums">{v}</dd></div>
          ))}
        </dl>
        <p className="text-sm"><Worked /></p>
      </Card>
      <Card title="Make it exact">
        {c.free.bank && (
          <>
            <BalanceBox kind="bank" inline label="What does your bank app say now?" button="Save" onSaved={onSaved} />
            {source && <div className="flex items-center gap-3 text-[13px] text-bf-muted before:h-px before:flex-1 before:bg-bf-line after:h-px after:flex-1 after:bg-bf-line">or</div>}
          </>
        )}
        {source && <Btn wide href="/money/import"><MoneyIcon name="import" size={18} /> Import {APP[source.app]} from {day(from)}</Btn>}
      </Card>
    </>
  );
}

// Your own limit is used up: by how much, whether the bills are still safe, what did it, and what you can do.
export function Over({ data, c, onChange }: { data: MoneyData; c: CanSpend; onChange: () => void }) {
  const [raising, setRaising] = useState(false);
  const limit = c.limit!;
  const { free } = c;
  const pushed = pushedOver(data);
  const p = free.period;
  const more = p.days > 1 ? Math.round(((usualDay(data) ?? 0) * (p.days - 1)) / 100) * 100 : 0;
  const leave = pushed.find((x) => x.entry?.txn)?.entry;
  const last = addDays(p.until, -1);
  return (
    <>
      <Card label="You can spend">
        <div className="flex items-center justify-between gap-3"><Kicker>Over your limit by</Kicker><Status c={c} /></div>
        <Big size="lg" tone="late">{rs(-limit.left)}</Big>
        <p className="text-[15px] text-bf-muted">Your <b className="text-bf-ink">{rs(limit.limit)} limit</b> is used up{limit.toCome > 0 ? `, with ${rs(limit.toCome)} of bills to come` : ""}.</p>
        <SplitBar label="Your limit" parts={[{ label: "Limit", value: limit.limit, color: COLORS.grey }, { label: "Over", value: -limit.left, color: COLORS.late }]} />
        {free.known && (free.free >= 0 ? (
          <p className="flex gap-3 text-[15px]"><span className="text-emerald-300"><MoneyIcon name="check" /></span><span className="text-bf-muted"><b className="text-bf-ink">Your bills are safe.</b> {rs(free.free)} is still left after bills, family and big expenses.</span></p>
        ) : (
          <p className="flex gap-3 text-[15px]"><span className="text-bf-late"><MoneyIcon name="alert" /></span><span className="text-bf-muted"><b className="text-bf-ink">The bank may be {rs(-free.free)} short too.</b> Type its balance to be sure.</span></p>
        ))}
        <p className="text-sm"><Worked /></p>
      </Card>
      <div className="min-w-0 space-y-4 lg:space-y-5">
      {pushed.length > 0 && (
        <Card title="What pushed it over">
          <Rows>
            {pushed.map((x) => x.entry ? <Row key={x.title} icon={x.entry.category} title={x.title} sub={`${day(x.entry.date)}, one-off`} value={rs(x.amount)} /> : <Row key={x.title} icon={x.category} title={categoryName(x.category!)} sub={`Usually ${rs(x.usual!)} by now`} value={`+${rs(x.amount)}`} tone="late" />)}
          </Rows>
        </Card>
      )}
      <Card title={p.set ? "Until payday" : "Until the month ends"}>
        {more > 0 && <p className="text-[15px] text-bf-muted">You usually spend about <b className="text-bf-ink">{rs(more)}</b> more by {day(last)}. That would end it {rs(more - limit.left)} over.</p>}
        {raising ? (
          <AmountField label="New limit" value={limit.limit} note="From payday to payday. Saved when you leave the box." onSave={(n) => { setValue("limit:total", n); onChange(); }} />
        ) : (
          <div className="flex flex-wrap gap-2 [&>*]:flex-1">
            <Btn onClick={() => setRaising(true)}>Raise the limit</Btn>
            {leave && <Btn onClick={() => { updateTxn(leave.txn!, { offLimit: true }); onChange(); }}>Leave {leave.payee.split(" ")[0]} out</Btn>}
          </div>
        )}
        {leave && !raising && <Muted>Left out, {leave.payee} stays in your spending but not in the limit.</Muted>}
      </Card>
      </div>
    </>
  );
}

export function NoBalance({ data, onSaved }: { data: MoneyData; onSaved: () => void }) {
  const account = data.savings.holdings.find((h) => h.spend === "bank" && !h.archivedMonth);
  return (
    <Card title="What’s in your bank now?" tone="gold">
      <Muted>One number is enough. From then on, payments, bills and your salary keep it up to date.</Muted>
      {account ? <BalanceBox kind="bank" label={`Balance in ${account.name}`} button="Save balance" onSaved={onSaved} /> : <Btn look="main" wide href="/money/balance">Pick the account you spend from</Btn>}
    </Card>
  );
}

// ---------------- Short of money ----------------

export function Short({ data, free, onChange }: { data: MoneyData; free: Free; onChange: () => void }) {
  const short = -free.free;
  const needs = free.billsTotal + free.owedTotal;
  const safe = free.have >= needs;
  const rows = keptRows(data);
  const use = Math.min(short, free.kept);
  const after = takeFromKept(rows, use);
  const month = free.period.arrived ? free.period.payMonth : shiftMonth(free.period.payMonth, -1);
  const changed = rows.filter((e) => e.id in after);
  const more = changed.reduce((n, e) => n + saveEachMonth({ ...e, kept: after[e.id], keptMonth: month }, free.period.payMonth) - e.each, 0);
  const until = changed.map((e) => e.due).sort().at(-1);
  const sip = free.bills.find((b) => b.item.kind === "saving");
  return (
    <>
      <Card label="You can spend">
        <Kicker>Until payday</Kicker>
        <Big tone="late">{rs(short)} short</Big>
        <p className="text-[15px]">
          {safe ? <b className="text-emerald-300">Your bills are safe.</b> : <b className="text-bf-late">Your bills need {rs(needs - free.have)} more than you have.</b>} You have {rs(free.have)}. Bills, SIP and family need {rs(needs)}.
        </p>
        {safe && free.kept > 0 && <Muted>What’s short is the money kept for big expenses: {rs(free.have - needs)} is there, and it should be {rs(free.kept)}.</Muted>}
        <Btn wide href="/money/worked">See how this is worked out</Btn>
      </Card>
      <Card title="What you can do">
        <ul className="space-y-2">
          {use > 0 && (
            <Need icon="target" tone="text-emerald-300" title={`Use ${rs(use)} of the big-expense money`} sub={`You’d keep about ${rs(more)} more a month until ${monthName(until!)}`} action={<Btn look="raised" onClick={() => { setKept(after, month); onChange(); }}>Do it</Btn>} />
          )}
          {sip && <Need icon="grow" tone="text-sky-300" title="Skip this month’s SIP" sub={`${sip.item.name}, ${rs(sip.amount)} due on ${day(sip.date)}. Stop it with your bank or fund too`} action={<Btn look="raised" onClick={() => { setTick(sip.item.id, monthOf(sip.date), "paid", true); onChange(); }}>Skip</Btn>} />}
          <Need icon="wallet" tone="text-gold" title="Move money in from savings" sub="Type the new balance once it arrives" action={<Btn look="raised" href="/money/balance">Update</Btn>} />
        </ul>
      </Card>
    </>
  );
}

// ---------------- Salary due ----------------

const LATER_KEY = "reel-radar-money-salary-later"; // the day "Not yet" was tapped on this device

export function SalaryAsk({ data, free, onChange }: { data: MoneyData; free: Free; onChange: () => void }) {
  const [later, setLater] = useState(() => localStorage.getItem(LATER_KEY));
  const [text, setText] = useState<string | null>(null);
  const { until, payMonth } = free.period;
  const income = valueOf(data.settings, "income")!;
  const late = daysFrom(until, data.today);
  const dueToday = billsToCome(data, data.today, tomorrow(data.today)).filter((b) => b.date <= data.today);
  const other = text === null ? null : parseAmount(text);
  const yes = (n: number) => { confirmSalary(n); onChange(); };
  return (
    <>
      {later !== data.today && (
        <Card tone="gold" label="Has your salary come?">
          <p className="flex gap-3 text-sm">
            <span className="text-gold"><MoneyIcon name="cash" /></span>
            <span><b>Has your salary come?</b> {rs(income)} {late === 0 ? "is due today." : `was due on ${day(until)}, ${late} day${late === 1 ? "" : "s"} ago.`}</span>
          </p>
          {text === null ? (
            <div className="flex flex-col gap-2">
              <Btn look="main" onClick={() => yes(income)}>Yes, {rs(income)}</Btn>
              <Btn onClick={() => setText("")}>A different amount</Btn>
              <Btn onClick={() => { localStorage.setItem(LATER_KEY, data.today); setLater(data.today); }}>Not yet</Btn>
            </div>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (other) yes(other); }}>
              <Field label={`${monthName(payMonth)}’s salary`} inputMode="decimal" autoFocus value={text} onChange={setText} note="Only this month’s. Your usual salary stays as it is." />
              <Btn look="main" type="submit" disabled={!other}>It came</Btn>
              <Btn onClick={() => setText(null)}>Back</Btn>
            </form>
          )}
        </Card>
      )}
      {dueToday.length > 0 && (
        <Card title={`${dueToday.length === 1 ? dueToday[0].item.name : `${dueToday.length} bills`} ${dueToday.length === 1 ? "is" : "are"} due`}>
          <Rows>{dueToday.map((b) => <BillLine key={`${b.item.id}${b.date}`} b={b} />)}</Rows>
          {dueToday.reduce((n, b) => n + b.amount, 0) > free.free && <Muted>If your salary is late, paying now would use {free.kept > 0 ? "some of your big-expense money" : "money you need for other bills"}.</Muted>}
        </Card>
      )}
    </>
  );
}
const tomorrow = (today: string) => {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-CA");
};

// ---------------- The cards under it ----------------

export const BillLine = ({ b }: { b: BillRow }) => (
  <Row icon={b.item.kind === "saving" ? "grow" : (b.item.category ?? "bills")} title={b.item.name} sub={[weekday(b.date), b.item.kind === "saving" ? "moves to savings" : b.guess && "usual amount"].filter(Boolean).join(", ")} value={rs(b.amount)} tone={b.item.kind === "saving" ? "good" : "ink"} />
);

export const BillsLate = ({ data, free }: { data: MoneyData; free: Free }) => (
  <Card title="Still to pay" right={<TextLink href="/money/bills">All bills</TextLink>}>
    {free.bills.length ? <Rows>{free.bills.map((b) => <BillLine key={`${b.item.id}${b.date}`} b={b} />)}</Rows> : <Muted>{data.savings.recurring.length ? "Nothing left to pay." : NO_BILLS}</Muted>}
  </Card>
);
const NO_BILLS = "No bills added yet. Add rent, subscriptions and SIPs, and they’re taken off before you spend.";

// The days to payday, with what is due on each.
export function DaysToPayday({ data, free }: { data: MoneyData; free: Free }) {
  const strip = dayStrip(data, free.bills);
  if (!strip.length) return <BillsLate data={data} free={free} />;
  const { period: p, bills } = free;
  const week = addDays(data.today, 6);
  const when = (b: BillRow) => (b.date < data.today ? "is late" : b.date === data.today ? "today" : b.date <= week ? `on ${dayName(b.date)}` : `on ${day(b.date)}`);
  const named = bills.slice(0, 3).map((b) => `${b.item.name} ${when(b)}`);
  const rest = bills.length - named.length;
  return (
    <Card title={p.set ? `${p.days} day${p.days === 1 ? "" : "s"} to payday` : `${p.days} day${p.days === 1 ? "" : "s"} left this month`} right={<TextLink href="/money/bills">All bills</TextLink>}>
      <ol className="flex gap-1.5">
        {strip.map((d) => (
          <li
            key={d.date}
            aria-label={`${d.today ? "Today" : weekday(d.date)}${d.pay ? ", payday" : ""}${d.amount ? `, ${rs(d.amount)} due` : ""}`}
            className={`flex h-[78px] min-w-0 flex-1 flex-col items-center rounded-xl pt-2 text-center lg:h-24 lg:pt-2.5 ${d.today ? "bg-bf-ink text-bf-bg" : "bg-bf-s2"}`}
          >
            <span className={`text-xs ${d.today ? "" : "text-bf-muted"}`}>{weekday(d.date).split(" ")[0]}</span>
            <b className="text-[17px] leading-tight">{Number(d.date.slice(8))}</b>
            <span className={`mt-auto pb-2 text-xs font-extrabold tabular-nums ${d.pay ? "text-emerald-300" : d.today ? "" : "text-sky-300"}`}>{d.pay ? "Pay" : d.amount ? tiny(d.amount) : ""}</span>
          </li>
        ))}
      </ol>
      <Muted>{bills.length ? `${listed(rest > 0 ? [...named, `${rest} more`] : named)}.` : data.savings.recurring.length ? "No bills left before then." : NO_BILLS}</Muted>
    </Card>
  );
}

// The newest payment on a phone, a list of them on a laptop.
export function Latest({ data, laptop, onOpen }: { data: MoneyData; laptop: boolean; onOpen: (t: Txn) => void }) {
  const people = peopleOf(data.settings);
  const t = data.txns[0];
  if (!laptop && t)
    return (
      <button type="button" onClick={() => onOpen(t)} aria-label={`Latest payment: ${t.payee} ${inr(t.amount)}`} className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl bg-bf-s1 px-4 py-3 text-left text-[15px] hover:bg-bf-s2">
        <span className="text-bf-muted"><MoneyIcon name={iconOf(t)} /></span>
        <span className="min-w-0 flex-1 truncate font-bold">{t.payee}, {t.date === data.today && t.time ? clock(t.time) : nearDay(t.date, data.today)}</span>
        <span className={`shrink-0 font-extrabold tabular-nums ${toneOf(t) === "good" ? "text-emerald-300" : ""}`}>{amountOf(t)}</span>
        <MoneyIcon name="next" size={18} className="text-bf-muted" />
      </button>
    );
  const count = data.txns.filter((x) => monthOf(x.date) === monthOf(data.today)).length;
  return (
    <Card title="Latest" right={<TextLink href="/money/payments">{count ? `All ${count}` : "All"}</TextLink>}>
      {t ? <Rows>{data.txns.slice(0, 7).map((x) => <TxnRow key={x.id} t={x} sub={about(x, people, nearDay(x.date, data.today))} onOpen={() => onOpen(x)} />)}</Rows> : <Muted>Nothing yet. Add a payment, or import a Google Pay or Paytm statement.</Muted>}
    </Card>
  );
}

export const SUMMARY_SEEN = "reel-radar-money-summary-seen"; // the last month whose summary was opened on this device
export const SummaryLine = ({ month }: { month: string }) => <LineLink href={`/money/month?month=${month}`} icon="calendar" tone="gold" title={`${monthName(month)}’s summary is ready`} sub="What it left, and what to watch this month" />;
