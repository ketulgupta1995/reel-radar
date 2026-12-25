"use client";

import { monthOf, valueOf } from "@/lib/money/money";
import { forecast, monthFlow, monthGaps, type MoneyData, type MonthFlow } from "@/lib/money/moneyNow";
import { categoriesOf, monthPlan, type MonthPlan } from "@/lib/money/moneyPlan";
import { whatChanged } from "@/lib/money/moneySpend";
import { shiftMonth } from "@/lib/money/savingsMath";
import { AddButton } from "../AddPayment";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell } from "../shared";
import { Bar, Big, Btn, COLORS, Card, Kicker, LOOK, Muted, Row, Rows, SplitBar, TextLink } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { dayMonth, listed, rs } from "../format";
import { categoryName } from "../words";
import { CategoryBars, DayChart, Incomplete, Summary, nameIn, usualIn, useMonthInAddress } from "./parts";

// Spending: a month's total and what is left of it, for the family home and for you, which days cost most, and what changed.
export default function MonthPage() {
  const { data } = useMoney();
  const laptop = useLaptop();
  const [picked, setPicked] = useMonthInAddress();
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
  const name = nameIn(month, now);
  const count = data.txns.filter((t) => monthOf(t.date) === month).length;
  const arrow = (to: string, icon: "back" | "next", label: string) => (
    <button type="button" onClick={() => go(to)} disabled={to > now} aria-label={label} className={`${LOOK.plain} w-11 !px-0 disabled:opacity-30 lg:h-12`}>
      <MoneyIcon name={icon} size={18} />
    </button>
  );
  const all = `/money/month/all${past ? `?month=${month}` : ""}`;
  const payments = <Btn wide href={`/money/payments?month=${month}`}>See {count === 1 ? "the 1 payment" : `all ${count} payments`}</Btn>;

  return (
    <MoneyShell
      active="month"
      title={name}
      kicker={past ? "Finished" : data.today.endsWith("-01") ? dayMonth(data.today) : `1 to ${dayMonth(data.today)}`}
      right={<>{arrow(shiftMonth(month, -1), "back", "Month before")}{arrow(shiftMonth(month, 1), "next", "Month after")}<Btn href="/money/import"><MoneyIcon name="import" size={18} /> Import</Btn><AddButton /></>}
    >
      {past && <Incomplete data={data} month={month} />}
      {!count && !plan.spent ? (
        <Card label="Nothing recorded"><Muted>Nothing is recorded for {name}. Import that month’s Google Pay or Paytm statement to fill it in.</Muted><Btn href="/money/import">Import a statement</Btn></Card>
      ) : (
        <>
          {past && <Summary data={data} month={month} />}
          <Spent data={data} plan={plan} laptop={laptop} />
          <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
            <ByCategory data={data} plan={plan} side="home" title="Family home" all={all} />
            <ByCategory data={data} plan={plan} side="me" title="You" all={all} />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-5">
            <DayChart data={data} month={month} title={laptop ? "Everyday spending, day by day" : "Everyday spending"} />
            <Card title="What changed" right={<TextLink href={all}>{laptop ? "Limits and people" : "All categories"}</TextLink>}>
              <Changed data={data} month={month} laptop={laptop} />
              {laptop && <><CategoryBars data={data} flow={flow} /><Heading data={data} flow={flow} />{payments}</>}
            </Card>
          </div>
          {!laptop && <><Heading data={data} flow={flow} />{payments}</>}
        </>
      )}
    </MoneyShell>
  );
}

const SIDES = [
  { id: "home", label: "Family home", color: COLORS.bills },
  { id: "me", label: "You", color: COLORS.free },
] as const;

