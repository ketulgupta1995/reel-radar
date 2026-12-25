"use client";

import { monthOf, valueOf } from "@/lib/money";
import { forecast, monthFlow, monthGaps, type MoneyData, type MonthFlow } from "@/lib/moneyNow";
import { limitLeft, limitSpan, spendIn, whatChanged } from "@/lib/moneySpend";
import { daysInMonth, shiftMonth } from "@/lib/savingsMath";
import { AddButton } from "../AddPayment";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell } from "../shared";
import { Big, Btn, COLORS, Card, Kicker, LOOK, Muted, Row, Rows, SplitBar, TextLink } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { rs } from "../format";
import { categoryName } from "../words";
import { CategoryBars, DayChart, Incomplete, Summary, nameIn, usualIn, useMonthInAddress } from "./parts";

// A month: what is spent and what is left, which days cost most, and what is different from usual.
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
      kicker={past ? "Finished" : `${Number(data.today.slice(8))} of ${daysInMonth(month)} days`}
      right={<>{arrow(shiftMonth(month, -1), "back", "Month before")}{arrow(shiftMonth(month, 1), "next", "Month after")}<AddButton /></>}
    >
      {past && <Incomplete data={data} month={month} />}
      {!count && !flow.spent ? (
        <Card label="Nothing recorded"><Muted>Nothing is recorded for {name}. Import that month’s Google Pay or Paytm statement to fill it in.</Muted><Btn href="/money/import">Import a statement</Btn></Card>
      ) : (
        <>
          {past && <Summary data={data} month={month} />}
          <Spent data={data} flow={flow} laptop={laptop} />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-5">
            <DayChart data={data} month={month} title={laptop ? "Everyday spending, day by day" : "Everyday spending"} />
            <Card title="What changed" right={<TextLink href={all}>{laptop ? "Limits and people" : "All categories"}</TextLink>}>
              <Changed data={data} month={month} laptop={laptop} />
              {laptop && <><CategoryBars data={data} flow={flow} /><Heading data={data} flow={flow} />{payments}</>}
            </Card>
          </div>
          {!laptop && payments}
        </>
      )}
    </MoneyShell>
  );
}

function Spent({ data, flow, laptop }: { data: MoneyData; flow: MonthFlow; laptop: boolean }) {
  const { month } = flow;
  const past = month < monthOf(data.today);
  const parts = [["Everyday", flow.daily, COLORS.free], ["Bills", flow.bills, COLORS.bills], ["One-offs", flow.oneOffs, COLORS.family]] as const;
  const limit = valueOf(data.settings, "limit:total");
  const span = limitSpan(data, month);
  const left = !limit ? null : past ? limit - spendIn(data, span.from, span.until).total : limitLeft(data)!.left;
  return (
    <Card label="Spent">
      <div className="grid gap-3.5 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-10 lg:p-2.5">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <div>
            <Kicker>{!past ? "Spent so far" : monthGaps(data, month).length ? "Spent, as far as recorded" : "Spent"}</Kicker>
            <div className="mt-1.5 lg:[&>div]:text-6xl"><Big>{rs(flow.spent)}</Big></div>
          </div>
          {!laptop && left !== null && <Left left={left} past={past} />}
        </div>
        <div className="space-y-3">
          <SplitBar parts={parts.map(([label, value, color]) => ({ label, value, color }))} label="Spent" />
          <dl className="space-y-1.5 text-sm lg:flex lg:flex-wrap lg:gap-x-8 lg:space-y-0">
            {parts.filter(([, v]) => v).map(([label, v, color]) => (
              <div key={label} className="flex items-center gap-2.5"><span aria-hidden className={`h-2.5 w-2.5 rounded ${color}`} /><dt className="flex-1 text-bf-muted">{label}</dt><dd className="font-extrabold tabular-nums">{rs(v)}</dd></div>
            ))}
          </dl>
        </div>
        {laptop && left !== null && <Left left={left} past={past} />}
        {!laptop && <Heading data={data} flow={flow} />}
      </div>
    </Card>
  );
}
const Left = ({ left, past }: { left: number; past: boolean }) => (
  <div className="text-right"><div className="text-sm text-bf-muted">{left < 0 ? "Over your limit" : past ? "Under your limit" : "Limit left"}</div><div className={`text-xl font-black tabular-nums [font-stretch:112%] lg:text-3xl ${left < 0 ? "text-bf-late" : "text-gold"}`}>{rs(Math.abs(left))}</div></div>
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
