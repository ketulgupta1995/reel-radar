"use client";

import { useMemo, useState } from "react";
import type { Statement } from "@/lib/money/gpayStatement";
import { INVEST, ME, addAlias, isImported, normalizeName, peopleOf, planImport, reviewQueue, setRule, spentOf, type CategoryId, type Txn } from "@/lib/money/money";
import { saveImport } from "@/lib/money/moneyActions";
import { bankMove, typedLumps, typedTwins, unrecorded, type MoneyData } from "@/lib/money/moneyNow";
import { MoneyIcon } from "../MoneyIcon";
import { Btn, Card, Chips, Kicker, Muted, Rows, SelectField, Tile } from "../ui";
import { clock, day, inr, rs, weekday } from "../format";
import { APP, amountOf, categoryName, firstName, nameOf, titleOf } from "../words";
import { WHATS, asKind, type What } from "../kinds";

const USUAL: CategoryId[] = ["shopping", "groceries", "health", "other"];
const ALL: CategoryId[] = ["food", "groceries", "shopping", "transport", "health", "entertainment", "bills", "personal", "education", "family", "other"];

type Line = { txn: Txn; here: boolean; movedFrom?: string; include: boolean };
export type Saved = { batch: string; count: number; month: string };

// The rows of a statement, planned as payments and compared with what is here already.
function plan(statement: Statement, data: MoneyData): Line[] {
  const existing = new Map(data.txns.map((t) => [t.id, t]));
  return planImport(statement.rows, ME, data.settings, new Set(existing.keys()), statement.app).map(({ txn, duplicate }) => {
    const was = existing.get(txn.id);
    const movedFrom = was && was.personId !== txn.personId ? was.personId : undefined; // here, but under someone else
    return { txn, here: duplicate && !movedFrom, movedFrom, include: !duplicate || !!movedFrom };
  });
}

