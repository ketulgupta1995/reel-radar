import { deleteDoc, flushUsage, readDoc, writeDoc } from "@/lib/docStore";
import { calendarLinkOk, eventsOn, parseIcs, zoneOk, type CalEvent, type Raw } from "@/lib/todos/calendarIcs";
import { googleEventsOn } from "@/lib/todos/googleCalendar";
import { readGoogleDoc } from "@/lib/todos/googleCalendarDoc";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

// The read-only Google Calendar link: the "secret address in iCal format", kept as one encrypted doc
// (calendar-link, { url }). GET ?date=YYYY-MM-DD&tz=Zone returns that day's events. The feed is fetched
// here, never by the browser, and parsed once per instance, then kept for 15 minutes. The saved link is
// re-read after a minute, so a change made through another instance reaches this one. The link is
// never returned or logged. The day's events also include the calendars ticked under the Google sign-in
// (google-calendar, see /api/calendar/google): an event on both shows twice, as it would in two feeds.

const KEY = "calendar-link";
const TTL = 15 * 60 * 1000;
const LINK_TTL = 60 * 1000;
const FETCH_MS = 8000;
const MAX_FEED = 5_000_000; // characters
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const noStore = { "Cache-Control": "no-store" };

let link: { url: string | null; at: number } | null = null; // the stored link as last read on this instance
let feed: { url: string; at: number; raws: Raw[] } | null = null;

async function storedLink(): Promise<string | null> {
  if (!link || Date.now() - link.at >= LINK_TTL) {
    const doc = await readDoc(KEY);
    const url = doc && "data" in doc ? (doc.data as { url?: unknown }).url : undefined;
    link = { url: typeof url === "string" ? url : null, at: Date.now() };
  }
  return link.url;
}

async function eventsFeed(url: string): Promise<Raw[]> {
  if (feed && feed.url === url && Date.now() - feed.at < TTL) return feed.raws;
  // A redirect counts as a failure: the link must answer where it was saved.
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(FETCH_MS), headers: { Accept: "text/calendar" } });
  if (!res.ok) throw new Error(`calendar feed ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_FEED) throw new Error("calendar feed too large");
  const raws = parseIcs(text);
  feed = { url, at: Date.now(), raws };
  return raws;
}

// GET /api/calendar: without a date, whether a link is saved; with ?date and ?tz, the day's events.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date");
  const tz = searchParams.get("tz");
  try {
    if (!date) return Response.json({ configured: Boolean(await storedLink()) }, { headers: noStore });
    if (!DATE.test(date) || !tz || !zoneOk(tz)) return Response.json({ error: "Bad date or time zone" }, { status: 400, headers: noStore });
    const [url, google] = await Promise.all([storedLink(), readGoogleDoc()]);
    const sources: Promise<CalEvent[]>[] = [];
    if (url) sources.push(eventsFeed(url).then((raws) => eventsOn(raws, date, tz)));
    if (google?.refreshToken && google.calendars?.length) sources.push(googleEventsOn(google, date, tz));
    if (!sources.length) return Response.json({ configured: false, events: [] }, { headers: noStore });
    // One source failing still shows the other's events; only when every one fails is it an error.
    const results = await Promise.allSettled(sources);
    const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    for (const r of results) if (r.status === "rejected") console.error("[Calendar API] A source failed", r.reason instanceof Error ? r.reason.name : "unknown");
    if (!ok.length) throw new Error("every calendar source failed");
    const events = ok.flat().sort((a, b) => (a.allDay ? (b.allDay ? 0 : -1) : b.allDay ? 1 : a.start - b.start));
    return Response.json({ configured: true, events }, { headers: noStore }); // the page keeps its own copy, which Save and Disconnect clear
  } catch (err) {
    console.error("[Calendar API] Read failed", err instanceof Error ? err.name : "unknown");
    return Response.json({ error: "Couldn't load the calendar" }, { status: 502, headers: noStore });
  } finally {
    await flushUsage();
  }
}

// PUT /api/calendar with { url }: save the link (encrypted, like the Money docs).
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (!calendarLinkOk(url)) return Response.json({ error: "That isn't a Google Calendar iCal address" }, { status: 400, headers: noStore });
  try {
    await writeDoc(KEY, { url });
    link = { url, at: Date.now() };
    feed = null;
    return Response.json({ ok: true }, { headers: noStore });
  } catch (err) {
    console.error("[Calendar API] Save failed", err instanceof Error ? err.name : "unknown");
    return Response.json({ error: "Couldn't save the link" }, { status: 500, headers: noStore });
  } finally {
    await flushUsage(true);
  }
}

// DELETE /api/calendar: forget the link.
export async function DELETE() {
  try {
    await deleteDoc(KEY);
    link = { url: null, at: Date.now() };
    feed = null;
    return Response.json({ ok: true }, { headers: noStore });
  } catch (err) {
    console.error("[Calendar API] Delete failed", err instanceof Error ? err.name : "unknown");
    return Response.json({ error: "Couldn't remove the link" }, { status: 500, headers: noStore });
  } finally {
    await flushUsage(true);
  }
}
