"use client";

import { useEffect, useState } from "react";
import { gaps, sameDayPayments, statementGaps, unrecorded, spendAccount, balanceOf, type MoneyData } from "@/lib/money/moneyNow";
import { explainMissing, placeMissing } from "@/lib/money/moneyActions";
import { updateTxn } from "@/lib/money/money";
import { removeBalance, saveHolding, setSpendAccount } from "@/lib/money/savings";
import { AddPayment } from "../AddPayment";
import { BalanceBox } from "../BalanceBox";
import { MoneyShell } from "../shared";
import { Big, Btn, Card, Chips, Field, Kicker, Muted, Row, Rows, Segments, SelectField, Switch } from "../ui";
import { useMoney } from "../useMoney";
import { day, moment, rs } from "../format";
import { APP, titleOf } from "../words";

const dateOf = (ms: number) => new Date(ms).toLocaleDateString("en-CA");

type Place = "home" | "me" | "saved" | "cash" | "unknown";
const PLACES: { id: Place; label: string }[] = [{ id: "home", label: "Family" }, { id: "me", label: "Me" }, { id: "saved", label: "Moved to savings" }, { id: "cash", label: "I took out cash" }, { id: "unknown", label: "Leave it as unknown" }];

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
  const placeable = (gaps(data).at(-1)?.missing ?? 0) > 0;
  const place = (to: Place) => {
    const amount = rs(off!.missing);
    if (to === "cash") { explainMissing("cash"); return changed(`${amount} is now cash you took out.`); }
    if (to === "unknown") { explainMissing("unknown"); return changed(`${amount} counts as unknown spending. If an import finds it later, this shrinks by itself.`); }
    placeMissing(to);
    changed(to === "saved" ? `${amount} is now money moved to savings, so it isn’t spent.` : `${amount} now counts as spent ${to === "home" ? "for the family" : "on you"}.`);
  };
  const at = off ? { date: dateOf(off.to), time: new Date(off.to).toTimeString().slice(0, 5) } : null;

  return (
    <MoneyShell active="accounts" wide={false} title={kind === "cash" ? "Cash" : "Bank balance"} kicker={kind === "bank" ? account?.name : undefined} back={{ href: "/money/accounts", label: "Accounts" }}>
      <Segments label="Account" value={kind} onChange={(k) => { setKind(k); setDone(""); }} options={[{ id: "bank", label: "Bank" }, { id: "cash", label: "Cash" }]} />
      {kind === "bank" && !account ? (
        <PickAccount data={data} onPicked={reload} />
      ) : (
        <Card label="Balance now">
          {now && <div><Kicker>It should be about</Kicker><Big>{rs(now.value)}</Big></div>}
          <BalanceBox
            key={kind}
            kind={kind}
            label={kind === "bank" ? "What does your bank app show now?" : "How much cash do you have?"}
            note={kind === "bank" ? `${account?.everyday === undefined ? "The whole balance" : "Include the sweep-in FD"}, as your bank app shows it. Later imports of older payments won’t change it.` : "Cash you spend after this comes off it. Cash you take out goes on it."}
            button="Save balance"
            onSaved={() => changed("Saved.")}
          />
          {done && <p role="status" className="text-sm text-emerald-300">{done}</p>}
        </Card>
      )}

      {off && off.missing > 0 && (
        <Card title={`${rs(off.missing)} isn’t recorded`}>
          <Muted>Since {day(dateOf(off.from))} it left the bank without a payment here: {rs(off.should)} should be there, and {rs(off.really)} is.{likely(data)}</Muted>
          <Btn look="main" wide href="/money/import">Import a statement to find it</Btn>
          <p className="text-[15px] font-bold">Or say where it went. A guess is fine.</p>
          <Chips label="Where did it go?" value={undefined} onChange={place} options={PLACES.filter((p) => placeable || (p.id !== "home" && p.id !== "me" && p.id !== "saved"))} />
          <Btn wide onClick={() => setAdding(true)}>It was one payment I’ll add</Btn>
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
        <Card title={`${rs(-off.missing)} more than expected`}>
          <Muted>Since {day(dateOf(off.from))} it came in without a record: a refund, interest, or money someone sent you. {rs(off.should)} should be there, and {rs(off.really)} is. The number on Now already includes it.</Muted>
          <Btn look="main" wide onClick={() => setAdding(true)}>Add it as income</Btn>
          <Btn wide href="/money/import">Import a statement</Btn>
        </Card>
      )}

      {account?.balances?.length ? (
        <Card title="Balances you’ve typed">
          <Rows>
            {[...account.balances].reverse().slice(0, 12).map((b) => (
              <Row key={b.at} icon="clock" title={rs(b.value)} sub={`Typed ${moment(b.at, data.today)}`} action={<Btn label={`Take back the balance typed ${moment(b.at, data.today)}`} onClick={() => { removeBalance(account.id, b.at); changed("Taken back."); }}>Undo</Btn>} />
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
