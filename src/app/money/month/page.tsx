"use client";

import { useState, type ReactNode } from "react";
import { ME, monthOf, peopleOf, valueOf, type CategoryId, type Txn } from "@/lib/money/money";
import { forecast, monthFlow, monthGaps, type Entry, type MoneyData, type MonthFlow } from "@/lib/money/moneyNow";
import { FAMILY, monthPlan, whoOf, type MonthPlan } from "@/lib/money/moneyPlan";
import { ALL, categoriesFor, compared, entriesFor, type Base } from "@/lib/money/moneySpend";
import { shiftMonth } from "@/lib/money/savingsMath";
import { AddButton } from "../AddPayment";
import { EditPayment } from "../EditPayment";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet } from "../shared";
import { Bar, Big, Btn, COLORS, Card, Kicker, LOOK, Muted, Row, Rows, SplitBar, TONE, TextLink, type Part } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { day, dayMonth, monthName, rs } from "../format";
import { TxnRow, WhoFor, about, categoryName, whoName } from "../words";
import { DayChart, Incomplete, MonthChart, Summary, nameIn, useMonthInAddress } from "./parts";

const times = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

// Spending: a month's total, for everyone or for whom you pick, what it went on, what changed and what is left of it.
export default function MonthPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [picked, setPicked] = useMonthInAddress();
  const [who, setWho] = useState<string>(ALL); // never in the address: a member's id is made from their name
  const [open, setOpen] = useState<CategoryId | null>(null);
  const [editing, setEditing] = useState<Txn | null>(null);
  if (!data) return <MoneyShell active="month" />;

  const now = monthOf(data.today);
  const month = picked && picked <= now ? picked : now;
  const go = (m: string) => {
    setPicked(m === now ? "" : m);
    window.history.replaceState(null, "", m === now ? "/money/month" : `/money/month?month=${m}`);
  };
  const past = month < now;
  const flow = monthFlow(data, month);
  const plan = monthPlan(data, month);
  const entries = entriesFor(data, month, who);
  const name = nameIn(month, now);
  const count = data.txns.filter((t) => monthOf(t.date) === month).length;
  const people = peopleOf(data.settings);
  const arrow = (to: string, icon: "back" | "next", label: string) => (
    <button type="button" onClick={() => go(to)} disabled={to > now} aria-label={label} className={`${LOOK.plain} w-11 !px-0 disabled:opacity-30 lg:h-12`}>
      <MoneyIcon name={icon} size={18} />
    </button>
  );
  const parts = {
    spent: <Spent data={data} plan={plan} who={who} entries={entries} />,
    months: who === ALL && <MonthChart key={month} data={data} month={month} most={laptop ? 13 : 7} onOpen={(m) => { go(m); window.scrollTo({ top: 0 }); }} />,
    where: <Where entries={entries} all={`/money/month/all${past ? `?month=${month}` : ""}`} onOpen={setOpen} />,
    changed: <Changed data={data} month={month} who={who} onOpen={setOpen} />,
    amounts: <Amounts data={data} plan={plan} />,
    days: <DayChart data={data} month={month} who={who} title={laptop ? "Everyday spending, day by day" : "Everyday spending"} />,
    rest: <>{who === ALL && <Heading data={data} flow={flow} />}<Btn wide href={`/money/payments?month=${month}`}>See {count === 1 ? "the 1 payment" : `all ${count} payments`}</Btn></>,
  };

  return (
    <MoneyShell
      active="month"
      title={name}
      kicker={past ? "Finished" : data.today.endsWith("-01") ? dayMonth(data.today) : `1 to ${dayMonth(data.today)}`}
      right={<>{arrow(shiftMonth(month, -1), "back", "Month before")}{arrow(shiftMonth(month, 1), "next", "Month after")}<Btn href="/money/import"><MoneyIcon name="import" size={18} /> Import</Btn><AddButton /></>}
    >
      {past && <Incomplete data={data} month={month} />}
      {!count && !plan.spent ? (
        <Card label="Nothing recorded"><Muted>Nothing is recorded for {name}. Add its payments, or import that month’s ICICI, Google Pay or Paytm statement.</Muted><Btn href="/money/import">Import a statement</Btn></Card>
      ) : (
        <>
          <WhoFor people={people} value={who} onChange={setWho} all={ALL} />
          {past && who === ALL && <Summary data={data} month={month} />}
          {laptop ? (
            <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-start gap-5">
              <div className="space-y-5">{parts.spent}{parts.months}{parts.where}</div>
              <div className="space-y-5">{parts.changed}{parts.amounts}{parts.days}{parts.rest}</div>
            </div>
          ) : (
            <>{parts.spent}{parts.months}{parts.where}{parts.changed}{parts.amounts}{parts.days}{parts.rest}</>
          )}
        </>
      )}
      {editing ? (
        <Sheet title="Edit payment" onClose={() => setEditing(null)}><EditPayment txn={editing} people={people} today={data.today} onDone={() => { setEditing(null); reload(); }} /></Sheet>
      ) : open && (
        <Sheet title={who === ALL ? categoryName(open) : `${categoryName(open)}, ${who === ME ? "you" : whoName(people, who)}`} onClose={() => setOpen(null)}>
          <Inside data={data} entries={entries.filter((e) => e.category === open)} onEdit={setEditing} />
          <Btn wide href={`/money/month/${open}?month=${month}`}>{categoryName(open)} over six months</Btn>
        </Sheet>
      )}
    </MoneyShell>
  );
}

