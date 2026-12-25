"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { inflationOf, slabTax } from "@/lib/money/moneyNow";
import { archiveHolding, deleteHolding, setFdEnding, unarchiveHolding } from "@/lib/money/savings";
import { TDS_LIMIT, afterTax, fdReport, holdingHistory, monthOf, rateHistory, realRate, renewalPrompts, tdsNote } from "@/lib/money/savingsMath";
import { AccountForm } from "../../../AccountForm";
import { MoneyShell, Sheet } from "../../../shared";
import { Big, Btn, Card, Confirm, Kicker, Muted, Switch, TextLink, Tile } from "../../../ui";
import { useMoney } from "../../../useMoney";
import { dayYear, monthYear, rs } from "../../../format";
import { EndingChoice, Pairs, RenewalAsk, nearDate, pct } from "../../parts";

const MONTHS = 6; // of the history shown at first

// One account: what it's worth, what it really earns, and for an FD its term and what happens at the end.
export default function AccountPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, reload, synced } = useMoney();
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const back = { href: "/money/accounts", label: "Accounts" };
  const h = data?.savings.holdings.find((x) => x.id === id);
  if (!data || (!h && !synced)) return <MoneyShell active="accounts" />;
  if (!h) return <MoneyShell active="accounts" title="Not here" back={back} wide={false}><Card label="No such account"><Muted>This account may have been deleted.</Muted></Card></MoneyShell>;

  const { savings, today, settings } = data;
  const month = monthOf(today);
  const tax = slabTax(settings);
  const inflation = inflationOf(settings);
  const r = fdReport(h, today, tax, inflation);
  const history = holdingHistory(h, savings.snapshots, today);
  const worth = r && !h.archivedMonth ? r.value : (history[0]?.value ?? 0);
  const rate = r ? r.rate : h.rate;
  const after = rate === undefined ? 0 : afterTax(rate, tax, h.taxFree);
  const gap = realRate(after, inflation);
  const next = savings.holdings.find((x) => x.id === h.renewedTo);
  const tds = h.fd && !h.taxFree && !r!.matured ? tdsNote(savings.holdings, h, today) : null;
  const act = (fn: () => void) => () => { fn(); reload(); };

  return (
    <MoneyShell active="accounts" title={h.name} back={back} kicker={h.archivedMonth ? `Archived after ${monthYear(h.archivedMonth)}` : undefined}>
      {next && <Muted>Renewed as <TextLink href={`/money/savings/holding/${next.id}`}>{next.name}</TextLink>. This one is kept for its history.</Muted>}
      {!h.archivedMonth && renewalPrompts([h], month).map((p) => <RenewalAsk key={p.date} prompt={p} onDone={reload} />)}
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Card label="Worth today">
            <Kicker>{h.archivedMonth ? "Last worth" : "Worth today"}</Kicker>
            <Big>{rs(worth)}</Big>
            {h.fd ? <Muted>Put in {rs(h.fd.deposit)} on {dayYear(h.fd.start)}</Muted> : !h.archivedMonth && <Btn wide href={h.spend === "bank" ? "/money/balance" : "/money/savings/update"}>{h.spend === "bank" ? "Type your bank balance" : "Record this month"}</Btn>}
          </Card>
          {rate !== undefined && !r?.matured && (
            <Card title="Is it beating inflation?">
              <div className="grid grid-cols-3 gap-2">
                <Tile label="Rate" value={pct(rate)} />
                <Tile label={h.taxFree ? "Tax-free" : "After tax"} value={pct(after)} tone="gold" />
                <Tile label="Inflation" value={pct(inflation)} />
              </div>
              <Muted>{gap <= -0.5 ? "No. After tax and rising prices, this money slowly loses value." : gap < 0 ? "Just under. After tax and rising prices, it’s about standing still." : gap < 0.5 ? "Just about. After tax and rising prices, it’s standing still." : `Yes, by ${pct(gap)} a year after tax.`}</Muted>
            </Card>
          )}
          {r && h.fd && (
            <Card title={r.matured ? "This FD has ended" : "This term"}>
              <Pairs rows={[
                ...(r.matured ? [] : ([["Interest a year", rs(r.interestYear)], ...(h.taxFree ? [] : [["Tax on it", rs(r.tax)], ["You keep", rs(r.keep)]])] as [string, string][])),
                ...(r.end ? ([[`On ${nearDate(r.end.date, today)}${h.taxFree ? "" : ", before tax"}`, rs(r.end.before)], ...(h.taxFree ? [] : [["After tax", rs(r.end.after)]])] as [string, string][]) : []),
              ]} />
              {!r.end && <Muted>It has no end date, so it keeps growing.</Muted>}
              {tds && <Muted>{tds.likely ? `TDS likely: ${tds.bank} pays you about ${rs(tds.annual)} a year, over ₹${TDS_LIMIT.toLocaleString("en-IN")}. It’s an advance on the same tax, not extra.` : `No TDS expected: this bank pays you under ₹${TDS_LIMIT.toLocaleString("en-IN")} a year.`}</Muted>}
            </Card>
          )}
          {h.fd && r?.end && !h.archivedMonth && (
            <Card title={r.matured ? "What now?" : "When it ends"}>
              {!h.fd.autoRenew && !(h.useAtEnd && !r.matured) && <EndingChoice h={h} data={data} open={false} onDone={reload} onRenewed={(to) => router.push(`/money/savings/holding/${to}`)} />}
              {h.useAtEnd && !r.matured && <Muted>You’ll use the money: about {rs(r.end.before)} on {nearDate(r.end.date, today)}.</Muted>}
              {!r.matured && <Switch label="Renew by itself" on={h.fd.autoRenew} onChange={(on) => { setFdEnding(h.id, on ? "renew" : "use"); reload(); }} />}
            </Card>
          )}
        </div>
        <div className="space-y-4 lg:space-y-5">
          {h.fd && <Card title="Rate history"><Pairs rows={rateHistory(h.fd, today).map((x) => [`${dayYear(x.date)}, ${x.label}`, `${x.rate}%${x.pending ? " (not confirmed)" : ""}`])} /></Card>}
          <Card title="Month by month" right={<TextLink href="/money/savings/history?each=1">Edit</TextLink>}>
            {history.length ? <Pairs rows={(all ? history : history.slice(0, MONTHS)).map((x) => [monthYear(x.month), rs(x.value)])} /> : <Muted>Nothing recorded yet.</Muted>}
            {history.length > MONTHS && <Btn wide onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${history.length} months`}</Btn>}
          </Card>
          <div className="grid gap-2">
            <Btn wide onClick={() => setEditing(true)}>Edit</Btn>
            {!next && (h.archivedMonth ? <Btn wide onClick={act(() => unarchiveHolding(h.id))}>Bring it back</Btn> : <Btn wide onClick={act(() => archiveHolding(h.id))}>Archive</Btn>)}
            <Confirm question={`Delete ${h.name} and all its recorded values? This can’t be undone. Archiving keeps them.`} yes="Delete it" onYes={() => { deleteHolding(h.id); router.push("/money/accounts"); }}>Delete</Confirm>
          </div>
        </div>
      </div>
      {editing && <Sheet title={`Edit ${h.name}`} onClose={() => setEditing(false)}><AccountForm holding={h} categories={savings.categories} today={today} onSaved={() => { setEditing(false); reload(); }} /></Sheet>}
    </MoneyShell>
  );
}
