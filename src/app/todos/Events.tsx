"use client";

import { useEffect, useState } from "react";
import { makePrepTasks, movePrepTasks } from "@/lib/todos/eventPrep";
import { MAX_PREP, isMade, isPast, nextDate, prepDay, prepIdeas, upcoming, type PlannerEvent, type PrepStep, type Upcoming } from "@/lib/todos/plannerEvents";
import { MAX_EVENT_NAME, MAX_PREP_TEXT, deleteEvent, loadEvents, saveEvent, useEvents } from "@/lib/todos/plannerSettings";
import { getTodayDate, syncPlanner } from "@/lib/todos/todos";
import { HalfRow, Halves } from "./Halves";
import { formatDate, formatShortDate } from "./planner";
import { Icon } from "./Icon";

// Countdown events: Plans → Events to add, change and delete them, and the heads-up on Today shows them.

const FIELD = "min-w-0 rounded-lg bg-bf-s2 px-2 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
const away = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
const title = (e: PlannerEvent) => `${e.emoji ? `${e.emoji} ` : ""}${e.name}`;

// How long before the event a step becomes a task.
const BEFORE = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 120, 180];
const beforeLabel = (n: number) => (n === 0 ? "on the day" : n === 1 ? "1 day before" : n % 30 === 0 ? `${n / 30} month${n === 30 ? "" : "s"} before` : n % 7 === 0 ? `${n / 7} week${n === 7 ? "" : "s"} before` : `${n} days before`);

type Draft = { id?: string; name: string; date: string; emoji: string; yearly: boolean; prep: PrepStep[] };
const blank = (): Draft => ({ name: "", date: "", emoji: "", yearly: false, prep: [] });

