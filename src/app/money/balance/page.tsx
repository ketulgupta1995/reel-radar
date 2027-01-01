"use client";

import { useEffect, useState } from "react";
import { sameDayPayments, statementGaps, unrecorded, spendAccount, balanceOf, type MoneyData } from "@/lib/money/moneyNow";
import { explainMissing } from "@/lib/money/moneyActions";
import { updateTxn } from "@/lib/money/money";
import { removeBalance, saveHolding, setSpendAccount } from "@/lib/money/savings";
import { AddPayment } from "../AddPayment";
import { BalanceBox } from "../BalanceBox";
import { MoneyShell } from "../shared";
import { Btn, Card, Field, Muted, Rows, Segments, SelectField, Switch, Tile } from "../ui";
import { useMoney } from "../useMoney";
import { day, moment, monthName, rs } from "../format";
import { APP, titleOf } from "../words";

const dateOf = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

// Type what the bank (or cash) really holds, and deal with what doesn't add up.
export default function BalancePage() {
  const { data, reload } = useMoney();
  const [kind, setKind] = useState<"bank" | "cash">("bank");
  const [done, setDone] = useState("");
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("cash")) setKind("cash");
  }, []);
  if (!data) return <MoneyShell active="accounts" />;

  const account = spendAccount(data.savings, kind);
  const now = balanceOf(data, kind);
  const gap = kind === "bank" ? unrecorded(data) : null;
  const off = gap && Math.abs(gap.missing) >= 1 ? gap : null;
  const sameDay = off && sameDayPayments(data, off.from);
  const firstTyped = off && account?.balances?.find((b) => b.at === off.from)?.value;
  const changed = (words: string) => {
    setDone(words);
    reload();
  };
  const at = off ? { date: dateOf(off.to), time: new Date(off.to).toTimeString().slice(0, 5) } : null;

  return (
    <MoneyShell active="accounts" wide={false} title={kind === "cash" ? "Cash" : (account?.name ?? "Your bank account")} back={{ href: "/money/accounts", label: "Accounts" }}>
      <Segments label="Account" value={kind} onChange={(k) => { setKind(k); setDone(""); }} options={[{ id: "bank", label: "Bank" }, { id: "cash", label: "Cash" }]} />
      {kind === "bank" && !account ? (
        <PickAccount data={data} onPicked={reload} />
      ) : (
        <Card label="Balance now">
          {now && <Muted>From what’s recorded, it should be about {rs(now.value)}.</Muted>}
          <BalanceBox
            key={kind}
            kind={kind}
            label={kind === "bank" ? "What does your bank app say now?" : "How much cash do you have?"}
            note={kind === "bank" ? "Counts everything up to this moment, so later imports of older payments won’t change it." : "Cash you spend after this comes off it. Cash you take out goes on it."}
            button="Save balance"
            onSaved={() => changed("Saved.")}
          />
          {done && <p role="status" className="text-sm text-emerald-300">{done}</p>}
        </Card>
      )}

      {off && off.missing > 0 && (
        <Card title="Doesn’t match" right={<span className="text-sm text-bf-muted">since {day(dateOf(off.from))}</span>}>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Should be" value={rs(off.should)} />
            <Tile label="Really is" value={rs(off.really)} />
          </div>
          <div>
            <b className="text-bf-late">{rs(off.missing)} left without a record</b>
            <Muted>Until you find it, {monthName(at!.date.slice(0, 7))}’s spending is too low.{likely(data)}</Muted>
          </div>
          <Btn look="main" wide href="/money/import">Import a statement</Btn>
          <Btn wide onClick={() => { explainMissing("cash"); changed(`${rs(off.missing)} is now cash you took out.`); }}>I took out cash</Btn>
          <Btn wide onClick={() => setAdding(true)}>It was one payment I’ll add</Btn>
          <Btn wide onClick={() => { explainMissing("unknown"); changed(`${rs(off.missing)} counts as unknown spending. If an import finds it later, this shrinks by itself.`); }}>Leave it as “unknown spending”</Btn>
        </Card>
      )}
      {off && sameDay!.txns.length > 0 && (
        <Card title="Before or after?">
          <Muted>You typed {rs(firstTyped!)} {moment(off.from, data.today)}. Switch on what you paid after that, the same day.</Muted>
          {sameDay!.txns.map((t) => (
            <Switch key={t.id} label={`${titleOf(t)}, ${rs(t.amount)}`} note={t.time ? "Paid after: it comes off the balance" : "Paid before: already in that balance"} on={!!t.time} onChange={(on) => { updateTxn(t, { time: on ? sameDay!.after : undefined }); changed(""); }} />
          ))}
        </Card>
      )}
      {off && off.missing < 0 && (
        <Card title="More than expected" right={<span className="text-sm text-bf-muted">since {day(dateOf(off.from))}</span>}>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Should be" value={rs(off.should)} />
            <Tile label="Really is" value={rs(off.really)} />
          </div>
          <Muted>{rs(-off.missing)} came in without a record: a refund, interest, or money someone sent you. The number on Now already includes it.</Muted>
          <Btn look="main" wide onClick={() => setAdding(true)}>Add it as income</Btn>
          <Btn wide href="/money/import">Import a statement</Btn>
        </Card>
      )}

      {account?.balances?.length ? (
        <Card title="Balances you’ve typed">
          <Rows>
            {[...account.balances].reverse().slice(0, 12).map((b) => (
              <li key={b.at} className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
                <span className="text-bf-muted">{moment(b.at, data.today).replace(/^on /, "").replace(/^./, (c) => c.toUpperCase())}</span>
                <span className="flex items-center gap-1">
                  <b className="tabular-nums">{rs(b.value)}</b>
                  <button type="button" onClick={() => { removeBalance(account.id, b.at); changed("Taken back."); }} aria-label={`Take back the balance typed ${moment(b.at, data.today)}`} className="min-h-[44px] px-2 text-sm font-bold text-bf-muted hover:text-bf-late">Undo</button>
                </span>
              </li>
            ))}
          </Rows>
        </Card>
      ) : null}

      {adding && off && <AddPayment data={data} start={{ amount: Math.abs(off.missing), ...at!, source: "gpay", what: off.missing > 0 ? "spend" : "income" }} onSaved={() => changed("Added.")} onClose={() => setAdding(false)} />}
    </MoneyShell>
  );
}

function likely(data: MoneyData): string {
  const s = statementGaps(data, 3).find((x) => x.person === "me");
  return s ? ` Most likely it’s in ${APP[s.app]}, last imported up to ${day(s.upTo)}.` : "";
}

const NEW = "new";
function PickAccount({ data, onPicked }: { data: MoneyData; onPicked: () => void }) {
  const banks = data.savings.holdings.filter((h) => !h.archivedMonth && !h.fd && h.spend !== "cash");
  const [id, setId] = useState(banks.find((h) => h.categoryId === "bank")?.id ?? banks[0]?.id ?? NEW);
  const [name, setName] = useState("");
  const pick = () => {
    setSpendAccount(id === NEW ? saveHolding({ name: name.trim(), categoryId: "bank" }).id : id);
    onPicked();
  };
  return (
    <Card title="Which account do you spend from?">
      {banks.length > 0 && (
        <SelectField label="Account" value={id} onChange={setId}>
          {banks.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          <option value={NEW}>Another account</option>
        </SelectField>
      )}
      {id === NEW && <Field label="Its name" value={name} maxLength={80} placeholder="Salary bank" onChange={setName} />}
      <Btn look="main" wide disabled={id === NEW && !name.trim()} onClick={pick}>Use this account</Btn>
    </Card>
  );
}
