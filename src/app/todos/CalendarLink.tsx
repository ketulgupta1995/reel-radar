"use client";

import { useEffect, useState } from "react";
import type { CalEvent } from "@/lib/calendarIcs";

// Google Calendar, read-only: Settings › Google Calendar keeps the secret iCal address on the server
// (encrypted), and the timeline shows that day's events as grey blocks. The address never comes back
// to the page once saved.

const PANEL = "rounded-[16px] bg-bf-s1 p-3.5";
const FIELD = "min-w-0 flex-1 rounded-lg bg-bf-s2 px-2.5 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
const PRIMARY = "shrink-0 rounded-[10px] bg-bf-ink px-3.5 py-2 text-xs font-black uppercase text-bf-bg disabled:opacity-40";
const NOTE = "mt-2.5 font-bfm text-[11px] text-bf-muted";
const TEN_MINUTES = 10 * 60 * 1000;

// The day's events are kept in the page for ten minutes per day and zone; saving or removing the link clears them.
const cache = new Map<string, { at: number; events: CalEvent[] }>();
export function clearCalendarCache() {
  cache.clear();
}

// The events on `date` (YYYY-MM-DD) for the timeline. Empty when no link is saved or the calendar can't be read.
export function useCalendarEvents(date: string | null): CalEvent[] {
  const [events, setEvents] = useState<CalEvent[]>([]);
  useEffect(() => {
    if (!date) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const key = `${date}|${tz}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TEN_MINUTES) {
      setEvents(hit.events);
      return;
    }
    let live = true;
    setEvents([]); // not the last day's events while this one loads
    fetch(`/api/calendar?date=${date}&tz=${encodeURIComponent(tz)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!live) return;
        const list: CalEvent[] = body?.configured ? body.events : [];
        if (body) cache.set(key, { at: Date.now(), events: list }); // a failed read is tried again next time
        setEvents(list);
      })
      .catch(() => live && setEvents([]));
    return () => {
      live = false;
    };
  }, [date]);
  return events;
}

type State = "checking" | "off" | "on";

export function CalendarLink() {
  const [state, setState] = useState<State>("checking");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/calendar")
      .then((res) => res.json())
      .then((body) => setState(body.configured ? "on" : "off"))
      .catch(() => {
        setState("off");
        setMessage("Couldn't reach the server.");
      });
  }, []);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const res = await fetch("/api/calendar", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: address }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      clearCalendarCache();
      setAddress("");
      setState("on");
      setMessage("Connected. Events show on the timeline.");
      return;
    }
    const body = await res?.json().catch(() => null);
    setMessage(body?.error ?? "Couldn't reach the server.");
  };

  const remove = async () => {
    setBusy(true);
    const res = await fetch("/api/calendar", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      clearCalendarCache();
      setState("off");
      setMessage("Disconnected.");
    } else setMessage("Couldn't reach the server.");
  };

  return (
    <section aria-label="Google Calendar" className={PANEL}>
      {state === "on" ? (
        <div className="flex items-center justify-between gap-3">
          <p className="font-bfm text-[12px] font-bold">Connected. Your events show on the timeline as grey blocks.</p>
          <button onClick={remove} disabled={busy} className="shrink-0 rounded-[10px] bg-bf-s2 px-3 py-2 text-xs font-black uppercase text-bf-late disabled:opacity-40">
            Disconnect
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (address.trim()) save();
          }}
          className="flex flex-col gap-2"
        >
          <label htmlFor="calendar-address" className="font-bfm text-[12px] font-bold">
            Secret address in iCal format
          </label>
          <div className="flex gap-2">
            <input id="calendar-address" type="url" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…" disabled={state === "checking"} className={FIELD} />
            <button type="submit" disabled={busy || state === "checking" || !address.trim()} className={PRIMARY}>
              Save
            </button>
          </div>
        </form>
      )}
      <p className={NOTE}>
        In Google Calendar, open the calendar's settings, scroll to “Integrate calendar”, and copy “Secret address in iCal format”. Anyone with that address can read the calendar, so it is stored encrypted on the server and never shown here again. Events are read only: nothing is written back to Google.
      </p>
      {message && (
        <p role="status" className="mt-2 font-bfm text-[11px] font-bold">
          {message}
        </p>
      )}
    </section>
  );
}
