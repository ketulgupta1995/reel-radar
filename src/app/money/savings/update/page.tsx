"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { valueOf } from "@/lib/money/money";
import { savingAccounts, spendAccount } from "@/lib/money/moneyNow";
import { saveMonth } from "@/lib/money/moneyActions";
import { heldBefore } from "@/lib/money/moneyPlan";
import type { Holding } from "@/lib/money/savings";
import { categoryOf, holdingValue, monthOf, renewalPrompts, shiftMonth } from "@/lib/money/savingsMath";
import { MoneyShell } from "../../shared";
import { Btn, Card, Field, Muted } from "../../ui";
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
  const [put, setPut] = useState<Record<string, string>>({}); // how much of an account's change you put in or took out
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

  // Nothing to compare with the first time an account gets an amount.
  const change = (h: Holding) => (heldBefore(data, h.id) <= 0 ? 0 : (value(h) ?? before(h)) - before(h));
  // What a bank account gained or lost went from or to another of yours; with anything that has a price, only you know.
  const saidBefore = (h: Holding) => valueOf(data.settings, `moved:${h.id}:${month}`);
  const putText = (h: Holding) => {
    if (put[h.id] !== undefined) return put[h.id];
    const said = typed[h.id] === undefined ? saidBefore(h) : undefined;
    if (said !== undefined) return formatAmount(Math.abs(said));
    return categoryOf(h, savings.categories) === "bank" ? formatAmount(Math.abs(change(h))) : "";
  };

  const save = () => {
    const bad = toType.find((h) => value(h) === null || (Math.abs(change(h)) >= 1 && putText(h).trim() && parseAmount(putText(h)) === null));
    if (bad) return setError(`${bad.name}: type an amount, like 3,90,000.`);
    // An account whose answer was emptied, or which no longer changed, loses what it said before (0).
    const moved = Object.fromEntries(toType.filter((h) => (Math.abs(change(h)) >= 1 && putText(h).trim()) || saidBefore(h) !== undefined).map((h) => [h.id, Math.abs(change(h)) >= 1 ? (parseAmount(putText(h)) ?? 0) * Math.sign(change(h)) : 0]));
    saveMonth(Object.fromEntries(toType.map((h) => [h.id, value(h)!])), moved);
    router.push("/money/savings");
  };

  return (
    <MoneyShell active="future" title={`${monthName(month)}’s amounts`} kicker={toType.length ? "Boxes start with last month’s value" : undefined} back={{ href: "/money/savings", label: "Money" }} wide={false}>
            {renewalPrompts(live, month).map((p) => <RenewalAsk key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />)}
      {groups.map(({ c, list }) => (
        <Card key={c.id} title={c.name}>
          {list.map((h) => {
            const d = change(h);
            return (
              <div key={h.id} className="space-y-2.5">
                <Amount name={h.name} sub={heldBefore(data, h.id) <= 0 ? "First time" : `${monthShort(last)} ${rs(before(h))}`} value={text(h)} changed={typed[h.id] !== undefined} bad={value(h) === null} onChange={(v) => { setTyped({ ...typed, [h.id]: v }); setError(""); }} />
                {Math.abs(d) >= 1 && (
                  <div className="rounded-2xl bg-bf-s2 p-3.5">
                    <Field label={`${h.name} is ${d > 0 ? "up" : "down"} ${rs(Math.abs(d))}. How much of that did you ${d > 0 ? "put in" : "take out"}?`} inputMode="decimal" placeholder="0" value={putText(h)} onChange={(v) => { setPut({ ...put, [h.id]: v }); setError(""); }} note={categoryOf(h, savings.categories) === "bank" ? undefined : "Leave it blank if only the price moved."} />
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      ))}
      {live.length > 0 && <Card title={fds.length || bank ? "No typing needed" : undefined} label="Total">
        {fds.length > 0 && <Fixed name={fds.length === 1 ? fds[0].name : `${fds.length} fixed deposits`} sub="Worked out for you" value={rs(fds.reduce((n, h) => n + now(h), 0))} />}
        {bank && live.includes(bank) && <Fixed name={bank.name} sub={bankTyped ? "From your statement or the balance you typed" : `No balance typed in ${monthName(month)} yet`} value={rs(now(bank))} />}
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