// The payments behind a category; a bill ticked as paid has none of its own.
function Inside({ data, entries, onEdit }: { data: MoneyData; entries: Entry[]; onEdit: (t: Txn) => void }) {
  const list = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  if (!list.length) return <Muted>No payments here this month.</Muted>;
  return <Rows>{list.map((e, i) => (e.txn ? <TxnRow key={e.txn.id} t={e.txn} sub={about(e.txn, data.settings, day(e.date))} onOpen={() => onEdit(e.txn!)} /> : <Row key={`${e.payee}${i}`} icon={e.category} title={e.payee} sub={`${day(e.date)}, marked as paid`} value={rs(e.amount)} />))}</Rows>;
}

// What a month is held against, in words: "1 to 25 November", "November", "your usual month".
const baseName = ({ kind, months, day: d }: Base, past: boolean) => (kind === "usual" ? (past ? "your usual month" : "your usual by this day") : past ? monthName(months[0]) : d === 1 ? dayMonth(`${months[0]}-01`) : `1 to ${d} ${monthName(months[0])}`);

// The total, how it compares, and for everyone what is left of the plan.
function Spent({ data, plan, who, entries }: { data: MoneyData; plan: MonthPlan; who: string; entries: Entry[] }) {
  const past = plan.month < monthOf(data.today);
  const { budget, left, goal } = plan;
  const total = who === ALL ? plan.spent : entries.reduce((n, e) => n + e.amount, 0);
  const c = compared(data, plan.month, who);
  const diff = Math.round(c?.diff ?? 0);
  const oneOff = entries.some((e) => e.part === "oneOff" && !e.txn?.unknown);
  return (
    <Card label="Spent">
      <Kicker>{!past ? "Spent so far" : monthGaps(data, plan.month).length ? "Spent, as far as recorded" : "Spent"}</Kicker>
      <div className="lg:[&>div]:text-6xl"><Big>{rs(total)}</Big></div>
      {c && <p className="text-[15px] text-bf-muted">{diff ? <><b className={diff > 0 ? "text-bf-late" : "text-emerald-300"}>{rs(Math.abs(diff))} {diff > 0 ? "more" : "less"}</b> than</> : "The same as"} {baseName(c.base, past)}{oneOff && ", one-offs left out"}.</p>}
      {who === ALL && plan.notRecorded > 0 && <Muted>{rs(plan.notRecorded)} of it left the bank without a record, so nobody can say what it was for.</Muted>}
      {who === ALL && left !== null && (
        <p className="text-[15px] text-bf-muted">
          {left >= 0 ? <><b className="text-gold">{rs(left)} left</b> {past ? "" : "if you want to save"} {past ? `of ${rs(budget!)}` : goal ? rs(goal) : `within ${rs(budget!)}`}.</> : <><b className="text-bf-late">{rs(-left)} over</b> the {rs(budget!)} this month could spend.</>}
          {plan.toCome > 0 && ` ${rs(plan.toCome)} of bills still to come ${left >= 0 ? "is" : "is counted"} ${left >= 0 ? "already taken off" : "in"}.`}
        </p>
      )}
    </Card>
  );
}

