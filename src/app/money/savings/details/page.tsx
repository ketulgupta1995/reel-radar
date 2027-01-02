"use client";

import { inflationOf, savingAccounts, slabTax } from "@/lib/money/moneyNow";
import { liquidity, placesOf, type Place } from "@/lib/money/savingsAnalytics";
import { changeByAmount, fyInterest, growthTable, monthOf, rateBars, realRate, taxDue, tdsEstimate } from "@/lib/money/savingsMath";
import { MoneyShell } from "../../shared";
import { Bar, Btn, COLORS, Card, Muted, Row, Rows } from "../../ui";
import { useLaptop, useMoney } from "../../useMoney";
import { listed, monthName, rs } from "../../format";
import { Pairs, pct, plus } from "../parts";

const share = (n: number) => `${Math.round(n * 100)}%`;
const covered: Record<Place["cover"], (p: Place) => string> = {
  covered: (p) => (p.spare < 100000 ? `Covered, ${rs(p.spare)} to spare` : "Covered"),
  over: (p) => `${rs(p.spare)} over the cover`,
  government: () => "Government backed",
  none: () => "Not a bank deposit",
};
const coverTone = { covered: "text-emerald-300", over: "text-bf-late", government: "text-bf-muted", none: "text-bf-muted" };
const SOON = { now: { name: "Now", color: COLORS.kept }, days: { name: "In a few days", color: COLORS.bills }, locked: { name: "Locked", color: COLORS.grey } };

