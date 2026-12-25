"use client";

import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, ME, isTheirs, monthOf, peopleOf, reviewQueue, spentOf, type Txn } from "@/lib/money/money";
import { FAMILY, whoOf } from "@/lib/money/moneyPlan";
import type { MoneyData } from "@/lib/money/moneyNow";
import { AddButton } from "../AddPayment";
import { EditPayment } from "../EditPayment";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { Btn, Card, Muted, Pick, Rows, TONE } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import Link from "next/link";
import { day, longDay, monthName, monthYear, nearDay, rs } from "../format";
import { TxnRow, about, amountOf, categoryName, counted, howPaid, titleOf, toneOf, whoName, whoOptions, whyNot } from "../words";

const PAGE = 60;
const ALL = "all";

const matches = (t: Txn, words: string) => {
  const text = `${t.payee} ${t.note ?? ""} ${categoryName(t.category)}`.toLowerCase();
  const digits = words.replace(/[₹,\s]/g, "");
  return words.split(/\s+/).every((w) => text.includes(w)) || (/^\d+(\.\d+)?$/.test(digits) && (String(t.amount) === digits || String(Math.floor(t.amount)) === digits));
};

const isKind = (t: Txn, kind: string) => kind === ALL || (kind === "not" ? !counted(t) : kind === "oneOff" ? !!t.oneOff && counted(t) : counted(t) && t.kind !== "income" && t.category === kind);
// Whom it was for; a payment from a member's own statement goes with that member. Income and moved money are nobody's.
const isWho = (data: MoneyData, t: Txn, who: string) => who === ALL || (isTheirs(t) ? t.personId === who : counted(t) && t.kind !== "income" && (whoOf(data, t) === who || (who === FAMILY && whoOf(data, t) !== ME)));
const short = (m: string, now: string) => (m.slice(0, 4) === now.slice(0, 4) ? monthName(m) : monthYear(m));

