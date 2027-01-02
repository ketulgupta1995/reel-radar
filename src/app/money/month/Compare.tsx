"use client";

// How a month compares: against usual, the family's part and yours, day by day, and where it is heading.

import { ME, monthOf, peopleOf, valueOf } from "@/lib/money/money";
import { forecast, monthFlow, type MoneyData } from "@/lib/money/moneyNow";
import { FAMILY, monthPlan, whoOf, type MonthPlan } from "@/lib/money/moneyPlan";
import { ALL, compared, entriesFor, type Base, type Change } from "@/lib/money/moneySpend";
import { shiftMonth } from "@/lib/money/savingsMath";
import { Bar, Btn, COLORS, Card, Legend, Muted, Row, Rows, SplitBar, TextLink, type Part } from "../ui";
import { dayMonth, listed, monthName, rs } from "../format";
import { categoryName, whoName } from "../words";
import { spendingLink, type Seen } from "./address";
import { DayChart, baseShort } from "./parts";

export function Compare({ data, seen }: { data: MoneyData; seen: Seen }) {
  const now = monthOf(data.today);
  return (
    <>
      <AgainstUsual data={data} seen={seen} now={now} />
      {seen.who === ALL && <FamilyAndYou data={data} plan={monthPlan(data, seen.month)} />}
      <DayChart data={data} month={seen.month} who={seen.who} title="Day by day" />
      {seen.who === ALL && seen.month === now && <Pace data={data} />}
      <Btn wide href={spendingLink("/money/month/all", { month: seen.month, who: ALL }, now)}>Limits and one-offs</Btn>
    </>
  );
}

// What the month is held against, in a sentence.
function baseWords({ kind, months, day }: Base, past: boolean) {
  const names = listed([...months].reverse().map(monthName));
  const days = day === 1 ? "the 1st" : `1 to ${day}`;
  if (kind === "usual") return `Usual is your average for ${past ? "" : `${days} in `}${names}, without one-offs.`;
  return `That is ${past ? names : day === 1 ? dayMonth(`${months[0]}-01`) : `${days} ${names}`}, without one-offs.`;
}

const mostly = (data: MoneyData, w: string | null) => (w === null ? "" : `, mostly ${w === ME ? "you" : w === FAMILY ? "the family" : whoName(peopleOf(data.settings), w)}`);
const why = ({ more, diff }: Change) => (more && Math.sign(more) === Math.sign(diff) ? `${Math.abs(more)} ${more > 0 ? "more" : "fewer"} payment${Math.abs(more) === 1 ? "" : "s"}` : `${diff > 0 ? "Bigger" : "Smaller"} amounts`);

function AgainstUsual({ data, seen, now }: { data: MoneyData; seen: Seen; now: string }) {
  const { month, who } = seen;
  const c = compared(data, month, who);
  if (!c) return <Card title="Against usual"><Muted>This needs all of {monthName(shiftMonth(month, -1))} recorded as well. Then it says what went up and down.</Muted></Card>;
  const diff = Math.round(c.diff);
  const rest = c.all.filter((x) => !c.changed.includes(x)).map((x) => categoryName(x.id));
  return (
    <Card title={`Against ${baseShort(c.base)}`}>
      <div>
        <p className={`text-[28px] font-extrabold leading-tight tracking-tight tabular-nums ${diff > 0 ? "text-bf-late" : diff < 0 ? "text-emerald-300" : ""}`}>{diff ? `${rs(Math.abs(diff))} ${diff > 0 ? "more" : "less"}` : "The same"}</p>
        <Muted>{baseWords(c.base, month < now)}</Muted>
      </div>
      {c.changed.length > 0 && <Rows label="What changed">{c.changed.map((x) => <Row key={x.id} icon={x.id} title={categoryName(x.id)} sub={`${why(x)}${mostly(data, x.who)}`} value={`${x.diff > 0 ? "+" : "−"}${rs(Math.abs(x.diff))}`} tone={x.diff > 0 ? "late" : "good"} href={spendingLink(`/money/month/${x.id}`, seen, now)} />)}</Rows>}
      {rest.length > 0 && <Muted>{c.changed.length ? `${listed(rest)} ${rest.length === 1 ? "is" : "are"} about the same.` : "Every category is about the same."}</Muted>}
    </Card>
  );
}

