"use client";

import { useRef, useState } from "react";
import { ME, categoryOf, fileUnder, isImported, normalizeName, payeeVaries, peopleOf, reviewQueue, unsort, type CategoryId, type ReviewItem } from "@/lib/money/money";
import { MoneyIcon } from "../MoneyIcon";
import { Btn, Muted } from "../ui";
import { useMoney } from "../useMoney";
import { clock, day, dayMonth, inr, listed, nearDay, rs } from "../format";
import { categoryName, nameOf } from "../words";

const TILES: CategoryId[] = ["groceries", "food", "shopping", "health", "transport", "bills", "entertainment", "personal", "family"];
const keyOf = (i: ReviewItem) => (i.one ? i.txns[0].id : normalizeName(i.payee));
const leave = () => (window.history.length > 1 ? window.history.back() : window.location.assign("/money"));

// Imported spending that has no sure category, one payee at a time on a screen of its own: a tap files every payment to
// them and remembers it for later imports, or, for a payee where it varies, only that one payment.
export default function SortPage() {
  const { data, reload } = useMoney();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [done, setDone] = useState<{ item: ReviewItem; words: string }[]>([]);
  const busy = useRef("");
  if (!data) return <main className="p-4" />;
  const items = reviewQueue(data.txns, data.settings.rules, data.settings.values);
  const left = items.filter((i) => !skipped.includes(keyOf(i)));
  const item = left[0];
  const total = done.length + items.length;
  const at = total - left.length + 1;
  const last = done.at(-1);

  const act = (words: string, how: (i: ReviewItem) => void) => () => {
    if (!item || busy.current === keyOf(item)) return; // a double tap would answer the next one too
    busy.current = keyOf(item);
    how(item);
    setDone([...done, { item, words }]);
    reload();
    window.scrollTo?.(0, 0);
  };
  const answer = (c: CategoryId) => act(`${item.payee} is ${c === "other" ? "kept as Other" : categoryName(c)}`, (i) => fileUnder(i, c));
  const undo = last && (
    <p role="status" className="flex items-center justify-between gap-3 text-sm text-emerald-300">
      <span className="min-w-0 break-words">{last.words}.</span>
      <button type="button" onClick={() => { unsort(last.item); busy.current = ""; setDone(done.slice(0, -1)); reload(); }} className="min-h-[44px] shrink-0 px-2 font-bold text-gold hover:underline">Undo</button>
    </p>
  );
  const close = <button type="button" onClick={leave} aria-label="Close sorting" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-bf-s2 hover:text-gold"><MoneyIcon name="close" size={18} /></button>;
  const frame = "mx-auto flex min-h-dvh max-w-[560px] flex-col gap-4 px-4 pt-5 lg:pt-12";

  if (!item)
    return (
      <main className={`${frame} pb-10`}>
        <div>{close}</div>
        <h1 className="text-[34px] font-black leading-tight tracking-tight [font-stretch:112%]">{items.length ? "That’s all for now" : "All sorted"}</h1>
        <Muted>{items.length ? `You skipped ${items.length}. They stay under Catch up until you’re ready.` : "Your category totals are complete."}</Muted>
        {undo}
        <Btn look="main" wide onClick={leave}>Done</Btn>
        {items.length > 0 && <Btn wide onClick={() => setSkipped([])}>Show the skipped ones</Btn>}
      </main>
    );

  const dates = item.txns.map((t) => t.date).sort();
  const people = peopleOf(data.settings);
  const whose = [...new Set(item.txns.map((t) => t.personId))].filter((id) => id !== ME).map((id) => nameOf(people, id));
  const recent = [...item.txns].sort((a, b) => `${b.date}${b.time ?? ""}`.localeCompare(`${a.date}${a.time ?? ""}`)).slice(0, 3);
  const more = data.txns.filter((t) => isImported(t) && normalizeName(t.payee) === normalizeName(item.payee)).length;
  const guess = item.choices.length ? `Our guess is ${listed(item.choices.map(categoryName)).replace(" and ", " or ")}. ` : "";
  return (
    <main className={frame}>
      <div className="flex items-center gap-3">
        {close}
        <div role="progressbar" aria-label="Payees sorted" aria-valuemin={0} aria-valuemax={total} aria-valuenow={at - 1} className="flex flex-1 gap-1">
          {total <= 12 ? Array.from({ length: total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < at ? "bg-gold" : "bg-bf-s2"}`} />) : <span className="h-1.5 flex-1 rounded-full bg-bf-s2"><span className="block h-full rounded-full bg-gold" style={{ width: `${(at / total) * 100}%` }} /></span>}
        </div>
        <span className="text-sm text-bf-muted">{at} of {total}</span>
      </div>
      {undo}
      <div>
        <p className="text-[15px] text-bf-muted">{item.one ? "What did you buy from" : "What do you buy from"}</p>
        <h1 className="break-words text-[34px] font-black leading-[1.1] tracking-tight [font-stretch:112%]">{item.payee}?</h1>
        <p className="mt-2.5 text-[15px] text-bf-muted">
          <b className="text-bf-ink">{item.one ? rs(item.total) : `${item.txns.length} payment${item.txns.length === 1 ? "" : "s"}, ${rs(item.total)}`}</b>{" "}
          {dates[0] === dates.at(-1) ? `on ${day(dates[0])}` : `since ${dayMonth(dates[0])}`}{item.one && item.txns[0].time ? `, ${clock(item.txns[0].time)}` : ""}{whose.length > 0 && `, by ${listed(whose)}`}
        </p>
      </div>
      <div role="group" aria-label={`Category for ${item.payee}`} className="grid grid-cols-3 gap-2.5">
        {TILES.map((id) => {
          const likely = item.choices.includes(id);
          return (
            <button key={id} type="button" onClick={answer(id)} aria-label={categoryOf(id).label} className={`flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border-2 bg-bf-s1 text-sm font-bold hover:border-gold ${likely ? "border-gold text-gold" : "border-transparent"}`}>
              <MoneyIcon name={id} size={22} />
              <span className="text-bf-ink">{categoryName(id)}</span>
            </button>
          );
        })}
      </div>
      <div className="flex justify-center gap-6 text-sm font-bold text-bf-muted">
        <button type="button" onClick={answer("education")} className="min-h-[44px] hover:text-gold">Education</button>
        <button type="button" onClick={answer("other")} className="min-h-[44px] hover:text-gold">Keep as Other</button>
      </div>
      <Muted>{guess}{item.one ? "Only this payment is filed, because it varies." : item.txns.length === 1 ? "One tap files it, and every later payment." : `One tap files all ${item.txns.length}, and every later payment.`}</Muted>
      {!item.one && (
        <section aria-label="To jog your memory" className="space-y-2 rounded-2xl bg-bf-s1 p-4">
          <p className="text-[13px] text-bf-muted">To jog your memory{more > recent.length ? `, the last ${recent.length}` : ""}</p>
          <ul className="space-y-1.5 text-sm">
            {recent.map((t) => <li key={t.id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{nearDay(t.date, data.today)}{t.time && `, ${clock(t.time)}`}{t.note && `, ${t.note}`}</span><b className="tabular-nums">{inr(t.amount)}</b></li>)}
          </ul>
        </section>
      )}
      <div className="sticky bottom-0 mt-auto grid auto-cols-fr grid-flow-col gap-2.5 bg-bf-bg pb-5 pt-3">
        {!item.one && <Btn onClick={act(`${item.payee} varies, so each payment is asked about`, payeeVaries)}>It varies, ask me</Btn>}
        <Btn onClick={() => setSkipped([...skipped, keyOf(item)])}>Skip for now</Btn>
      </div>
    </main>
  );
}