// Banks, tax and growth: the numbers behind Your money.
export default function DetailsPage() {
  const { data } = useMoney();
  const laptop = useLaptop();
  if (!data) return <MoneyShell active="future" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const accounts = savingAccounts(data);
  const moved = changeByAmount(growthTable(accounts, savings.snapshots, savings.categories, today, 2));
  const places = placesOf(accounts, savings.snapshots, savings.categories, month);
  const tax = slabTax(data.settings);
  const inflation = inflationOf(data.settings);
  const bars = rateBars(accounts, today, tax);
  const ahead = bars.filter((b) => realRate(b.after, inflation) >= 0.5).map((b) => b.name);
  const soon = liquidity(accounts, savings.snapshots, savings.categories, month);
  const total = soon.reduce((n, b) => n + b.value, 0);
  const fy = fyInterest(accounts, savings.snapshots, today);
  const cut = tdsEstimate(fy).total;
  const head = "border-b border-bf-line/60 px-2 pb-2 text-[13px] font-semibold text-bf-muted";
  const cell = "border-b border-bf-line/60 px-2 py-3";

  return (
    <MoneyShell active="future" title="Banks and tax" kicker="Where it’s kept, and what it earns" back={{ href: "/money/savings", label: "Money" }} right={<span className="hidden lg:block"><Btn href="/money/savings/history">Past months</Btn></span>}>
      {!accounts.length && <Card label="Nothing yet"><Muted>Add your savings in Accounts, and this shows where they are and what they earn.</Muted><Btn href="/money/accounts">Open Accounts</Btn></Card>}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-3.5 lg:space-y-5">
          {places.length > 0 && (
            <Card title="Where it’s kept">
              {laptop ? (
                <table className="w-full text-[15px] tabular-nums">
                  <thead><tr><th scope="col" className={`${head} text-left`}>Bank</th><th scope="col" className={`${head} text-right`}>You have</th><th scope="col" className={`${head} text-right`}>Share</th><th scope="col" className={`${head} text-left`}>₹5 lakh cover</th></tr></thead>
                  <tbody>{places.map((p) => <tr key={p.name + p.cover}><th scope="row" className={`${cell} text-left`}>{p.name}</th><td className={`${cell} text-right font-bold`}>{rs(p.value)}</td><td className={`${cell} text-right text-bf-muted`}>{share(p.share)}</td><td className={`${cell} font-semibold ${coverTone[p.cover]}`}>{covered[p.cover](p)}</td></tr>)}</tbody>
                </table>
              ) : (
                <Rows>{places.map((p) => <Row key={p.name + p.cover} icon={p.cover === "none" ? "grow" : "bank"} title={p.name} sub={<>{share(p.share)}, <span className={p.cover === "over" ? "text-bf-late" : ""}>{p.cover === "covered" ? "inside the ₹5 lakh cover" : covered[p.cover](p).replace(/^[GN]/, (c) => c.toLowerCase())}</span></>} value={rs(p.value)} />)}</Rows>
              )}
              {places.some((p) => p.cover === "over") && <Muted>If a bank fails, up to ₹5 lakh of what you have there is insured.</Muted>}
            </Card>
          )}
          {bars.length > 0 && (
            <Card title="What it really earns" right={!laptop && <span className="text-[13px] text-bf-muted">after tax</span>}>
              {laptop ? (
                <table className="w-full text-[15px] tabular-nums">
                  <thead><tr><th scope="col" className={`${head} text-left`}>Account</th><th scope="col" className={`${head} text-right`}>Rate</th><th scope="col" className={`${head} text-right`}>After tax</th><th scope="col" className={`${head} text-right`}>vs {inflation}% inflation</th></tr></thead>
                  <tbody>{bars.map((b) => { const d = realRate(b.after, inflation); return <tr key={b.id}><th scope="row" className={`${cell} text-left`}>{b.name}</th><td className={`${cell} text-right text-bf-muted`}>{pct(b.rate)}</td><td className={`${cell} text-right font-bold`}>{pct(b.after)}</td><td className={`${cell} text-right font-bold ${Math.abs(d) < 0.05 ? "text-bf-muted" : d > 0 ? "text-emerald-300" : "text-bf-late"}`}>{Math.abs(d) < 0.05 ? "even" : `${d > 0 ? "+" : ""}${pct(d)}`}</td></tr>; })}</tbody>
                </table>
              ) : (
                <Pairs rows={bars.map((b) => [b.name, pct(b.after)])} />
              )}
              <Muted>Inflation is {inflation}%. {ahead.length === 0 ? "None is clearly ahead of it." : ahead.length === bars.length ? "All of them are ahead of it." : ahead.length <= 3 ? `Only ${listed(ahead)} ${ahead.length === 1 ? "is" : "are"} clearly ahead of it.` : `${ahead.length} of ${bars.length} are clearly ahead of it.`}</Muted>
            </Card>
          )}
        </div>
        <div className="space-y-3.5 lg:space-y-5">
          {moved && (
            <Card title={`What moved in ${monthName(month)}`} right={<b className={`text-[13px] tabular-nums ${moved.total < 0 ? "text-bf-late" : "text-emerald-300"}`}>{plus(moved.total)}</b>}>
              {moved.rows.some((r) => Math.abs(r.amount) >= 1) ? <Pairs rows={moved.rows.filter((r) => Math.abs(r.amount) >= 1).map((r) => [r.name, plus(r.amount), r.amount < 0 ? "text-bf-late" : ""])} /> : <Muted>Nothing yet. Record {monthName(month)} to see it.</Muted>}
            </Card>
          )}
          {total > 0 && (
            <Card title="How soon you can use it">
              {soon.map((b) => (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex justify-between text-sm"><b>{SOON[b.id].name}</b><span className="tabular-nums text-bf-muted">{rs(b.value)}</span></div>
                  <Bar value={b.value} max={total} color={SOON[b.id].color} label={`${SOON[b.id].name}: ${rs(b.value)}`} />
                </div>
              ))}
            </Card>
          )}
          {accounts.length > 0 && (
            <Card title="Tax on interest" right={<span className="text-[13px] text-bf-muted">this tax year</span>}>
              <Pairs rows={[["Interest since April", rs(fy.total)], [`Tax at ${+(tax * 100).toFixed(1)}%`, rs(fy.total * tax)], ["Already cut by banks (TDS), about", rs(cut)], ["Still to pay", rs(taxDue(fy, tax))]]} />
            </Card>
          )}
          <span className="block lg:hidden"><Btn wide href="/money/savings/history">Past months</Btn></span>
        </div>
      </div>
    </MoneyShell>
  );
}