// What is spent and what is left, and the same for the family home and for you.
function Spent({ data, plan, laptop }: { data: MoneyData; plan: MonthPlan; laptop: boolean }) {
  const past = plan.month < monthOf(data.today);
  const { budget, left, goal } = plan;
  const none = plan.notRecorded;
  const top = Math.max(plan.home.spent, plan.me.spent, none, 1);
  return (
    <>
      <Card label="Spent">
        <Kicker>{!past ? "Spent so far" : monthGaps(data, plan.month).length ? "Spent, as far as recorded" : "Spent"}</Kicker>
        <div className="lg:[&>div]:text-6xl"><Big>{rs(plan.spent)}</Big></div>
        <SplitBar
          label="Spent"
          parts={[...SIDES.map((x) => ({ label: x.label, value: plan[x.id].spent, color: x.color })), { label: "Not recorded", value: none, color: COLORS.grey }, { label: "Bills to come", value: plan.toCome, color: COLORS.family }, { label: "Left", value: Math.max(0, left ?? 0), color: "bg-bf-s2" }]}
        />
        {left !== null && (
          <p className="text-[15px] text-bf-muted">
            {left >= 0 ? <><b className="text-gold">{rs(left)} left</b> {past ? "" : "if you want to save"} {past ? `of ${rs(budget!)}` : goal ? rs(goal) : `within ${rs(budget!)}`}.</> : <><b className="text-bf-late">{rs(-left)} over</b> the {rs(budget!)} this month could spend.</>}
            {plan.toCome > 0 && ` ${rs(plan.toCome)} of bills still to come ${left >= 0 ? "is" : "is counted"} ${left >= 0 ? "already taken off" : "in"}.`}
          </p>
        )}
      </Card>
      <Card label="Who it was for">
        <ul className={laptop ? `grid gap-8 ${none > 0 ? "grid-cols-3" : "grid-cols-2"}` : "space-y-4"}>
          {SIDES.map(({ id, label, color }) => {
            const { spent } = plan[id];
            const most = plan.part ? undefined : plan[id].budget;
            const rest = most === undefined ? null : most - spent;
            return <Side key={id} color={color} label={label} spent={spent} max={most ?? top} sub={rest === null ? "" : rest < 0 ? `${rs(-rest)} over ${rs(most!)}` : `${rs(rest)} left of ${rs(most!)}`} late={rest !== null && rest < 0} />;
          })}
          {none > 0 && <Side color={COLORS.grey} label="Not recorded" spent={none} max={top} sub="Left the bank, no details" />}
        </ul>
        {plan.home.budget === undefined && !past && <TextLink href="/money/settings">Set an amount for the family home</TextLink>}
      </Card>
    </>
  );
}
const Side = ({ label, spent, max, color, sub, late = false }: { label: string; spent: number; max: number; color: string; sub: string; late?: boolean }) => (
  <li className="space-y-2">
    <div className="flex justify-between gap-3 text-[15px]"><b>{label}</b><b className="tabular-nums">{rs(spent)}</b></div>
    <Bar value={spent} max={max} color={late ? COLORS.late : color} label={`${label}: ${rs(spent)}`} />
    {sub && <div className={`text-[13px] ${late ? "text-bf-late" : "text-bf-muted"}`}>{sub}</div>}
  </li>
);

// One side by category, with who got it.
function ByCategory({ data, plan, side, title, all }: { data: MoneyData; plan: MonthPlan; side: "home" | "me"; title: string; all: string }) {
  const rows = categoriesOf(data, plan, side).filter((r) => r.amount >= 1);
  if (!rows.length) return null;
  return (
    <Card title={title} right={<TextLink href={all} label={`See all of ${title}`}>See all</TextLink>}>
      <Rows>{rows.slice(0, 4).map((r) => <Row key={r.id} icon={r.id} title={categoryName(r.id)} sub={r.payees.length > 2 ? `${r.count} payments` : listed(r.payees)} value={rs(r.amount)} href={`/money/month/${r.id}?month=${plan.month}`} />)}</Rows>
    </Card>
  );
}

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

// The categories that are clearly up or down on usual; a laptop says it in a sentence over the bars.
function Changed({ data, month, laptop }: { data: MoneyData; month: string; laptop: boolean }) {
  const usual = usualIn(data, month);
  if (!usual) return laptop ? null : <Muted>After one complete month, this says what is different from usual.</Muted>;
  const list = whatChanged(data, month);
  if (!list.length) return <Muted>Every category is about the same as usual.</Muted>;
  if (laptop) {
    const [c] = list;
    return <p className="text-[15px] text-bf-muted"><b className="text-bf-ink">{categoryName(c.id)} is {c.diff > 0 ? "up" : "down"} {rs(Math.abs(c.diff))}.</b> {c.why && `${c.why}. `}{list.length === 1 ? "The others are about the same." : `${list.length - 1} more differ${list.length === 2 ? "s" : ""} from usual.`}</p>;
  }
  return <Rows>{list.slice(0, 3).map((c) => <Row key={c.id} icon={c.id} title={categoryName(c.id)} sub={c.why || `Usually ${rs(c.usual)}`} value={`${c.diff > 0 ? "+" : "−"}${rs(Math.abs(c.diff))}`} tone={c.diff > 0 ? "late" : "good"} href={`/money/month/${c.id}?month=${month}`} />)}</Rows>;
}