// Plans → Events. `split` (a laptop) has them as rows beside the picked one; the form takes that half only for a new event
// (`adding`, from Plans' header), a change, or when there are none.
export function Events({ split = false, adding = false, onAdding }: { split?: boolean; adding?: boolean; onAdding?: (on: boolean) => void } = {}) {
  const events = useEvents();
  const [draft, setDraft] = useState<Draft>(blank);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState("");
  const today = getTodayDate();
  const coming = upcoming(events, today);
  const past = events.filter((e) => isPast(e, today)).reverse();

  // New event starts from an empty form, even while another one is being changed.
  useEffect(() => {
    if (adding) setDraft(blank());
  }, [adding]);
  const stop = () => {
    setDraft(blank());
    setError("");
    onAdding?.(false);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const prep = draft.prep.filter((s) => s.text.trim());
    const problem = saveEvent({ ...draft, emoji: draft.emoji || undefined, prep });
    setError(problem ?? "");
    setNote("");
    if (problem) return;
    const saved = draft.id ?? loadEvents().find((x) => !events.some((old) => old.id === x.id))?.id;
    if (saved) setPicked(saved);
    stop();
    if (prep.length) void ready(draft.id);
  };
  // Steps whose day has already come go on today's list now; the rest wait for theirs. A changed event moves the
  // deadline of the tasks it already made. Offline, both wait for the next time the planner opens on today.
  const ready = async (id?: string) => {
    if ((await syncPlanner([today])) === null) return;
    const changed = id && loadEvents().find((e) => e.id === id);
    if (changed) movePrepTasks(changed, nextDate(changed, today));
    const made = makePrepTasks(today);
    if (made.length) setNote(`On today's list now: ${made.map((t) => t.text).join(", ")}`);
  };
  const setStep = (id: string, change: Partial<PrepStep>) => setDraft((d) => ({ ...d, prep: d.prep.map((s) => (s.id === id ? { ...s, ...change } : s)) }));
  const addStep = (text: string, before: number) => setDraft((d) => ({ ...d, prep: [...d.prep, { id: crypto.randomUUID(), text, before }] }));
  const ideas = prepIdeas(draft.name, draft.emoji, draft.prep.map((s) => s.text));
  const edit = (e: PlannerEvent) => {
    onAdding?.(false);
    setError("");
    setNote("");
    setDraft({ id: e.id, name: e.name, date: e.date, emoji: e.emoji ?? "", yearly: !!e.yearly, prep: e.prep ?? [] });
  };

  const form = (
      <form onSubmit={submit} aria-label={draft.id ? "Change event" : "New event"} className={split ? "flex flex-col gap-3" : "flex flex-col gap-2 rounded-2xl bg-bf-s1 p-3"}>
        {split && <h3 className="text-[26px] font-black leading-tight [font-stretch:110%]">{draft.id ? "Change event" : "New event"}</h3>}
        <div className="flex gap-2">
          <input value={draft.emoji} onChange={(e) => setDraft({ ...draft, emoji: e.target.value })} placeholder="🎂" aria-label="Emoji" maxLength={8} className={`${FIELD} w-12 text-center`} />
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Goa trip, Mom's birthday…" aria-label="Event name" maxLength={MAX_EVENT_NAME} className={`${FIELD} flex-1`} />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} aria-label="Event date" className={FIELD} />
          <label className="flex items-center gap-1.5 text-sm font-semibold">
            <input type="checkbox" checked={draft.yearly} onChange={(e) => setDraft({ ...draft, yearly: e.target.checked })} />
            Every year
          </label>
        </div>
        {(draft.name.trim() || draft.prep.length > 0) && (
          <fieldset className="flex min-w-0 flex-col gap-1.5 border-t border-bf-line pt-2">
            <legend className="sr-only">Get ready</legend>
            <p className="text-xs text-bf-muted">
              <b className="text-bf-ink">Get ready.</b> Each step comes up in Today on its day.
            </p>
            {draft.prep.map((s, i) => (
              <div key={s.id} className="flex items-center gap-1">
                <input value={s.text} onChange={(e) => setStep(s.id, { text: e.target.value })} placeholder="What to do" aria-label={`Step ${i + 1}`} maxLength={MAX_PREP_TEXT} className={`${FIELD} flex-1`} />
                <select value={s.before} onChange={(e) => setStep(s.id, { before: Number(e.target.value) })} aria-label={`When to do step ${i + 1}`} className={`${FIELD} w-[142px] shrink-0`}>
                  {[...new Set([...BEFORE, s.before])]
                    .sort((a, b) => a - b)
                    .map((n) => (
                      <option key={n} value={n}>
                        {beforeLabel(n)}
                      </option>
                    ))}
                </select>
                <button type="button" onClick={() => setDraft({ ...draft, prep: draft.prep.filter((x) => x.id !== s.id) })} aria-label={`Remove step ${i + 1}`} className="min-h-9 shrink-0 px-2 opacity-60">
                  <Icon name="x" />
                </button>
              </div>
            ))}
            {draft.prep.length < MAX_PREP && (
              <div className="flex flex-wrap gap-1.5">
                {ideas.map((i) => (
                  <button key={i.text} type="button" onClick={() => addStep(i.text, i.before)} className="min-h-9 rounded-lg bg-bf-s2 px-2.5 text-left text-xs font-bold">
                    + {i.text} <span className="font-medium text-bf-muted">{beforeLabel(i.before)}</span>
                  </button>
                ))}
                <button type="button" onClick={() => addStep("", 7)} className="min-h-9 rounded-lg border border-dashed border-bf-line px-2.5 text-xs font-bold text-bf-muted">
                  + My own step
                </button>
              </div>
            )}
          </fieldset>
        )}
        <div className="flex justify-end">
          <span className="flex gap-1.5">
            {(draft.id || adding) && (
              <button type="button" onClick={stop} className="rounded-lg bg-bf-s2 px-3 py-2 text-[13px] font-bold">
                Cancel
              </button>
            )}
            <button type="submit" className="rounded-lg bg-bf-ink px-3 py-2 text-[13px] font-bold text-bf-bg">
              {draft.id ? "Save" : "Add event"}
            </button>
          </span>
        </div>
        {error && (
          <p role="alert" className="text-xs text-bf-late">
            {error}
          </p>
        )}
      </form>
  );
  const status = note && (
        <p role="status" className="text-sm font-semibold">
          {note}
        </p>
      );

  if (split) {
    const all: Upcoming[] = [...coming, ...past.map((e) => ({ event: e, date: e.date, days: -1 }))];
    const open = all.find((u) => u.event.id === picked) ?? coming[0];
    const showForm = adding || !!draft.id || !open;
    const row = (u: Upcoming) => (
      <li key={u.event.id}>
        <HalfRow
          on={!showForm && u.event.id === open?.event.id}
          onClick={() => {
            stop();
            setNote("");
            setPicked(u.event.id);
          }}
        >
          <span className="w-14 shrink-0 text-center">
            {u.days < 0 ? (
              <span aria-hidden className="text-xl">{u.event.emoji ?? <Icon name="calendar" />}</span>
            ) : u.days === 0 ? (
              <b className="text-[13px] font-extrabold">Today</b>
            ) : (
              <>
                <b className="block text-[22px] font-black leading-none tabular-nums [font-stretch:110%]">{u.days}</b>
                <span className="text-xs text-bf-muted">{u.days === 1 ? "day" : "days"}</span>
              </>
            )}
          </span>
          <span className="min-w-0 flex-1 break-words text-[15px] font-extrabold leading-tight">{u.days < 0 ? u.event.name : title(u.event)}</span>
          <span className="shrink-0 text-[13px] text-bf-muted">{formatShortDate(u.date)}</span>
        </HalfRow>
      </li>
    );
    return (
      <Halves
        label={showForm ? (draft.id ? "Change event" : "New event") : "Picked event"}
        open={showForm ? "form" : open?.event.id}
        left={
          <>
            {coming.length > 0 ? (
              <ul aria-label="Events" className="flex flex-col gap-2">
                {coming.map(row)}
              </ul>
            ) : (
              <p className="rounded-2xl border-2 border-dashed border-bf-line p-8 text-center text-sm text-bf-muted">Nothing coming up. Add a trip, a birthday or a deadline to count down to.</p>
            )}
            {past.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer font-bfm text-[11px] uppercase tracking-[.06em] text-bf-muted">Past · {past.length}</summary>
                <ul aria-label="Past events" className="mt-2 flex flex-col gap-2">
                  {past.map((e) => row({ event: e, date: e.date, days: -1 }))}
                </ul>
              </details>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {showForm ? form : <PickedEvent key={open.event.id} u={open} onEdit={edit} onSteps={() => void ready(open.event.id)} />}
          {status}
        </div>
      </Halves>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {form}

      {status}

      {coming.length === 0 && !past.length ? (
        <p className="rounded-2xl border-2 border-dashed border-bf-line p-8 text-center text-sm text-bf-muted">No events yet. Add a trip, a birthday or a deadline to count down to.</p>
      ) : (
        <ul aria-label="Events" className="flex flex-col gap-1.5">
          {coming.map((u) => (
            <EventRow key={u.event.id} u={u} onEdit={edit} />
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-bfm text-[11px] uppercase tracking-[.06em] text-bf-muted">Past · {past.length}</summary>
          <ul aria-label="Past events" className="mt-2 flex flex-col gap-1.5">
            {past.map((e) => (
              <EventRow key={e.id} u={{ event: e, date: e.date, days: -1 }} onEdit={edit} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// The picked event in the right half: when it is, its steps with a line to add one, and Edit and Delete.
function PickedEvent({ u, onEdit, onSteps }: { u: Upcoming; onEdit: (e: PlannerEvent) => void; onSteps: () => void }) {
  const e = u.event;
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState("");
  const [before, setBefore] = useState(7);
  const steps = [...(e.prep ?? [])].sort((a, b) => b.before - a.before);
  const button = "min-h-9 rounded-lg bg-bf-s2 px-3 text-xs font-extrabold";
  const add = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!text.trim() || saveEvent({ ...e, prep: [...(e.prep ?? []), { id: crypto.randomUUID(), text: text.trim(), before }] })) return;
    setText("");
    onSteps();
  };
  return (
    <>
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 break-words text-[26px] font-black leading-tight [font-stretch:110%]">{title(e)}</h3>
        <button onClick={() => onEdit(e)} aria-label={`Change ${title(e)}`} className={button}>
          Edit
        </button>
        <button onClick={() => (confirming ? deleteEvent(e.id) : setConfirming(true))} aria-label={`${confirming ? "Really delete" : "Delete"} ${title(e)}`} className={`${button} ${confirming ? "text-bf-late" : ""}`}>
          {confirming ? "Really delete?" : "Delete"}
        </button>
      </div>
      <div>
        <p className="text-[17px] font-extrabold first-letter:uppercase">{u.days < 0 ? "Past" : away(u.days)}</p>
        <p className="text-[13px] text-bf-muted">
          {formatDate(u.date)}
          {e.yearly ? " · every year" : ""}
        </p>
      </div>
      {u.days >= 0 && (
        <section aria-label="Get ready" className="flex flex-col gap-2">
          <h4 className="text-[13px] font-black [font-stretch:110%]">Get ready</h4>
          <p className="text-[13px] text-bf-muted">Each step comes up in Today on its day.</p>
          {steps.length > 0 && (
            <ul>
              {steps.map((s) => (
                <li key={s.id} className="flex justify-between gap-3 border-b border-bf-line py-2 text-sm font-semibold">
                  <span className="min-w-0 break-words">{s.text}</span>
                  <span className="shrink-0 text-xs font-normal text-bf-muted">{isMade(s, u.date) ? "in your tasks" : formatShortDate(prepDay(s, u.date))}</span>
                </li>
              ))}
            </ul>
          )}
          {steps.length < MAX_PREP && (
            <form onSubmit={add} aria-label="Add a step" className="flex gap-2">
              <input value={text} onChange={(ev) => setText(ev.target.value)} placeholder="Add a step, like: Book the hotel" aria-label="New step" maxLength={MAX_PREP_TEXT} className={`${FIELD} flex-1`} />
              <select value={before} onChange={(ev) => setBefore(Number(ev.target.value))} aria-label="When to do the new step" className={`${FIELD} w-[142px] shrink-0`}>
                {BEFORE.map((n) => (
                  <option key={n} value={n}>
                    {beforeLabel(n)}
                  </option>
                ))}
              </select>
              <button type="submit" className={button}>
                Add
              </button>
            </form>
          )}
        </section>
      )}
    </>
  );
}

function EventRow({ u, onEdit }: { u: Upcoming; onEdit: (e: PlannerEvent) => void }) {
  const e = u.event;
  return (
    <li className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${u.days === 0 ? "bg-gold text-bf-ontag" : "bg-bf-s1"}`}>
      <span aria-hidden className="text-xl">
        {e.emoji ?? <Icon name="calendar" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words font-extrabold leading-tight">{e.name}</span>
        <span className="block text-xs opacity-70">
          {formatShortDate(u.date)}
          {e.yearly ? " · every year" : ""}
          {u.days === 0 ? ` · ${away(u.days)}` : ""}
        </span>
        {u.days >= 0 && !!e.prep?.length && (
          <span className="mt-0.5 block break-words text-xs">
            {[...e.prep]
              .sort((a, b) => b.before - a.before)
              .map((s) => `${s.text} (${isMade(s, u.date) ? "in your tasks" : formatShortDate(prepDay(s, u.date))})`)
              .join(" · ")}
          </span>
        )}
      </span>
      {u.days > 0 && <span className="shrink-0 text-sm font-bold tabular-nums">{away(u.days)}</span>}
      <button onClick={() => onEdit(e)} aria-label={`Change ${title(e)}`} className="rounded-lg px-2 py-1 text-xs font-bold underline">
        Edit
      </button>
      <button onClick={() => deleteEvent(e.id)} aria-label={`Delete ${title(e)}`} className="px-1 opacity-60">
        <Icon name="x" />
      </button>
    </li>
  );
}