// Every category, the biggest first. A tap shows the payments in it.
function Where({ entries, all, onOpen }: { entries: Entry[]; all: string; onOpen: (id: CategoryId) => void }) {
  const rows = categoriesFor(entries.filter((e) => !e.txn?.unknown || e.txn.home !== undefined)).filter((r) => Math.abs(r.amount) >= 1);
  const top = rows[0]?.amount ?? 0;
  return (
    <Card title="Where it went" right={<TextLink href={all}>Limits and one-offs</TextLink>}>
      {rows.length ? (
        <Rows>
          {rows.map((r) => (
            <Row key={r.id} icon={r.id} title={categoryName(r.id)} sub={<span className="mt-1.5 block space-y-1"><Bar value={r.amount} max={top} label={`${categoryName(r.id)}: ${rs(r.amount)}`} /><span className="block">{times(r.count)}</span></span>} value={rs(r.amount)} onClick={() => onOpen(r.id)} />
          ))}
        </Rows>
      ) : <Muted>No payments here yet.</Muted>}
    </Card>
  );
}

// The categories that are clearly up or down on the month before (or usual), and whether it was more payments or bigger ones.
function Changed({ data, month, who, onOpen }: { data: MoneyData; month: string; who: string; onOpen: (id: CategoryId) => void }) {
  const c = compared(data, month, who);
  const past = month < monthOf(data.today);
  const people = peopleOf(data.settings);
  if (!c) return <Card title="What changed"><Muted>This needs {monthName(shiftMonth(month, -1))} recorded as well. From next month it says what went up and down.</Muted></Card>;
  const mostly = (w: string | null) => (w === null ? "" : `, mostly ${w === ME ? "you" : w === FAMILY ? "shared family spending" : whoName(people, w)}`);
  const why = (more: number, diff: number) => (more && Math.sign(more) === Math.sign(diff) ? `${Math.abs(more)} ${more > 0 ? "more" : "fewer"} payment${Math.abs(more) === 1 ? "" : "s"}` : `${more ? `${diff > 0 ? "Fewer" : "More"} payments, but` : "Same number of payments,"} ${diff > 0 ? "bigger" : "smaller"} amounts`);
  return (
    <Card title="What changed">
      <Muted>Against {baseName(c.base, past)}</Muted>
      {c.changed.length ? (
        <Rows>{c.changed.slice(0, 4).map((x) => <Row key={x.id} icon={x.id} title={categoryName(x.id)} sub={`${why(x.more, x.diff)}${mostly(x.who)}`} value={`${x.diff > 0 ? "+" : "−"}${rs(Math.abs(x.diff))}`} tone={x.diff > 0 ? "late" : "good"} onClick={() => onOpen(x.id)} />)}</Rows>
      ) : <p className="text-[15px]">Every category is about the same.</p>}
    </Card>
  );
}

const SHADES = [COLORS.family, COLORS.kept, COLORS.have, COLORS.late];

