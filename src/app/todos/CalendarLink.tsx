"use client";

import { useEffect, useState } from "react";
import type { CalEvent } from "@/lib/todos/calendarIcs";
import { getTodayDate } from "@/lib/todos/todos";

// Google Calendar, read-only: Settings › Google Calendar keeps the secret iCal address on the server
// (encrypted), and the timeline shows that day's events as grey blocks. The address never comes back
// to the page once saved.

const PANEL = "rounded-[16px] bg-bf-s1 p-3.5";
const FIELD = "min-w-0 flex-1 rounded-lg bg-bf-s2 px-2.5 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
const PRIMARY = "shrink-0 rounded-[10px] bg-bf-ink px-3.5 py-2 text-xs font-black uppercase text-bf-bg disabled:opacity-40";
const NOTE = "mt-2.5 font-bfm text-[11px] text-bf-muted";
export const CALENDAR_TTL = 60 * 60 * 1000; // the calendar is read at most once an hour per day shown
const CACHE_KEY = "reel-radar-calendar-cache"; // this device only, not synced
const REFRESH_EVENT = "calendar-refresh";

// The day's events, kept an hour per day and zone, in memory and in localStorage so a reload doesn't read again.
// Saving or removing the link, changing calendars, or Sync now clears them.
type Entry = { at: number; events: CalEvent[] };
let cache: Map<string, Entry> | null = null;
function entries(): Map<string, Entry> {
  if (cache) return cache;
  cache = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") as Record<string, Entry>;
    for (const [k, v] of Object.entries(saved)) if (v && typeof v.at === "number" && Array.isArray(v.events)) cache.set(k, v);
  } catch {}
  return cache;
}
function persist() {
  const now = Date.now();
  const map = entries();
  map.forEach((v, k) => now - v.at >= CALENDAR_TTL && map.delete(k));
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {}
}
export function clearCalendarCache() {
  cache = new Map();
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {}
}
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const fresh = (key: string) => {
  const hit = entries().get(key);
  return hit && Date.now() - hit.at < CALENDAR_TTL ? hit : null;
};

// Reads `date`'s events from the server and keeps them. null when the server can't be reached (tried again next time).
async function readDay(date: string): Promise<CalEvent[] | null> {
  const tz = zone();
  const body = await fetch(`/api/calendar?date=${date}&tz=${encodeURIComponent(tz)}`)
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
  if (!body) return null;
  const list: CalEvent[] = body.configured ? body.events : [];
  entries().set(`${date}|${tz}`, { at: Date.now(), events: list });
  persist();
  return list;
}

// The events of several days, for the week's plan: what's kept is used, and only days not read in the last hour are asked for.
export const eventsOnDays = (dates: string[]): Promise<Record<string, CalEvent[]>> =>
  Promise.all(dates.map(async (d) => [d, fresh(`${d}|${zone()}`)?.events ?? (await readDay(d)) ?? []] as const)).then(Object.fromEntries);

// Settings › Sync now: reads today's events again (one request) and has every open timeline show them.
export async function syncCalendarNow(date: string): Promise<boolean> {
  clearCalendarCache();
  const ok = (await readDay(date)) !== null;
  window.dispatchEvent(new Event(REFRESH_EVENT));
  return ok;
}

// The events on `date` (YYYY-MM-DD) for the timeline. Empty when no calendar is connected or it can't be read.
// While the page stays open it looks again once the hour is up.
export function useCalendarEvents(date: string | null): CalEvent[] {
  // Tagged with their day, so the last day's events never show on the next while it loads.
  const [shown, setShown] = useState<{ date: string; events: CalEvent[] } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    const id = setInterval(again, CALENDAR_TTL);
    window.addEventListener(REFRESH_EVENT, again);
    return () => {
      clearInterval(id);
      window.removeEventListener(REFRESH_EVENT, again);
    };
  }, []);
  useEffect(() => {
    if (!date) return;
    const hit = fresh(`${date}|${zone()}`);
    if (hit) return setShown({ date, events: hit.events });
    let live = true;
    // A failed read keeps what this day already shows (an hourly re-read while offline), else nothing.
    readDay(date).then((list) => live && setShown((old) => ({ date, events: list ?? (old?.date === date ? old.events : []) })));
    return () => {
      live = false;
    };
  }, [date, tick]);
  return shown && shown.date === date ? shown.events : NONE;
}
const NONE: CalEvent[] = [];

// Settings › Google Calendar: read the calendar now instead of waiting for the hour. New events become tasks on Today.
export function CalendarSync() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const sync = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await syncCalendarNow(getTodayDate());
    setBusy(false);
    setMessage(ok ? `Synced at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` : "Couldn't reach the calendar. Try again later.");
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={sync} disabled={busy} className="shrink-0 rounded-[10px] bg-bf-s2 px-3 py-2 text-xs font-black uppercase disabled:opacity-40">
        {busy ? "Syncing…" : "Sync now"}
      </button>
      <span role="status" className="font-bfm text-[11px] text-bf-muted">
        {message ?? "The calendar is read once an hour."}
      </span>
    </div>
  );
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
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="font-bfm text-[12px] font-bold">Connected. Your events show on the timeline as grey blocks.</p>
            <button onClick={remove} disabled={busy} className="shrink-0 rounded-[10px] bg-bf-s2 px-3 py-2 text-xs font-black uppercase text-bf-late disabled:opacity-40">
              Disconnect
            </button>
          </div>
          <CalendarSync />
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
