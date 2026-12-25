"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { savingAccounts, spendAccount } from "@/lib/money/moneyNow";
import { saveSnapshots, type Holding } from "@/lib/money/savings";
import { categoryOf, holdingValue, monthOf, renewalPrompts, shiftMonth } from "@/lib/money/savingsMath";
import { MoneyShell } from "../../shared";
import { Btn, Card, Muted } from "../../ui";
import { useMoney } from "../../useMoney";
import { monthName, monthShort, rs } from "../../format";
import { formatAmount, parseAmount } from "../amount";
import { Amount, Fixed, Total } from "../boxes";
import { RenewalAsk } from "../parts";

// This month's values, typed in one go. FDs are worked out, and the bank's is the balance typed for "free to spend".
export default function RecordPage() {
  const { data, reload } = useMoney();
  const router = useRouter();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  if (!data) return <MoneyShell active="future" />;
  const { savings, today } = data;
  const month = monthOf(today);
  const last = shiftMonth(month, -1);
  const live = savingAccounts(data).filter((h) => !h.archivedMonth || h.archivedMonth >= month);
  const bank = spendAccount(savings, "bank");
  const now = (h: Holding) => holdingValue(h, month, savings.snapshots);
  const before = (h: Holding) => holdingValue(h, last, savings.snapshots);
  const toType = live.filter((h) => !h.fd && h.id !== bank?.id);
  const fds = live.filter((h) => h.fd);
  const text = (h: Holding) => typed[h.id] ?? formatAmount(now(h));
  const value = (h: Holding) => (toType.includes(h) ? parseAmount(text(h)) : now(h));
  const total = live.reduce((n, h) => n + (value(h) ?? 0), 0);
  const wasTotal = savingAccounts(data).reduce((n, h) => n + before(h), 0);
  const bankTyped = bank && savings.snapshots.some((s) => s.id === `${bank.id}:${month}`);
  const groups = savings.categories.map((c) => ({ c, list: toType.filter((h) => categoryOf(h, savings.categories) === c.id) })).filter((g) => g.list.length);

  const save = () => {
    const bad = toType.find((h) => value(h) === null);
    if (bad) return setError(`${bad.name}: type an amount, like 3,90,000.`);
    saveSnapshots(month, Object.fromEntries(toType.map((h) => [h.id, value(h)!])));
    router.push("/money/savings");
  };

  return (
    <MoneyShell active="future" title={`Record ${monthName(month)}`} back={{ href: "/money/savings", label: "Money" }} wide={false}>
      {toType.length > 0 && <Muted>Type what each is worth now. Boxes start with last month’s value.</Muted>}
      {renewalPrompts(live, month).map((p) => <RenewalAsk key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />)}
      {groups.map(({ c, list }) => (
        <Card key={c.id} title={c.name}>
          {list.map((h) => <Amount key={h.id} name={h.name} sub={`${monthShort(last)} ${rs(before(h))}`} value={text(h)} changed={typed[h.id] !== undefined} bad={value(h) === null} onChange={(v) => { setTyped({ ...typed, [h.id]: v }); setError(""); }} />)}
        </Card>
      ))}
      {live.length > 0 && <Card title={fds.length || bank ? "No typing needed" : undefined} label="Total">
        {fds.length > 0 && <Fixed name={fds.length === 1 ? fds[0].name : `${fds.length} fixed deposits`} sub="Worked out for you" value={rs(fds.reduce((n, h) => n + now(h), 0))} />}
        {bank && live.includes(bank) && <Fixed name={bank.name} sub={bankTyped ? "The last balance you typed" : `No balance typed in ${monthName(month)} yet`} value={rs(now(bank))} />}
        {bank && !bankTyped && <Btn wide href="/money/balance">Type your bank balance</Btn>}
        <Total value={total} change={total - wasTotal} on={monthName(last)} />
      </Card>}
      {!live.length && <Muted>There’s nothing to record yet. Add your savings in Accounts first.</Muted>}
      {error && <p role="alert" className="text-sm text-bf-late">{error}</p>}
      {toType.length > 0 && <Btn look="main" wide onClick={save}>Save {monthName(month)}</Btn>}
      <Btn wide href="/money/accounts">Add or change an account</Btn>
    </MoneyShell>
  );
}
