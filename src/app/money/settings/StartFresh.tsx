"use client";

import { useState } from "react";
import { exportMoney, peopleOf, type Txn } from "@/lib/money/money";
import { freshSplit, loadMoneyData, readyForFresh, startFresh, typeBalance } from "@/lib/money/moneyActions";
import { dateOf, spendAccount, type MoneyData } from "@/lib/money/moneyNow";
import { parseAmount } from "../savings/amount";
import { MoneyIcon } from "../MoneyIcon";
import { Sheet } from "../Sheet";
import { Btn, Confirm, Field, Muted, Row, Rows, Tile } from "../ui";
import { dayYear, monthName } from "../format";
import { about, amountOf, iconOf } from "../words";

const payments = (n: number) => `${n} payment${n === 1 ? "" : "s"}`;

// Delete the payments added before today and take the ones added today as this month so far. Shows what goes and what stays first.
export function StartFresh({ onDone }: { onDone: (words: string) => void }) {
  const [step, setStep] = useState<"" | "loading" | "offline" | "ready" | "busy">("");
  const [data, setData] = useState<MoneyData | null>(null);
  const [go, setGo] = useState<Set<string>>(new Set());
  const [typed, setTyped] = useState({ bank: "", cash: "" });
  const [bad, setBad] = useState(false);
  const open = async () => {
    setStep("loading");
    if (!(await readyForFresh())) return setStep("offline");
    const now = loadMoneyData();
    setData(now);
    setGo(new Set(freshSplit(now).go.map((t) => t.id)));
    setTyped({ bank: "", cash: "" });
    setBad(false);
    setStep("ready");
  };
  const close = () => setStep((s) => (s === "busy" ? s : ""));

  // A balance is worked out from the last one typed and the payments since. With those gone it needs a number from today.
  const ask = data ? (["bank", "cash"] as const).filter((k) => {
    const account = spendAccount(data.savings, k);
    const last = account?.balances?.at(-1);
    return account && (k === "bank" || last) && (!last || dateOf(last.at) !== data.today);
  }) : [];
  const run = async () => {
    const amounts = ask.map((k) => [k, parseAmount(typed[k])] as const);
    if (amounts.some(([, n]) => n === null)) return setBad(true);
    setStep("busy");
    exportMoney();
    for (const [k, n] of amounts) typeBalance(k, n!);
    await startFresh(go);
    setStep("");
    onDone(`Deleted ${payments(go.size)}. What you kept is ${monthName(data!.today.slice(0, 7))} so far.`);
  };
  const move = (t: Txn, away: boolean) => setGo((was) => {
    const next = new Set(was);
    if (away) next.add(t.id);
    else next.delete(t.id);
    return next;
  });

  return (
    <>
      <Btn wide onClick={() => void open()}>Start spending fresh</Btn>
      {step && (
        <Sheet
          title="Start spending fresh"
          onClose={close}
          footer={step === "ready" && <Confirm question={`Delete ${payments(go.size)} on all your devices? A backup file downloads first.`} yes="Delete them" onYes={() => void run()}>Delete {payments(go.size)}</Confirm>}
        >
          {step === "loading" && <p role="status" className="text-sm text-bf-muted">Getting your latest numbers…</p>}
          {step === "busy" && <p role="status" className="text-sm text-bf-muted">Deleting…</p>}
          {step === "offline" && <div className="space-y-3"><p role="alert" className="text-sm text-bf-late">Couldn’t reach the server, so nothing was changed. Try again when you’re online.</p><Btn wide onClick={() => void open()}>Try again</Btn></div>}
          {step === "ready" && data && (
            <div className="space-y-4">
              <Muted>Deletes payments added before today. What you added today counts as all of {monthName(data.today.slice(0, 7))} so far. Your bank balances, accounts, savings, bills, limits and people stay as they are.</Muted>
              <div className="grid grid-cols-2 gap-2"><Tile label="Go" value={payments(go.size)} tone="late" /><Tile label="Stay" value={payments(data.txns.length - go.size)} tone="good" /></div>
              {ask.map((k) => (
                <Field key={k} label={k === "bank" ? `What does ${spendAccount(data.savings, "bank")!.name} show now?` : "How much cash do you have now?"} inputMode="decimal" placeholder="₹" value={typed[k]} onChange={(v) => { setTyped({ ...typed, [k]: v }); setBad(false); }} error={bad && parseAmount(typed[k]) === null ? "Type the amount, like 80,300." : undefined} note={k === "bank" ? "What leaves the bank without a record is worked out from this number on." : undefined} />
              ))}
              <List title="These stay" data={data} txns={data.txns.filter((t) => !go.has(t.id))} action="Delete" onMove={(t) => move(t, true)} />
              <List title="These go" data={data} txns={data.txns.filter((t) => go.has(t.id))} action="Keep" onMove={(t) => move(t, false)} />
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}

const STEP = 20;
function List({ title, data, txns, action, onMove }: { title: string; data: MoneyData; txns: Txn[]; action: string; onMove: (t: Txn) => void }) {
  const [most, setMost] = useState(0);
  if (!txns.length) return null;
  const people = peopleOf(data.settings);
  return (
    <section aria-label={title}>
      <button type="button" aria-expanded={most > 0} onClick={() => setMost(most ? 0 : STEP)} className="flex min-h-[44px] w-full items-center justify-between text-[15px] font-extrabold hover:text-gold">
        {title} ({txns.length})<MoneyIcon name="next" size={16} className={most ? "-rotate-90" : "rotate-90"} />
      </button>
      {most > 0 && <Rows>{txns.slice(0, most).map((t) => <Row key={t.id} icon={iconOf(t)} title={t.payee} sub={about(t, people, dayYear(t.date))} value={amountOf(t)} action={<Btn label={`${action} ${t.payee}, ${dayYear(t.date)}`} onClick={() => onMove(t)}>{action}</Btn>} />)}</Rows>}
      {most > 0 && txns.length > most && <Btn wide onClick={() => setMost(most + 50)}>Show more</Btn>}
    </section>
  );
}
