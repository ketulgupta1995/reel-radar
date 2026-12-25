import { dayBounds, type CalEvent } from "@/lib/todos/calendarIcs";

// Google Calendar through OAuth, read only (no Node imports, so the page can use the constants too).
// Settings › Google Calendar keeps the OAuth client's ID and secret, the refresh token Google gives back
// when you sign in, and the calendars you ticked, all in one encrypted doc (google-calendar, see
// googleCalendarDoc.ts). Any calendar the signed-in account can see works, including ones shared with it.

export const GOOGLE_DOC = "google-calendar";
export const CALLBACK_PATH = "/api/calendar/google/callback";
export const STATE_COOKIE = "google_oauth_state";

// tags: the planner tag id for each calendar whose events should become tasks with that tag.
export type GoogleDoc = { clientId: string; clientSecret: string; refreshToken?: string; calendars?: string[]; tags?: Record<string, string> };
export type GoogleCalendar = { id: string; name: string; selected: boolean; primary: boolean };

const SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";
const FETCH_MS = 8000;

// Google no longer accepts the refresh token (revoked, or a Testing app's seven days ran out): connect again.
export class GoogleAuthError extends Error {
  constructor() {
    super("Google ended the connection");
  }
}

export const clientIdOk = (id: string) => /^[\w-]+\.apps\.googleusercontent\.com$/.test(id);

const post = (url: string, form: Record<string, string>) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form), signal: AbortSignal.timeout(FETCH_MS) });

// Where to send the browser to sign in. prompt=consent so Google always hands back a refresh token.
export function authUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", include_granted_scopes: "true", state });
  return `${AUTH_URL}?${q}`;
}

// Trade the code from the sign-in for a refresh token.
export async function exchangeCode(doc: GoogleDoc, code: string, redirectUri: string): Promise<string> {
  const res = await post(TOKEN_URL, { code, client_id: doc.clientId, client_secret: doc.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" });
  const body = (await res.json().catch(() => null)) as { refresh_token?: string; error?: string } | null;
  if (!res.ok || !body?.refresh_token) throw new Error(`token exchange failed: ${body?.error ?? res.status}`);
  return body.refresh_token;
}

// Best effort: tell Google to forget the refresh token.
export async function revoke(token: string): Promise<void> {
  await post(REVOKE_URL, { token }).catch(() => undefined);
}

// Access tokens last an hour; each instance keeps the one it last got for a refresh token.
const tokens = new Map<string, { token: string; until: number }>();
export function clearGoogleTokens() {
  tokens.clear();
}

async function accessToken(doc: GoogleDoc): Promise<string> {
  const refresh = doc.refreshToken;
  if (!refresh) throw new GoogleAuthError();
  const hit = tokens.get(refresh);
  if (hit && Date.now() < hit.until) return hit.token;
  const res = await post(TOKEN_URL, { client_id: doc.clientId, client_secret: doc.clientSecret, refresh_token: refresh, grant_type: "refresh_token" });
  const body = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error?: string } | null;
  if (body?.error === "invalid_grant" || body?.error === "invalid_client" || body?.error === "unauthorized_client") throw new GoogleAuthError();
  if (!res.ok || !body?.access_token) throw new Error(`token refresh failed: ${res.status}`);
  tokens.set(refresh, { token: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 3600) - 120) * 1000 });
  return body.access_token;
}

async function api<T>(doc: GoogleDoc, path: string, query: Record<string, string>): Promise<T> {
  const token = await accessToken(doc);
  const res = await fetch(`${API}${path}?${new URLSearchParams(query)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(FETCH_MS) });
  if (res.status === 401) {
    tokens.delete(doc.refreshToken!);
    throw new GoogleAuthError();
  }
  if (!res.ok) throw new Error(`calendar api ${res.status}`);
  return (await res.json()) as T;
}

type ListPage = { items?: { id: string; summary?: string; summaryOverride?: string; selected?: boolean; primary?: boolean }[]; nextPageToken?: string };

// Every calendar the account can see: its own and the ones shared with it. `selected` is whether
// Google Calendar itself shows it, which picks the ones ticked at first.
export async function listCalendars(doc: GoogleDoc): Promise<GoogleCalendar[]> {
  const out: GoogleCalendar[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const body = await api<ListPage>(doc, "/users/me/calendarList", { maxResults: "250", ...(pageToken ? { pageToken } : {}) });
    for (const c of body.items ?? []) out.push({ id: c.id, name: c.summaryOverride || c.summary || c.id, selected: Boolean(c.selected), primary: Boolean(c.primary) });
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
}

type GEvent = {
  status?: string;
  summary?: string;
  iCalUID?: string;
  eventType?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
};

// One calendar's events on `date` (YYYY-MM-DD) in the zone `tz`. Google expands repeats itself.
// Left out: cancelled ones, ones you declined, and working-location markers ("Home", "Office").
// A calendar shared as free/busy only gives events without titles; they show as "Busy".
export function toCalEvents(items: GEvent[], date: string, tz: string): { key: string; at: number; event: CalEvent }[] {
  const { from, to } = dayBounds(date, tz);
  const out: { key: string; at: number; event: CalEvent }[] = [];
  for (const e of items) {
    if (e.status === "cancelled" || e.eventType === "workingLocation") continue;
    if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
    const title = e.summary?.trim() || "Busy";
    if (e.start?.date) {
      const end = e.end?.date ?? e.start.date;
      if (e.start.date <= date && (date < end || e.start.date === end)) out.push({ key: `${e.iCalUID}|${e.start.date}`, at: -Infinity, event: { title, allDay: true } });
      continue;
    }
    const start = Date.parse(e.start?.dateTime ?? "");
    const finish = Date.parse(e.end?.dateTime ?? "");
    if (!Number.isFinite(start)) continue;
    const end = Number.isFinite(finish) ? finish : start + 3600_000;
    if (end <= from || start >= to) continue;
    out.push({ key: `${e.iCalUID}|${start}`, at: start, event: { title, allDay: false, start, end, ...(e.iCalUID ? { id: `${e.iCalUID}|${start}` } : {}) } });
  }
  return out;
}

// The ticked calendars' events on `date`, all-day ones first, then by start. An event that is on
// two of them (a meeting on a shared calendar you're also invited to) shows once.
export async function googleEventsOn(doc: GoogleDoc, date: string, tz: string): Promise<CalEvent[]> {
  const ids = doc.calendars ?? [];
  if (!ids.length) return [];
  const { from, to } = dayBounds(date, tz);
  const query = { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250", timeZone: tz };
  const lists = await Promise.all(ids.map((id) => api<{ items?: GEvent[] }>(doc, `/calendars/${encodeURIComponent(id)}/events`, query)));
  const seen = new Set<string>();
  // An event on two calendars keeps the first one's tag (calendars in the order they were ticked).
  const tagged = (f: { key: string; at: number; event: CalEvent }, tag: string | undefined) => (tag && !f.event.allDay ? { ...f, event: { ...f.event, tag } } : f);
  const found = lists
    .flatMap((l, i) => toCalEvents(l.items ?? [], date, tz).map((f) => tagged(f, doc.tags?.[ids[i]])))
    .filter((f) => (f.key.startsWith("undefined|") ? true : seen.has(f.key) ? false : (seen.add(f.key), true)));
  return found.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1)).map((f) => f.event);
}
