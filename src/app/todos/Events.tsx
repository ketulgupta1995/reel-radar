"use client";

import { useState } from "react";
import { forToday, isPast, upcoming, type PlannerEvent, type Upcoming } from "@/lib/plannerEvents";
import { MAX_EVENT_NAME, deleteEvent, saveEvent, useEvents } from "@/lib/plannerSettings";
import { getTodayDate } from "@/lib/todos";
import { formatShortDate } from "./planner";

// Countdown events: Plans → Events to add, change and delete them, and the strip Today shows.

const FIELD = "min-w-0 rounded-lg bg-bf-s2 px-2 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
const away = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);
const title = (e: PlannerEvent) => `${e.emoji ? `${e.emoji} ` : ""}${e.name}`;

// Today: a highlighted card for each event falling on the day shown, and the next few within 30 days.
export function EventsStrip({ date }: { date: string }) {
  const events = useEvents();
  const { today, soon } = forToday(events, date);
  if (!today.length && !soon.length) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {today.map((u) => (
        <section key={u.event.id} aria-label={`Today: ${u.event.name}`} className="rounded-[14px] bg-gold px-3.5 py-2.5 text-bf-ontag">
          <span className="font-bfm text-[10.5px] font-bold uppercase tracking-[.08em] opacity-70">Today</span>
          <div className="text-lg font-black [font-stretch:110%]">
            {u.event.name} {u.event.emoji}
          </div>
        </section>
      ))}
      {soon.length > 0 && (
        <p aria-label="Coming up" className="flex flex-wrap gap-x-3 gap-y-0.5 px-0.5 font-bfm text-[11.5px] font-bold">
          {soon.map((u) => (
            <span key={u.event.id} title={`${u.event.name}, ${formatShortDate(u.date)}`}>
              {u.event.emoji ?? "📅"} {u.event.name} <span className="text-bf-muted">{u.days}d</span>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

type Draft = { id?: string; name: string; date: string; emoji: string; yearly: boolean };
const blank = (): Draft => ({ name: "", date: "", emoji: "", yearly: false });

// Plans → Events.
export function Events() {
  const events = useEvents();
  const [draft, setDraft] = useState<Draft>(blank);
  const [error, setError] = useState("");
  const today = getTodayDate();
  const coming = upcoming(events, today);
  const past = events.filter((e) => isPast(e, today)).reverse();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = saveEvent({ ...draft, emoji: draft.emoji || undefined });
    setError(problem ?? "");
    if (!problem) setDraft(blank());
  };
  const edit = (e: PlannerEvent) => {
    setError("");
    setDraft({ id: e.id, name: e.name, date: e.date, emoji: e.emoji ?? "", yearly: !!e.yearly });
  };

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={submit} aria-label={draft.id ? "Change event" : "New event"} className="flex flex-col gap-2 rounded-[16px] bg-bf-s1 p-3">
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
          <span className="ml-auto flex gap-1.5">
            {draft.id && (
              <button type="button" onClick={() => setDraft(blank())} className="rounded-[10px] bg-bf-s2 px-3 py-2 text-[13px] font-bold">
                Cancel
              </button>
            )}
            <button type="submit" className="rounded-[10px] bg-bf-ink px-3 py-2 text-[13px] font-bold text-bf-bg">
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

      {coming.length === 0 && !past.length ? (
        <p className="rounded-[16px] border-2 border-dashed border-bf-line p-8 text-center text-sm text-bf-muted">No events yet. Add a trip, a birthday or a deadline to count down to.</p>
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

function EventRow({ u, onEdit }: { u: Upcoming; onEdit: (e: PlannerEvent) => void }) {
  const e = u.event;
  return (
    <li className={`flex items-center gap-3 rounded-[12px] px-3 py-2.5 ${u.days === 0 ? "bg-gold text-bf-ontag" : "bg-bf-s1"}`}>
      <span aria-hidden className="text-xl">
        {e.emoji ?? "📅"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-extrabold">{e.name}</span>
        <span className="block font-bfm text-[11px] opacity-70">
          {formatShortDate(u.date)}
          {e.yearly ? " · every year" : ""}
          {u.days >= 0 ? ` · ${away(u.days)}` : ""}
        </span>
      </span>
      {u.days > 0 && <span className="font-bfm text-lg font-black tabular-nums">{u.days}d</span>}
      <button onClick={() => onEdit(e)} aria-label={`Change ${title(e)}`} className="rounded-lg px-2 py-1 text-xs font-bold underline">
        Edit
      </button>
      <button onClick={() => deleteEvent(e.id)} aria-label={`Delete ${title(e)}`} className="px-1 opacity-60">
        ✕
      </button>
    </li>
  );
}