// Every payment, a month at a time or searched across all of them, with a way to the ones nobody has sorted yet.
export default function PaymentsPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [month, setMonth] = useState("");
  const [who, setWho] = useState(ALL);
  const [kind, setKind] = useState(ALL); // a category, "oneOff" or "not" (not counted)
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("month");
    if (m && /^\d{4}-\d{2}$/.test(m)) setMonth(m);
  }, []);
  useEffect(() => setShown(PAGE), [month, who, kind, query]);

  const now = data ? monthOf(data.today) : "";
  const picked = month || now;
  const words = query.trim().toLowerCase();
  const list = useMemo(() => (data ? data.txns.filter((t) => (words ? matches(t, words) : picked === ALL || monthOf(t.date) === picked) && isWho(data, t, who) && isKind(t, kind)) : []), [data, words, picked, who, kind]);
  if (!data) return <MoneyShell active="payments" />;

  const people = peopleOf(data.settings);
  const months = [...new Set([now, picked, ...data.txns.map((t) => monthOf(t.date))])].filter((m) => m && m !== ALL).sort().reverse();
  const total = list.reduce((n, t) => n + spentOf(t), 0);
  const main = list.filter(counted);
  const rest = list.filter((t) => !counted(t));
  const summary = `${list.length} payment${list.length === 1 ? "" : "s"}, ${rs(total)}`;
  const open = editing ? data.txns.find((t) => t.id === editing) : undefined;
  const done = () => {
    setEditing(null);
    reload();
  };
  const form = open && <EditPayment key={open.id} txn={open} people={people} today={data.today} onDone={done} />;
  const days = new Map<string, Txn[]>();
  for (const t of main.slice(0, shown)) days.set(t.date, [...(days.get(t.date) ?? []), t]);
  const more = (laptop ? list.length : main.length) - shown;
  const dated = (d: string) => (nearDay(d, data.today).includes(" ") ? `${longDay(d)}${d.slice(0, 4) === data.today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}` : nearDay(d, data.today));
  const sort = reviewQueue(data.txns, data.settings.rules, data.settings.values).length;
  const filtered = who !== ALL || kind !== ALL || !!words;

  return (
    <MoneyShell active="payments" title="Payments" kicker={words || picked === ALL ? `${list.length} in all` : `${list.length} in ${short(picked, now)}`} back={TO_MORE} right={<><span className="lg:hidden"><Btn href="/money/import"><MoneyIcon name="import" size={18} /> Import</Btn></span><AddButton /></>}>
      <label className="flex h-[50px] items-center gap-3 rounded-xl bg-bf-s1 px-4 text-bf-muted focus-within:outline focus-within:outline-2 focus-within:outline-gold">
        <MoneyIcon name="search" size={18} />
        <input type="search" aria-label="Search every month" placeholder="Search a name, note or amount" value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-base text-bf-ink outline-none placeholder:text-bf-muted" />
      </label>
      <div className="flex flex-wrap gap-2">
        <Pick label="Month" on={!words} value={words ? ALL : picked} shown={words || picked === ALL ? "All months" : short(picked, now)} onPick={(m) => { setMonth(m); setQuery(""); }}>
          <option value={ALL}>All months</option>
          {months.map((m) => <option key={m} value={m}>{monthYear(m)}</option>)}
        </Pick>
        <Pick label="Who it was for" on={who !== ALL} value={who} shown={who === ALL ? "Everyone" : whoName(people, who)} onPick={setWho}>
          <option value={ALL}>Everyone</option>
          {whoOptions(people).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Pick>
        <Pick label="Kind" on={kind !== ALL} value={kind} shown={kind === ALL ? "All kinds" : kind === "not" ? "Not counted" : kind === "oneOff" ? "One-offs" : categoryName(kind as Txn["category"])} onPick={setKind}>
          <option value={ALL}>All kinds</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{categoryName(c.id)}</option>)}
          <option value="oneOff">One-offs</option>
          <option value="not">Not counted</option>
        </Pick>
      </div>
      {sort > 0 && !filtered && (
        <Link href="/money/sort" className="flex min-h-[44px] items-center gap-3 rounded-xl border border-bf-line px-3.5 text-sm font-bold hover:border-gold">
          <span className="text-sky-300"><MoneyIcon name="other" /></span>
          <span className="flex-1">{sort} payee{sort === 1 ? "" : "s"} to sort</span>
          <span className="text-gold">Sort</span>
        </Link>
      )}
      <p role="status" className={filtered || laptop ? "text-sm text-bf-muted" : "sr-only"}>{summary}</p>

      {!list.length && <Card label="No payments"><Muted>{words ? "Nothing matches that in any month." : "Nothing here yet. Add a payment, or import a statement."}</Muted></Card>}

      {laptop && list.length > 0 && (
        <div className={`grid items-start gap-5 ${form ? "xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
          <Card label="Payments">
            <table className="w-full text-left text-[15px]">
              <thead className="text-[13px] text-bf-muted">
                <tr>{["Date", "Paid to", "Category", "For", "How", "Amount"].map((h) => <th key={h} scope="col" className={`border-b border-bf-line/60 px-2 pb-2 font-semibold ${h === "Amount" ? "text-right" : ""}`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {list.slice(0, shown).map((t) => (
                  <tr key={t.id} className={`border-b border-bf-line/60 last:border-0 ${t.id === editing ? "bg-gold/15" : ""}`}>
                    <td className="whitespace-nowrap px-2 py-3 text-bf-muted">{words || picked === ALL ? `${day(t.date)} ${t.date.slice(0, 4)}` : day(t.date)}</td>
                    <td className="px-2 py-3">
                      <button type="button" onClick={() => setEditing(t.id)} className="break-words text-left font-bold hover:text-gold">{titleOf(t)}</button>
                      {((t.note && t.note !== titleOf(t)) || whyNot(t)) && <div className="text-[13px] text-bf-muted">{[whyNot(t), t.note !== titleOf(t) && t.note].filter(Boolean).join(", ")}</div>}
                    </td>
                    <td className="px-2 py-3">{counted(t) ? categoryName(t.category) : "–"}</td>
                    <td className="px-2 py-3">{isTheirs(t) ? `${whoName(people, t.personId)}’s own` : counted(t) && t.kind !== "income" ? whoName(people, whoOf(data, t)) : "–"}</td>
                    <td className="px-2 py-3 text-bf-muted">{howPaid(t).replace(/^./, (c) => c.toUpperCase())}</td>
                    <td className={`whitespace-nowrap px-2 py-3 text-right font-extrabold tabular-nums ${TONE[toneOf(t)]}`}>{amountOf(t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {form && <div className="max-xl:fixed max-xl:inset-y-0 max-xl:right-0 max-xl:z-40 max-xl:w-[400px] max-xl:overflow-y-auto max-xl:bg-bf-bg max-xl:p-4 xl:sticky xl:top-7"><Card title="Edit payment" right={<Btn onClick={() => setEditing(null)}>Close</Btn>}>{form}</Card></div>}
        </div>
      )}

      {!laptop && [...days].map(([d, txns]) => (
        <section key={d} aria-label={dated(d)} className="space-y-2">
          <div className="flex justify-between gap-3 px-0.5 text-sm font-bold text-bf-muted">
            <h2>{dated(d)}</h2>
            <span className="tabular-nums">{rs(main.filter((t) => t.date === d).reduce((n, t) => n + spentOf(t), 0))}</span>
          </div>
          <div className="rounded-2xl bg-bf-s1 px-4 py-1"><Rows>{txns.map((t) => <TxnRow key={t.id} t={t} sub={about(t, data.settings)} onOpen={() => setEditing(t.id)} />)}</Rows></div>
        </section>
      ))}
      {!laptop && rest.length > 0 && (
        <Card title="Not counted">
          <Rows>{rest.slice(0, shown).map((t) => <TxnRow key={t.id} t={t} sub={about(t, data.settings, dated(t.date))} onOpen={() => setEditing(t.id)} />)}</Rows>
        </Card>
      )}
      {more > 0 && <Btn wide onClick={() => setShown(shown + PAGE * 2)}>Show {Math.min(more, PAGE * 2)} more</Btn>}
      {!laptop && form && <Sheet title="Edit payment" onClose={() => setEditing(null)}>{form}</Sheet>}
    </MoneyShell>
  );
}