// The family's amount with its members in it, and yours.
function Amounts({ data, plan }: { data: MoneyData; plan: MonthPlan }) {
  const people = peopleOf(data.settings);
  const past = plan.month < monthOf(data.today);
  const by = new Map<string, number>();
  for (const e of entriesFor(data, plan.month, FAMILY)) {
    const w = whoOf(data, e.txn ?? e);
    by.set(w, (by.get(w) ?? 0) + e.amount);
  }
  const shares: (Part & { id: string })[] = [FAMILY, ...people.filter((p) => p.id !== ME).map((p) => p.id)].map((id, i) => ({ id, label: id === FAMILY ? "Shared by everyone" : whoName(people, id), value: by.get(id) ?? 0, color: i ? SHADES[(i - 1) % SHADES.length] : COLORS.bills })).filter((x) => x.value >= 1);
  const restOf = ({ spent, budget }: MonthPlan["home"]) => (budget === undefined || plan.part ? null : budget - spent);
  const home = restOf(plan.home);
  const mine = restOf(plan.me);
  const sub = (rest: number | null, budget?: number) => (rest === null ? "" : rest < 0 ? `${rs(-rest)} over ${rs(budget!)}` : `${rs(rest)} left of ${rs(budget!)}`);
  return (
    <Card title={past ? "The month’s amounts" : "This month’s amounts"}>
      <Side icon="house" tone="text-sky-300" label="Family" spent={plan.home.spent} sub={sub(home, plan.home.budget)} late={(home ?? 0) < 0} />
      <SplitBar label="Family" parts={[...shares, { label: "Left", value: Math.max(0, home ?? 0), color: "bg-bf-s2" }]} />
      {shares.length > 1 || (shares[0] && shares[0].id !== FAMILY) ? (
        <ul className="space-y-1.5 text-sm">{shares.map((x) => <li key={x.id} className="flex items-center gap-2.5"><span aria-hidden className={`h-2.5 w-2.5 rounded ${x.color}`} /><span className="flex-1 text-bf-muted">{x.label}</span><b className="tabular-nums">{rs(x.value)}</b></li>)}</ul>
      ) : null}
      <div className="border-t border-bf-line/60" />
      <Side icon="me" tone="text-gold" label="Me" spent={plan.me.spent} sub={sub(mine, plan.me.budget)} late={(mine ?? 0) < 0} />
      {mine !== null && <Bar value={plan.me.spent} max={plan.me.budget!} color={mine < 0 ? COLORS.late : COLORS.free} label={`Me: ${rs(plan.me.spent)} of ${rs(plan.me.budget!)}`} />}
      {plan.home.budget === undefined && !past && <TextLink href="/money/settings">Set an amount for the family</TextLink>}
    </Card>
  );
}
const Side = ({ icon, tone, label, spent, sub, late }: { icon: "house" | "me"; tone: string; label: string; spent: number; sub: ReactNode; late: boolean }) => (
  <div className="flex items-center gap-3 text-[15px]">
    <span className={tone}><MoneyIcon name={icon} /></span>
    <div className="min-w-0 flex-1"><b>{label}</b>{sub && <div className={`text-[13px] ${late ? TONE.late : TONE.muted}`}>{sub}</div>}</div>
    <b className="tabular-nums">{rs(spent)}</b>
  </div>
);

// Where this month ends at its pace so far, and what that leaves of the salary. A finished month has its summary.
function Heading({ data, flow }: { data: MoneyData; flow: MonthFlow }) {
  if (flow.month < monthOf(data.today)) return null;
  const f = forecast(data);
  const goal = valueOf(data.settings, "goal");
  const left = flow.income - f.total;
  return (
    <p className="text-[15px] text-bf-muted">
      Heading for <b className="text-bf-ink">{rs(f.total)}</b>.
      {flow.income > 0 && (left >= 0 ? <> You’d save <b className={!goal || left >= goal ? "text-emerald-300" : "text-bf-late"}>{rs(left)}</b>{goal ? `, and your goal is ${rs(goal)}` : ""}.</> : <> That’s <b className="text-bf-late">{rs(-left)}</b> more than your salary.</>)}
    </p>
  );
}
