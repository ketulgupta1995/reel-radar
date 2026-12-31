"use client";

import { useEffect, useState, type ReactNode } from "react";
import { finishedBooks } from "@/lib/todos/goalLinks";
import { judgeGoal, type Measured } from "@/lib/todos/goalProgress";
import { BOOKS_SOURCE, PIANO_SOURCE, fmtAmount, SAVINGS_SOURCE, SPENDING_SOURCE, TASKS_SOURCE, type GoalEntry, type GoalPlan } from "@/lib/todos/goals";
import type { AccountChoice } from "@/lib/todos/moneyGoals";
import type { LogItemDef } from "@/lib/todos/plannerSettings";
import { getTodayDate } from "@/lib/todos/todos";
import { formatShortDate } from "./planner";
import { FIELD, Section } from "./TaskDetails";

// One of a few answers, with a line on what it means. Used wherever a goal asks what to do.
export function Choice({ on, title, note, onPick, children }: { on: boolean; title: string; note?: ReactNode; onPick: () => void; children?: ReactNode }) {
  return (
    <div className={`rounded-2xl bg-bf-s2 ${on ? "ring-2 ring-bf-ink" : ""}`}>
      <button type="button" role="radio" aria-checked={on} onClick={onPick} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2.5 text-left">
        <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? "border-bf-ink bg-bf-ink" : "border-bf-muted"}`}>{on && <span className="h-2 w-2 rounded-full bg-bf-bg" />}</span>
        <span className="min-w-0 flex-1 break-words">
          <span className="block text-sm font-extrabold">{title}</span>
          {note && <span className="block text-xs text-bf-muted">{note}</span>}
        </span>
      </button>
      {on && children && <div className="px-3.5 pb-3">{children}</div>}
    </div>
  );
}

export type SourceDraft = Pick<GoalPlan, "source" | "accounts" | "count" | "category">;

// Where a number, or an amount to stay under, comes from: another app, the goal's own tasks, the day log, or typed in.
export function GoalSource({ kind, value, onChange, items, plan, by }: { kind: "number" | "limit"; value: SourceDraft; onChange: (v: SourceDraft) => void; items: LogItemDef[]; plan: GoalPlan; by?: string }) {
  const start = plan.startOn ?? getTodayDate();
  const pick = (source?: string) => onChange({ ...value, source, ...(source === SAVINGS_SOURCE && !value.count ? { count: "added" } : {}) });
  const logItem = items.some((i) => i.id === value.source);
  return (
    <Section label="Where does the number come from?">
      <div role="radiogroup" aria-label="Where the number comes from" className="flex flex-col gap-1.5">
        {kind === "number" && (
          <>
            <Choice on={value.source === BOOKS_SOURCE} title="Books app" note="Adds 1 when you finish a book there" onPick={() => pick(BOOKS_SOURCE)}>
              <BooksPreview start={start} />
            </Choice>
            <Choice on={value.source === PIANO_SOURCE} title="Piano app" note="Adds 1 when you master a song there: both hands, full speed" onPick={() => pick(PIANO_SOURCE)} />
            <Choice on={value.source === SAVINGS_SOURCE} title="Money: savings" note="Moves when you fill in the month in Savings" onPick={() => pick(SAVINGS_SOURCE)}>
              <Accounts start={start} value={value} onChange={onChange} plan={plan} by={by} />
            </Choice>
            <Choice on={value.source === TASKS_SOURCE} title="Finished tasks" note="Adds 1 when you tick a step of this goal" onPick={() => pick(TASKS_SOURCE)} />
          </>
        )}
        {kind === "limit" && (
          <Choice on={value.source === SPENDING_SOURCE} title="Money: spending" note="Adds up one kind of spending there" onPick={() => pick(SPENDING_SOURCE)}>
            <Spending value={value} onChange={onChange} />
          </Choice>
        )}
        {items.length > 0 && (
          <Choice on={logItem} title="My day log" note="Adds up a number you already track" onPick={() => pick(items[0].id)}>
            <select value={value.source} onChange={(e) => pick(e.target.value)} aria-label="Day log item" className={`${FIELD} bg-bf-bg`}>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
          </Choice>
        )}
        <Choice on={!value.source} title="I'll type it in" note="On the goal, when something changes" onPick={() => pick(undefined)} />
      </div>
    </Section>
  );
}

const BOX = "rounded-xl bg-bf-bg px-3 py-2 text-[13px]";

function BooksPreview({ start }: { start: string }) {
  const [books, setBooks] = useState<GoalEntry[] | null>(null);
  useEffect(() => {
    let on = true;
    finishedBooks(start, true).then((b) => on && setBooks(b));
    return () => {
      on = false;
    };
  }, [start]);
  if (!books) return <p className="text-xs text-bf-muted">Looking in Books…</p>;
  return (
    <div className={BOX}>
      <p className="font-extrabold">
        Finished since {formatShortDate(start)}: {books.length}
      </p>
      {books.length > 0 && (
        <ul className="mt-1">
          {books.slice(0, 5).map((b) => (
            <li key={b.id} className="flex gap-2 py-0.5">
              <span className="min-w-0 flex-1 truncate">{b.name}</span>
              <span className="font-bfm text-[11px] text-bf-muted">{formatShortDate(b.date)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-bf-muted">Articles don&apos;t count. A paper book? Add it by hand on the goal.</p>
    </div>
  );
}

function Accounts({ start, value, onChange, plan, by }: { start: string; value: SourceDraft; onChange: (v: SourceDraft) => void; plan: GoalPlan; by?: string }) {
  const [choices, setChoices] = useState<AccountChoice[] | null | undefined>(undefined); // undefined: still looking
  const [measured, setMeasured] = useState<Measured | null>(null);
  const today = getTodayDate();
  const picked = value.accounts ?? [];
  const goal = { ...plan, ...value, start, startOn: start };
  useEffect(() => {
    let on = true;
    void import("@/lib/todos/moneyGoals").then(async (m) => {
      await m.syncMoneyGoals([{ source: SAVINGS_SOURCE, start }], today);
      if (on) setChoices(m.accountChoices(today));
    });
    return () => {
      on = false;
    };
  }, [start, today]);
  const key = picked.join();
  useEffect(() => {
    if (!choices) return;
    let on = true;
    void import("@/lib/todos/moneyGoals").then((m) => on && setMeasured(m.measureMoney(goal, today)));
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, key, value.count, start]);
  if (choices === undefined) return <p className="text-xs text-bf-muted">Looking in Money…</p>;
  if (choices === null) return <p className="text-xs text-bf-muted">Money&apos;s savings can&apos;t be read on this device right now. Try again when you&apos;re online.</p>;
  if (!choices.length) return <p className="text-xs text-bf-muted">There are no accounts in Money › Accounts yet. Add one there first.</p>;
  const toggle = (id: string) => onChange({ ...value, accounts: picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id] });
  const verdict = picked.length && plan.target ? judgeGoal({ ...goal, kind: "number", unit: "₹", by, id: "draft", name: "", createdAt: 0 }, { logs: {}, items: [], today, measured }) : null;
  return (
    <div className="flex flex-col gap-2.5">
      <fieldset className={BOX}>
        <legend className="sr-only">Which savings count?</legend>
        {choices.map((c) => (
          <label key={c.id} className="flex min-h-9 items-center gap-2.5">
            <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-current" />
            <span className="min-w-0 flex-1 break-words font-bold">{c.name}</span>
            <span className="font-bfm text-xs text-bf-muted">{fmtAmount(Math.round(c.value), "₹")}</span>
          </label>
        ))}
      </fieldset>
      <div role="group" aria-label="Count from" className="flex flex-wrap gap-1.5">
        {(["added", "saved", "balance"] as const).map((c) => (
          <button key={c} type="button" aria-pressed={(value.count ?? "added") === c} onClick={() => onChange({ ...value, count: c })} className={`min-h-9 rounded-lg px-3 text-xs font-bold ${(value.count ?? "added") === c ? "bg-bf-ink text-bf-bg" : "bg-bf-bg"}`}>
            {c === "added" ? `What I add from ${formatShortDate(start)}` : c === "saved" ? "What I put in, without growth" : "The whole balance"}
          </button>
        ))}
      </div>
      {verdict && <p className="text-sm font-extrabold">{verdict.label}</p>}
      <p className="text-xs text-bf-muted">Your balances stay in Money. The goal only remembers which accounts to look at.</p>
    </div>
  );
}

function Spending({ value, onChange }: { value: SourceDraft; onChange: (v: SourceDraft) => void }) {
  const [kinds, setKinds] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    let on = true;
    void import("@/lib/todos/moneyGoals").then((m) => on && setKinds(m.spendingChoices()));
    return () => {
      on = false;
    };
  }, []);
  return (
    <div className="flex flex-col gap-1.5">
      <select value={value.category ?? ""} onChange={(e) => onChange({ ...value, category: e.target.value || undefined })} aria-label="Kind of spending" className={`${FIELD} bg-bf-bg`}>
        <option value="">Which kind?</option>
        {kinds.map((k) => (
          <option key={k.id} value={k.id}>
            {k.label}
          </option>
        ))}
      </select>
      <p className="text-xs text-bf-muted">Your payments stay in Money. The goal only remembers which kind to add up.</p>
    </div>
  );
}