// What your statement brings, before anything is saved: only what needs an answer is asked, the rest is one tap away.
export function Check({ statement, data, more, onSaved, onCancel }: { statement: Statement; data: MoneyData; more: number; onSaved: (s: Saved) => void; onCancel: () => void }) {
  const people = peopleOf(data.settings);
  const [lines, setLines] = useState(() => plan(statement, data));
  const [same, setSame] = useState<Record<string, boolean>>({}); // imported id -> it is the typed one
  const [filed, setFiled] = useState<Record<string, string>>({}); // payee -> what was picked
  const [open, setOpen] = useState<Record<string, boolean>>({}); // payees whose full list of categories shows
  const [all, setAll] = useState(false);

  const fresh = useMemo(() => plan(statement, data).filter((l) => !l.here && !l.movedFrom).map((l) => l.txn), [statement, data]);
  const twins = useMemo(() => {
    const single = typedTwins(fresh, data.txns);
    return new Map([...single, ...typedLumps(fresh, data.txns, single)]);
  }, [fresh, data]);
  // By typed payment: usually one on the statement, several when they were typed as one.
  const pairs = [...new Set(twins.values())].map((typed) => ({ typed, found: fresh.filter((t) => twins.get(t.id) === typed) }));
  // On a bank statement the same day and amount is the same payment, so only the unsure ones are asked about.
  const sure = (p: (typeof pairs)[number]) => statement.app === "icici" && p.found.length === 1 && p.found[0].date === p.typed.date && Math.abs(p.found[0].amount - p.typed.amount) < 1;
  const unsure = pairs.filter((p) => !sure(p));
  // A payment that takes a typed one's place has its category already.
  const asks = useMemo(
    () => reviewQueue(fresh.filter((t) => statement.app !== "icici" || !twins.has(t.id) || same[t.id] === false), data.settings.rules, data.settings.values),
    [fresh, twins, same, statement, data],
  );

  const edit = (id: string, changes: Partial<Txn>) => setLines((ls) => ls.map((l) => (l.txn.id === id ? { ...l, txn: { ...l.txn, ...changes } } : l)));
  const file = (payee: string, label: string, changes: Partial<Txn>) => {
    const key = normalizeName(payee);
    setLines((ls) => ls.map((l) => (normalizeName(l.txn.payee) === key && !l.here && spentish(l.txn) ? { ...l, txn: { ...l.txn, ...changes } } : l)));
    setFiled({ ...filed, [payee]: label });
  };

  const chosen = lines.filter((l) => l.include);
  const added = chosen.filter((l) => !l.movedFrom).map((l) => l.txn);
  const isSame = (id: string) => twins.has(id) && same[id] !== false; // unanswered: counted once
  const waiting = unsure.filter((p) => same[p.found[0].id] === undefined).length + asks.filter((a) => !filed[a.payee]).length;

  const found = statement.rows.filter((r) => r.direction === "out").reduce((n, r) => n + r.amount, 0);
  const before = unrecorded(data);
  const after = useMemo(() => {
    const gone = new Set(added.filter((t) => isSame(t.id)).map((t) => twins.get(t.id)!.id));
    return unrecorded({ ...data, txns: [...data.txns.filter((t) => !gone.has(t.id)), ...added] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, same]);
  const finds = before && after && before.missing >= 100 ? before.missing - Math.max(0, after.missing) : 0;

  const save = () => {
    const planned = new Map(plan(statement, data).map((l) => [l.txn.id, l.txn]));
    // What you changed here is remembered: a payee's category and type, and who a name in the statement is.
    for (const { txn: t } of chosen) {
      const was = planned.get(t.id)!;
      if (t.kind === "settlement") {
        if (t.personId !== ME && (was.personId !== t.personId || was.kind !== t.kind)) addAlias(t.personId, t.payee);
      } else if (was.category !== t.category || was.kind !== t.kind || was.saved !== t.saved || filed[t.payee]) setRule(t.payee, t.category, t.kind === "transfer" ? { kind: "transfer", ...(t.saved && { saved: true as const }) } : {});
    }
    const dates = statement.rows.map((r) => r.date).sort();
    const batch = saveImport({
      app: statement.app,
      person: ME,
      txns: added,
      moved: chosen.filter((l) => l.movedFrom).map((l) => l.txn),
      salaries: new Set(statement.rows.filter((r) => r.what === "salary").map((r) => `gpay:${r.upi}`)),
      same: new Map([...twins].filter(([id]) => isSame(id))),
      period: statement.period ?? { from: dates[0], to: dates.at(-1)! },
    });
    onSaved({ batch, count: chosen.length, month: (chosen.map((l) => l.txn.date).sort().at(-1) ?? dates.at(-1)!).slice(0, 7) });
  };

  const [from, to] = statement.period ? [statement.period.from, statement.period.to] : [lines.at(-1)?.txn.date, lines[0]?.txn.date];
  const moved = lines.filter((l) => l.movedFrom);
  const typedIds = new Set([...twins].filter(([id]) => isSame(id)).map(([, x]) => x.id));
  const notThere = statement.app !== "icici" || !from || !to ? [] : data.txns.filter((t) => !isImported(t) && !t.unknown && t.date >= from && t.date <= to && bankMove(t) !== 0 && !typedIds.has(t.id));
  const family = people.filter((p) => p.id !== ME);
  return (
    <>
      <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">{waiting ? `${waiting} payment${waiting === 1 ? " needs" : "s need"} you` : "Ready to save"}</h1>
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Card label="What this statement brings">
            <Kicker>Your {APP[statement.app]}{from && to ? `, ${day(from)} to ${day(to)}` : ""}</Kicker>
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Filed for you" value={fresh.filter((t) => statement.app !== "icici" || !isSame(t.id)).length - asks.reduce((n, a) => n + a.txns.length, 0)} />
              <Tile label="Already here" value={lines.filter((l) => l.here).length} />
              <Tile label={statement.app === "icici" ? "You typed already" : "Maybe typed in"} value={pairs.length} />
              <Tile label="New names" value={asks.length} />
            </div>
            {statement.sent !== undefined && Math.abs(statement.sent - found) < 0.01 && <p className="flex items-center gap-2 text-sm text-emerald-300"><MoneyIcon name="check" size={18} /> Matches the total printed on the statement</p>}
            {statement.adds && <p className="flex items-center gap-2 text-sm text-emerald-300"><MoneyIcon name="check" size={18} /> Every balance on it adds up, so nothing is missing</p>}
            {finds >= 1 && <p className="text-[15px]"><b className="text-emerald-300">Finds {rs(finds)} of the missing {rs(before!.missing)}.</b> {after!.missing >= 1 && <span className="text-bf-muted">{rs(after!.missing)} is still without a record.</span>}</p>}
            {moved.length > 0 && <Muted>{moved.length} payment{moved.length === 1 ? " was" : "s were"} imported before as {nameOf(people, moved[0].movedFrom!)}’s, and move{moved.length === 1 ? "s" : ""} to you.</Muted>}
          </Card>
          {(all ? pairs : unsure).length > 0 && (
            <Card title="Same payment?">
              {(all ? pairs : unsure).map(({ typed, found: [t, ...rest] }) => {
                const id = t.id;
                const answer = (one: boolean) => setSame({ ...same, ...Object.fromEntries([t, ...rest].map((x) => [x.id, one])) });
                return (
                  <div key={id} className="space-y-3 rounded-xl bg-bf-s2 p-3.5">
                    <Head t={t} sub={[APP[statement.app], weekday(t.date), t.time && clock(t.time)].filter(Boolean).join(", ")} />
                    {rest.map((x) => <Head key={x.id} t={x} sub={weekday(x.date)} />)}
                    <Chips on="s2" label={`Is ${t.payee} the one you typed?`} value={same[id] === undefined ? undefined : same[id] ? "one" : "two"} onChange={(v) => answer(v === "one")} options={[{ id: "one", label: rest.length ? "Typed as one" : "Same one" }, { id: "two", label: rest.length ? "Something else" : "Two payments" }]} />
                    <Muted>You typed “{[typed.payee, typed.note].filter(Boolean).join(", ")}, {inr(typed.amount)}” {typed.date === t.date ? "that day" : `on ${day(typed.date)}`}.</Muted>
                  </div>
                );
              })}
              <Muted>“Same one” or “Typed as one” keeps your note and category, and counts it once. Not answered counts as the same.</Muted>
            </Card>
          )}
          {notThere.length > 0 && (
            <Card title="Typed, but not on the statement">
              <Rows>{notThere.map((t) => <li key={t.id} className="flex justify-between gap-3 py-2 text-[15px]"><span><b>{titleOf(t)}</b><span className="block text-[13px] text-bf-muted">{weekday(t.date)}</span></span><b className="tabular-nums">{amountOf(t)}</b></li>)}</Rows>
              <Muted>They stay as they are. If one is a mistake, or wasn’t paid from this account, change or delete it under Payments.</Muted>
            </Card>
          )}
        </div>
        <div className="space-y-4 lg:space-y-5">
          {asks.length > 0 && (
            <Card title="What are these?">
              {asks.map((a) => {
                const invest = INVEST.test(a.payee) && !open[a.payee];
                const short = [...a.choices, ...USUAL.filter((c) => !a.choices.includes(c))].slice(0, Math.max(4, a.choices.length));
                const options = invest
                  ? [{ id: "spend", label: "It’s spending" }, { id: "saved", label: "Moved to savings" }]
                  : [...(open[a.payee] ? ALL : short).map((c) => ({ id: c as string, label: categoryName(c) })), ...(open[a.payee] ? [{ id: "saved", label: "Moved to savings" }, { id: "transfer", label: "Don’t count" }] : [{ id: "more", label: "More" }])];
                const pick = (id: string) => {
                  if (id === "spend" || id === "more") return setOpen({ ...open, [a.payee]: true });
                  if (id === "saved" || id === "transfer") return file(a.payee, id, asKind(id));
                  file(a.payee, id, { ...asKind("spend"), category: id as CategoryId });
                };
                const first = a.txns[0];
                return (
                  <div key={a.payee} className="space-y-3 rounded-xl bg-bf-s2 p-3.5">
                    <Head t={first} total={a.total} sub={a.txns.length === 1 ? `${weekday(first.date)}, first time` : `${a.txns.length} payments, first time`} />
                    <Chips on="s2" label={`What is ${a.payee}?`} value={filed[a.payee]} onChange={pick} options={options} />
                  </div>
                );
              })}
              <Muted>Your answer is remembered, so you won’t be asked again. Skip any, and they wait under Payments.</Muted>
            </Card>
          )}
          <Btn look="main" wide disabled={!chosen.length} onClick={save}>{chosen.length ? `Save ${chosen.length} new payment${chosen.length === 1 ? "" : "s"}` : "Nothing new here"}{more > 0 && chosen.length ? ", then the next file" : ""}</Btn>
          {!chosen.length && more > 0 && <Btn wide onClick={onCancel}>Next file</Btn>}
          <Btn wide onClick={() => setAll(!all)}>{all ? "Hide the list" : `See and change all ${lines.length}`}</Btn>
          <Btn wide onClick={onCancel}>Cancel</Btn>
        </div>
      </div>
      {all && (
        <Card title="Every payment in it">
          <Rows>
            {lines.map(({ txn: t, here, movedFrom, include }) => (
              <li key={t.id} className={`grid gap-3 py-3 lg:grid-cols-[minmax(0,1fr)_170px_170px_150px] lg:items-end ${include ? "" : "opacity-55"}`}>
                <label className="flex min-h-[44px] items-center gap-3">
                  <input type="checkbox" checked={include} onChange={(e) => setLines((ls) => ls.map((l) => (l.txn.id === t.id ? { ...l, include: e.target.checked } : l)))} aria-label={`Include ${t.payee} ${inr(t.amount)}`} className="h-5 w-5 shrink-0 accent-gold" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-bold">{t.payee}</span>
                    <span className="block text-[13px] text-bf-muted">{day(t.date)}{here ? ", already here" : movedFrom ? `, was ${nameOf(people, movedFrom)}’s` : ""}</span>
                  </span>
                  <span className="font-extrabold tabular-nums">{amountOf(t)}</span>
                </label>
                <SelectField label={`Category for ${t.payee}`} value={t.category} onChange={(c) => edit(t.id, { category: c as CategoryId })}>{ALL.map((c) => <option key={c} value={c}>{categoryName(c)}</option>)}</SelectField>
                <SelectField label={`Type for ${t.payee}`} value={t.kind === "transfer" && t.saved ? "saved" : t.kind} onChange={(w) => edit(t.id, w === "settlement" ? { kind: w, saved: undefined, dir: undefined, category: "family", personId: t.personId === ME ? family[0].id : t.personId } : { ...asKind(w as What, t.dir), personId: ME })}>
                  {[...WHATS, ...(family.length ? [{ id: "settlement", label: "Sent to family" }] : [])].map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
                </SelectField>
                {t.kind === "settlement" && family.length > 0 && <SelectField label={`Who ${t.payee} is`} value={t.personId} onChange={(personId) => edit(t.id, { personId })}>{family.map((p) => <option key={p.id} value={p.id}>To {firstName(p)}</option>)}</SelectField>}
              </li>
            ))}
          </Rows>
        </Card>
      )}
    </>
  );
}

const spentish = (t: Txn) => t.kind === "spend" || t.kind === "refund" || t.kind === "transfer";
const Head = ({ t, sub, total }: { t: Txn; sub: string; total?: number }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0">
      <div className="break-words text-[15px] font-bold">{t.payee}</div>
      <div className="text-[13px] text-bf-muted">{sub}</div>
    </div>
    <b className="shrink-0 tabular-nums">{inr(total ?? (spentOf(t) || t.amount))}</b>
  </div>
);
