"use client";

import { useState } from "react";
import Link from "next/link";
import { ME, peopleOf } from "@/lib/money/money";
import { balanceOf, spendAccount, type Balance, type MoneyData } from "@/lib/money/moneyNow";
import { entriesFor } from "@/lib/money/moneySpend";
import type { Holding, SavingsCategory } from "@/lib/money/savings";
import { categoryOf, fdRate, holdingValue, monthOf, termEnd } from "@/lib/money/savingsMath";
import { AccountForm } from "../AccountForm";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { Btn, Card, LOOK, Muted, Row, Rows, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { CategorySheet } from "../savings/CategorySheet";
import { day, dayYear, monthName, monthYear, rs } from "../format";

const GROWS = new Set(["mutual-funds", "shares", "gold"]);
const groupName = (c: SavingsCategory) => (c.updatedAt === 0 && c.id === "bank" ? "Other bank accounts" : c.name);

// Everything you have, in one list: what you spend from, family, then savings by kind.
export default function AccountsPage() {
  const { data, reload } = useMoney();
  const [sheet, setSheet] = useState<"add" | "kinds" | null>(null);
  const [archived, setArchived] = useState(false);
  if (!data) return <MoneyShell active="accounts" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const bank = balanceOf(data, "bank");
  const cash = balanceOf(data, "cash");
  const account = spendAccount(savings, "bank");
  const family = peopleOf(data.settings).filter((p) => p.id !== ME);
  const spentOn = (id: string) => entriesFor(data, month, id).reduce((n, e) => n + e.amount, 0);
  const live = savings.holdings.filter((h) => !h.archivedMonth && !h.spend);
  const old = savings.holdings.filter((h) => h.archivedMonth);
  const total = (list: Holding[]) => list.reduce((n, h) => n + holdingValue(h, month, savings.snapshots), 0);
  const groups = savings.categories.map((c) => ({ c, list: live.filter((h) => categoryOf(h, savings.categories) === c.id) })).filter((g) => g.list.length);

  return (
    <MoneyShell
      active="accounts"
      title="Accounts"
      kicker="Everything in one place"
      back={TO_MORE}
      right={
        <>
          <span className="hidden lg:block"><Btn look="main" onClick={() => setSheet("add")}><MoneyIcon name="plus" size={18} /> Add an account</Btn></span>
          <Link href="/money/settings" aria-label="Settings" className={`${LOOK.plain} w-11 !px-0 lg:hidden`}><MoneyIcon name="gear" /></Link>
        </>
      }
    >
      <div className="gap-5 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid lg:[&>*]:mb-5">
        <Card title="Money you spend from" right={<b className="tabular-nums">{rs((bank?.value ?? 0) + (cash?.value ?? 0))}</b>}>
          <Rows>
            <Row icon="bank" title={account?.name ?? "Your bank account"} sub={bank ? typed(bank, data) : account ? "No balance typed in yet" : "Pick the one you spend from"} value={bank ? rs(bank.value) : "–"} href="/money/balance" />
            <Row icon="cash" title="Cash" sub={cash ? `Counted ${cash.daysOld ? day(new Date(cash.at).toLocaleDateString("en-CA")) : "today"}, less what you spent` : "Count it once, and cash payments come off it"} value={cash ? rs(cash.value) : "–"} href="/money/balance?cash=1" />
          </Rows>
          {account && <TextLink href={`/money/savings/holding/${account.id}`}>Details of {account.name}</TextLink>}
        </Card>
        <Card title="Family">
          {family.length ? (
            <Rows>{family.map((p) => <Row key={p.id} icon="family" title={p.name.split(" ")[0]} sub={`Spent on them in ${monthName(month)}`} value={rs(spentOn(p.id))} href={`/money/family#${p.id}`} />)}</Rows>
          ) : (
            <><Muted>Add the people you pay for, and each payment can say who it was for.</Muted><Btn wide href="/money/settings">Add a person</Btn></>
          )}
        </Card>
        {groups.map(({ c, list }) => (
          <Card key={c.id} title={groupName(c)} right={<b className="tabular-nums">{rs(total(list))}</b>}>
            <Rows>{list.map((h) => <Row key={h.id} icon={GROWS.has(c.id) ? "grow" : "bank"} title={h.name} sub={about(h, data)} value={rs(holdingValue(h, month, savings.snapshots))} href={`/money/savings/holding/${h.id}`} />)}</Rows>
          </Card>
        ))}
        {!groups.length && <Card title="Savings"><Muted>FDs, funds, PPF, gold: add each once, and Money shows them together.</Muted></Card>}
        {archived && old.length > 0 && (
          <Card title="Archived">
            <Rows>{old.map((h) => <Row key={h.id} icon="bank" title={h.name} sub={`Until ${monthYear(h.archivedMonth!)}${h.renewedTo ? ", then renewed" : ""}`} href={`/money/savings/holding/${h.id}`} />)}</Rows>
          </Card>
        )}
      </div>
      <div className="grid gap-2 lg:max-w-xl lg:grid-cols-2">
        <span className="contents lg:hidden"><Btn look="main" wide onClick={() => setSheet("add")}><MoneyIcon name="plus" size={18} /> Add an account</Btn></span>
        {old.length > 0 && <Btn wide onClick={() => setArchived(!archived)}>{archived ? "Hide archived" : `${old.length} archived account${old.length === 1 ? "" : "s"}`}</Btn>}
        <Btn wide onClick={() => setSheet("kinds")}>Change the kinds</Btn>
      </div>
      {sheet === "add" && <Sheet title="Add an account" onClose={() => setSheet(null)}><AccountForm categories={savings.categories} today={today} onSaved={() => { setSheet(null); reload(); }} /></Sheet>}
      {sheet === "kinds" && <CategorySheet categories={savings.categories} holdings={savings.holdings} onClose={() => setSheet(null)} onChanged={reload} />}
    </MoneyShell>
  );
}

const typed = (b: Balance, data: MoneyData) => `Typed in ${b.daysOld === 0 ? "today" : b.daysOld === 1 ? "yesterday" : `on ${day(new Date(b.at).toLocaleDateString("en-CA"))}`}${Math.round(b.value) !== Math.round(b.typed) ? ", and what’s recorded since" : ""}${b.daysOld > 7 && data.today ? ". Getting old" : ""}`;

function about(h: Holding, { savings, today }: MoneyData): string {
  if (h.fd) {
    const end = termEnd(h.fd, today, 0);
    return [`${fdRate(h.fd, today)}%`, end ? `${h.fd.autoRenew ? "renews" : end.date <= today ? "ended" : "ends"} ${end.date.slice(0, 4) === today.slice(0, 4) ? day(end.date) : dayYear(end.date)}` : "no end date"].join(", ");
  }
  const last = savings.snapshots.filter((s) => s.holdingId === h.id && s.month <= monthOf(today)).sort((a, b) => b.month.localeCompare(a.month))[0];
  const when = !last ? "No value yet" : last.month === monthOf(today) ? "Recorded this month" : `Last recorded in ${monthName(last.month)}`;
  return h.rate === undefined ? when : `${h.rate}%${h.taxFree ? ", tax-free" : ""}, ${when.toLowerCase().replace(/ in (\w)/, (_, c: string) => ` in ${c.toUpperCase()}`)}`;
}