const SHADES = [COLORS.family, COLORS.kept, COLORS.have, COLORS.late];

// The family's part with its members in it, and yours, each against its amount.
function FamilyAndYou({ data, plan }: { data: MoneyData; plan: MonthPlan }) {
  const people = peopleOf(data.settings);
  const by = new Map<string, number>();
  for (const e of entriesFor(data, plan.month, FAMILY)) {
    const w = whoOf(data, e.txn ?? e);
    by.set(w, (by.get(w) ?? 0) + e.amount);
  }
  const shares: (Part & { id: string })[] = [FAMILY, ...people.filter((p) => p.id !== ME).map((p) => p.id)].map((id, i) => ({ id, label: id === FAMILY ? "Shared" : whoName(people, id), value: by.get(id) ?? 0, color: i ? SHADES[(i - 1) % SHADES.length] : COLORS.bills })).filter((x) => x.value >= 1);
  const of = ({ spent, budget }: MonthPlan["home"]) => ({ spent, budget: plan.part ? undefined : budget });
  const home = of(plan.home);
  const me = of(plan.me);
  return (
    <Card title="Family and you">
      <div className="space-y-2">
        <Side label="Family" {...home} />
        <SplitBar label="Family" parts={shares} max={home.budget} />
        {shares.some((x) => x.id !== FAMILY) && <Legend parts={shares} />}
        <Rest {...home} />
      </div>
      <div className="space-y-2">
        <Side label="You" {...me} />
        {me.budget !== undefined && <Bar value={me.spent} max={me.budget} color={me.spent > me.budget ? COLORS.late : COLORS.free} label={`You: ${rs(me.spent)} of ${rs(me.budget)}`} />}
        <Rest {...me} />
      </div>
      {plan.home.budget === undefined && plan.month === monthOf(data.today) && <TextLink href="/money/plan">Set an amount for the family</TextLink>}
    </Card>
  );
}
type Of = { spent: number; budget?: number };
const Side = ({ label, spent, budget }: Of & { label: string }) => <p className="flex justify-between gap-3 text-[15px] font-bold"><span>{label}</span><span className={`tabular-nums ${budget !== undefined && spent > budget ? "text-bf-late" : ""}`}>{rs(spent)}{budget !== undefined && ` of ${rs(budget)}`}</span></p>;
const Rest = ({ spent, budget }: Of) => (budget === undefined ? null : <p className={`text-[13px] ${spent > budget ? "text-bf-late" : "text-bf-muted"}`}>{spent > budget ? `${rs(spent - budget)} over` : `${rs(budget - spent)} left`}</p>);

// Where this month ends at its pace so far, and what that leaves of the salary.
function Pace({ data }: { data: MoneyData }) {
  const { total } = forecast(data);
  const { income } = monthFlow(data, monthOf(data.today));
  const goal = valueOf(data.settings, "goal");
  const left = income - total;
  return (
    <Card title="At this pace">
      <p className="text-[15px] text-bf-muted">
        {monthName(monthOf(data.today))} ends at about <b className="text-bf-ink">{rs(total)}</b>.
        {income > 0 && (left >= 0 ? <> You’d save <b className={!goal || left >= goal ? "text-emerald-300" : "text-bf-late"}>{rs(left)}</b>{goal ? `, and your goal is ${rs(goal)}` : ""}.</> : <> That’s <b className="text-bf-late">{rs(-left)}</b> more than your salary.</>)}
      </p>
    </Card>
  );
}
