"use client";

import { useEffect, useMemo, useState } from "react";
import { ME, monthOf, peopleOf, reviewQueue, spentOf, type Txn } from "@/lib/money";
import { useAdding } from "../AddPayment";
import { EditPayment } from "../EditPayment";
import { ReviewQueue } from "../ReviewQueue";
import { MoneyShell, Sheet } from "../shared";
import { Btn, Card, Chips, Field, Muted, Rows, SelectField, TONE } from "../ui";
import { useLaptop, useMoney } from "../useMoney";
import { day, monthYear, rs, weekday } from "../format";
import { TxnRow, about, amountOf, categoryName, counted, firstName, howPaid, nameOf, toneOf, whyNot } from "../words";

const PAGE = 60;
const ALL = "all";

const matches = (t: Txn, words: string) => {
  const text = `${t.payee} ${t.note ?? ""} ${categoryName(t.category)}`.toLowerCase();
  const digits = words.replace(/[₹,\s]/g, "");
  return words.split(/\s+/).every((w) => text.includes(w)) || (/^\d+(\.\d+)?$/.test(digits) && (String(t.amount) === digits || String(Math.floor(t.amount)) === digits));
};

// Every payment, a month at a time or searched across all of them, and the ones nobody has sorted yet.
export default function PaymentsPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [month, setMonth] = useState("");
  const [who, setWho] = useState(ALL);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<string | null>(null);
  const adding = useAdding(data, reload);

  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("month");
    if (m && /^\d{4}-\d{2}$/.test(m)) setMonth(m);
  }, []);
  useEffect(() => setShown(PAGE), [month, who, query]);

  const now = data ? monthOf(data.today) : "";
  const picked = month || now;
  const words = query.trim().toLowerCase();
  const list = useMemo(() => (data ? data.txns.filter((t) => (words ? matches(t, words) : picked === ALL || monthOf(t.date) === picked) && (who === ALL || t.personId === who)) : []), [data, words, picked, who]);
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
  const dated = (d: string) => (words || picked === ALL ? `${weekday(d)}${d.slice(0, 4) === data.today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}` : weekday(d));

  return (
    <MoneyShell active="payments" title="Payments" back={laptop ? undefined : { href: "/money", label: "Now" }} right={<><span className="hidden lg:block"><Btn href="/money/import">Import a statement</Btn></span>{adding.button}</>}>
      <ReviewQueue items={reviewQueue(data.txns, data.settings.rules)} people={people} onSorted={reload} />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px] lg:items-start">
        <Field label="Search every month" type="search" placeholder="Payee, note, category or amount" value={query} onChange={setQuery} />
        <SelectField label="Month" value={words ? ALL : picked} onChange={(m) => { setMonth(m); setQuery(""); }}>
          <option value={ALL}>All months</option>
          {months.map((m) => <option key={m} value={m}>{monthYear(m)}</option>)}
        </SelectField>
      </div>
      {people.length > 1 && <Chips label="Whose" value={who} onChange={setWho} options={[{ id: ALL, label: "Everyone" }, ...people.map((p) => ({ id: p.id, label: p.id === ME ? "Me" : firstName(p) }))]} />}
      <p role="status" className="text-sm text-bf-muted">{summary}</p>

      {!list.length && <Card label="No payments"><Muted>{words ? "Nothing matches that in any month." : "Nothing here yet. Add a payment, or import a statement."}</Muted></Card>}

      {laptop && list.length > 0 && (
        <div className={`grid items-start gap-5 ${form ? "xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
          <Card label="Payments">
            <table className="w-full text-left text-[15px]">
              <thead className="text-[13px] text-bf-muted">
                <tr>{["Date", "Paid to", "Category", "Whose", "How", "Amount"].map((h) => <th key={h} scope="col" className={`border-b border-bf-line/60 px-2 pb-2 font-semibold ${h === "Amount" ? "text-right" : ""}`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {list.slice(0, shown).map((t) => (
                  <tr key={t.id} className={`border-b border-bf-line/60 last:border-0 ${t.id === editing ? "bg-gold/15" : ""}`}>
                    <td className="whitespace-nowrap px-2 py-3 text-bf-muted">{words || picked === ALL ? `${day(t.date)} ${t.date.slice(0, 4)}` : day(t.date)}</td>
                    <td className="px-2 py-3">
                      <button type="button" onClick={() => setEditing(t.id)} className="break-words text-left font-bold hover:text-gold">{t.payee}</button>
                      {(t.note || whyNot(t)) && <div className="text-[13px] text-bf-muted">{[whyNot(t), t.note].filter(Boolean).join(", ")}</div>}
                    </td>
                    <td className="px-2 py-3">{counted(t) ? categoryName(t.category) : "–"}</td>
                    <td className="px-2 py-3">{nameOf(people, t.personId)}</td>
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

      {!laptop && days.size > 0 && (
        <Card label="Payments">
          {[...days].map(([d, txns]) => (
            <div key={d}>
              <div className="flex justify-between gap-3 text-[13px] font-bold text-bf-muted">
                <h2>{dated(d)}</h2>
                <span className="tabular-nums">{rs(main.filter((t) => t.date === d).reduce((n, t) => n + spentOf(t), 0))}</span>
              </div>
              <Rows>{txns.map((t) => <TxnRow key={t.id} t={t} sub={about(t, people)} onOpen={() => setEditing(t.id)} />)}</Rows>
            </div>
          ))}
        </Card>
      )}
      {!laptop && rest.length > 0 && (
        <Card title="Not counted">
          <Rows>{rest.slice(0, shown).map((t) => <TxnRow key={t.id} t={t} sub={about(t, people, dated(t.date))} onOpen={() => setEditing(t.id)} />)}</Rows>
        </Card>
      )}
      {more > 0 && <Btn wide onClick={() => setShown(shown + PAGE * 2)}>Show {Math.min(more, PAGE * 2)} more</Btn>}
      {!laptop && form && <Sheet title="Edit payment" onClose={() => setEditing(null)}>{form}</Sheet>}
      {adding.rest}
    </MoneyShell>
  );
}
