"use client";

import { useState } from "react";
import { keepEach, keptRows, keptTotal, savingAccounts, type MoneyData } from "@/lib/money/moneyNow";
import { heldGroups, type HeldGroup, type HeldRow } from "@/lib/money/moneyWealth";
import { categoryOf, fdMatured, fdRate, holdingValue, monthOf, renewalPrompts, termEnd } from "@/lib/money/savingsMath";
import type { BigExpense } from "@/lib/money/savings";
import { AccountForm } from "../AccountForm";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet } from "../shared";
import { Btn, COLORS, Card, LineLink, Muted, Row, Rows, SplitBar, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { listed, monthName, monthShort, rs, short } from "../format";
import { ExpenseForm } from "./ExpenseForm";
import { BigRow, EndingChoice, RenewalAsk, nearDate } from "./parts";

const DECIDE_DAYS = 100; // how long before an FD ends to ask about it
const GROUPS = {
  ready: { title: "Ready to use", color: COLORS.kept },
  safe: { title: "Safe, earning interest", color: COLORS.bills },
  locked: { title: "Locked", color: COLORS.grey },
} as const;

// Your money: everything you have, by when you could use it, and the big expenses ahead.
export default function YourMoneyPage() {
  const { data, reload } = useMoney();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<BigExpense | null>(null);
  if (!data) return <MoneyShell active="future" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const accounts = savingAccounts(data);
  const live = accounts.filter((h) => !h.archivedMonth);
  const groups = heldGroups(data);
  const total = groups.reduce((s, g) => s + g.value, 0);
  const of = (id: HeldGroup["id"]) => groups.find((g) => g.id === id)?.value ?? 0;
  const places = new Set(groups.flatMap((g) => g.rows.map((r) => r.holding.id))).size;
  const usable = of("ready") + of("safe");
  const unrecorded = live.filter((h) => !h.fd && holdingValue(h, month, savings.snapshots) <= 0 && !savings.snapshots.some((s) => s.holdingId === h.id));
  const rows = keptRows(data);
  const soon = new Date(Date.parse(today) + DECIDE_DAYS * 86400000).toISOString().slice(0, 10);
  const ending = accounts.filter((h) => {
    if (!h.fd || h.fd.autoRenew || h.archivedMonth || h.renewedTo) return false;
    const end = termEnd(h.fd, today, 0);
    return !!end && (fdMatured(h.fd, today) || (!h.useAtEnd && end.date <= soon));
  });

  const head = (body?: React.ReactNode) => (
    <MoneyShell active="future" title="Your money" kicker={places ? `${short(total)} in ${places} place${places === 1 ? "" : "s"}` : undefined} right={accounts.length > 0 && <><Btn href="/money/savings/update">Record {monthShort(month)}</Btn><Btn onClick={() => setAdding(true)}><MoneyIcon name="plus" size={18} /> Account</Btn></>}>
      {body}
      {adding && <Sheet title="Add an account" onClose={() => setAdding(false)}><AccountForm categories={savings.categories} today={today} onSaved={() => { setAdding(false); reload(); }} /></Sheet>}
      {editing && <Sheet title={editing.name} onClose={() => setEditing(null)}><ExpenseForm data={data} expense={editing} onSaved={() => { setEditing(null); reload(); }} /></Sheet>}
    </MoneyShell>
  );
  const bigCard = (
    <Card title="Big expenses ahead" right={<TextLink href="/money/savings/expenses">Open</TextLink>}>
      {rows.length ? (
        <>
          <Muted>{rs(keptTotal(data))} kept so far. Keep {rs(keepEach(data))} a month and each is ready on time.</Muted>
          <ul className="space-y-4">{rows.slice(0, 5).map((e) => <BigRow key={e.id} e={e} today={today} onEdit={() => setEditing(savings.expenses.find((x) => x.id === e.id)!)} />)}</ul>
        </>
      ) : (
        <Muted>Insurance, a trip, a new phone: add them, and a little is kept for each from every salary.</Muted>
      )}
    </Card>
  );
  if (!accounts.length)
    return head(
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <Card title="Add what you have"><Muted>Bank accounts, FDs, funds, PPF, gold: add each once. FDs are worked out for you; the rest you type once a month. Then this shows what you could use and what is locked.</Muted><Btn look="main" wide onClick={() => setAdding(true)}><MoneyIcon name="plus" size={18} /> Add an account</Btn></Card>
        {bigCard}
      </div>
    );

  return head(
    <>
      {renewalPrompts(accounts, month).map((p) => <RenewalAsk key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />)}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          {groups.length > 0 && (
            <Card label="What you could use">
              <SplitBar label="What you could use" parts={groups.map((g) => ({ label: GROUPS[g.id].title, value: g.value, color: GROUPS[g.id].color }))} />
              <p className="text-[15px] text-bf-muted">
                {usable > 0 && <><b className="text-bf-ink">{short(usable)}</b> could be used within days.{of("locked") > 0 && " "}</>}
                {of("locked") > 0 && <><b className="text-bf-ink">{short(of("locked"))}</b> is locked until you’re older.</>}
              </p>
            </Card>
          )}
          {groups.map((g) => (
            <Card key={g.id} title={GROUPS[g.id].title} right={<b className="tabular-nums">{short(g.value)}</b>}>
              <Rows>{g.rows.map((r) => <Row key={r.id} dot={GROUPS[g.id].color} title={r.holding.name} sub={about(r, data, total)} value={short(r.value)} href={`/money/savings/holding/${r.holding.id}`} />)}</Rows>
            </Card>
          ))}
          {unrecorded.length > 0 && <Card label="No amount yet" tone="gold"><Muted>{listed(unrecorded.map((h) => h.name))} {unrecorded.length === 1 ? "has" : "have"} no amount yet, so {unrecorded.length === 1 ? "it isn’t" : "they aren’t"} counted.</Muted><Btn href="/money/savings/update">Record {monthName(month)}</Btn></Card>}
          {ending.length > 0 && <Card title={ending.length === 1 ? "A decision coming up" : "Decisions coming up"}>{ending.map((h) => <EndingChoice key={h.id} h={h} data={data} onDone={reload} />)}</Card>}
        </div>
        <div className="space-y-4 lg:space-y-5">
          {bigCard}
          <LineLink href="/money/savings/history" icon="calendar" title="Past months" />
          <LineLink href="/money/savings/details" icon="bank" title="Banks, tax and growth in detail" />
        </div>
      </div>
    </>
  );
}

// The line under an account: why it's in its group, or what it did since last month.
function about({ holding: h, part, value, was }: HeldRow, { savings, today }: MoneyData, total: number): string {
  if (part === "everyday") return "For bills and spending";
  if (part === "sweep") return "Sweep-in FD. Not counted as spending money";
  const kind = categoryOf(h, savings.categories);
  if (h.fd) {
    if (fdMatured(h.fd, today)) return "Ended: renew it or use it";
    const end = termEnd(h.fd, today, 0);
    return `FD at ${fdRate(h.fd, today)}%${end ? `, ends ${nearDate(end.date, today)}` : ""}`;
  }
  if (h.spend === "bank") return "For bills and spending";
  if (/\bnps\b/i.test(h.name)) return "Mostly until you’re 60";
  if (/\bppf\b/i.test(h.name)) return "Until its term ends";
  if (kind === "bank") return "Savings account";
  const d = value - was;
  const moved = was > 0 && Math.abs(d) >= 1 ? `${d > 0 ? "up" : "down"} ${rs(Math.abs(d))} this month` : "";
  const share = total > 0 ? `${Math.round((value / total) * 100)}% of everything` : "";
  return [share, moved].filter(Boolean).join(", ");
}
