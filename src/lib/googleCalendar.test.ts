import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authUrl, clearGoogleTokens, clientIdOk, exchangeCode, GoogleAuthError, googleEventsOn, listCalendars, revoke, toCalEvents, type GoogleDoc } from "./googleCalendar";
import { jsonResponse } from "@/test/fixtures";

const DOC: GoogleDoc = { clientId: "123-abc.apps.googleusercontent.com", clientSecret: "shh", refreshToken: "refresh-1", calendars: ["me@example.com", "work@example.com"] };
const TZ = "Asia/Kolkata";

let fetchMock: ReturnType<typeof vi.fn>;
const calls = (part: string) => fetchMock.mock.calls.filter(([url]) => String(url).includes(part));
const form = (call: unknown[]) => Object.fromEntries(new URLSearchParams(String((call[1] as RequestInit).body)));

function google(routes: Record<string, unknown | ((url: URL) => unknown)>) {
  fetchMock = vi.fn(async (input: string) => {
    const url = new URL(input);
    for (const [part, body] of Object.entries(routes)) {
      if (url.href.includes(part)) {
        const value = typeof body === "function" ? (body as (u: URL) => unknown)(url) : body;
        return value instanceof Response ? value : jsonResponse(value);
      }
    }
    return jsonResponse({ error: "not found" }, { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
}

beforeEach(() => {
  clearGoogleTokens();
  google({ "oauth2.googleapis.com/token": { access_token: "access-1", expires_in: 3600 } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("googleCalendar", () => {
  it("knows a client ID when it sees one", () => {
    expect(clientIdOk(DOC.clientId)).toBe(true);
    expect(clientIdOk("abc")).toBe(false);
    expect(clientIdOk("x.apps.googleusercontent.com.evil.com")).toBe(false);
  });

  it("asks for read-only access, offline, with the state", () => {
    const url = new URL(authUrl(DOC.clientId, "https://app.test/api/calendar/google/callback", "st8"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: DOC.clientId,
      redirect_uri: "https://app.test/api/calendar/google/callback",
      scope: "https://www.googleapis.com/auth/calendar.readonly",
      access_type: "offline",
      prompt: "consent",
      state: "st8",
    });
  });

  it("trades the code for a refresh token", async () => {
    google({ token: { refresh_token: "r-new", access_token: "a" } });
    expect(await exchangeCode(DOC, "the-code", "https://app.test/cb")).toBe("r-new");
    expect(form(fetchMock.mock.calls[0])).toMatchObject({ code: "the-code", grant_type: "authorization_code", client_secret: "shh", redirect_uri: "https://app.test/cb" });
    google({ token: jsonResponse({ error: "invalid_grant" }, { status: 400 }) });
    await expect(exchangeCode(DOC, "x", "y")).rejects.toThrow("invalid_grant");
    google({ token: { access_token: "no refresh" } });
    await expect(exchangeCode(DOC, "x", "y")).rejects.toThrow();
  });

  it("revokes without throwing", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(revoke("t")).resolves.toBeUndefined();
  });

  it("lists every calendar, its own first, with paging", async () => {
    google({
      token: { access_token: "a", expires_in: 3600 },
      calendarList: (url: URL) =>
        url.searchParams.get("pageToken")
          ? { items: [{ id: "work@example.com", summary: "Work", selected: true }] }
          : { items: [{ id: "holidays", summary: "Holidays" }, { id: "me@example.com", summary: "me@example.com", summaryOverride: "Me", primary: true, selected: true }, { id: "bare" }], nextPageToken: "p2" },
    });
    expect(await listCalendars(DOC)).toEqual([
      { id: "me@example.com", name: "Me", selected: true, primary: true },
      { id: "bare", name: "bare", selected: false, primary: false },
      { id: "holidays", name: "Holidays", selected: false, primary: false },
      { id: "work@example.com", name: "Work", selected: true, primary: false },
    ]);
    expect(calls("calendarList")[0][1]).toMatchObject({ headers: { Authorization: "Bearer a" } });
    expect(calls("token")).toHaveLength(1); // the access token is reused
  });

  it("says the connection ended when Google refuses the refresh token or the access token", async () => {
    google({ token: jsonResponse({ error: "invalid_grant" }, { status: 400 }) });
    await expect(listCalendars(DOC)).rejects.toBeInstanceOf(GoogleAuthError);
    await expect(listCalendars({ ...DOC, refreshToken: undefined })).rejects.toBeInstanceOf(GoogleAuthError);
    google({ token: { access_token: "a" }, calendarList: new Response("", { status: 401 }) });
    await expect(listCalendars(DOC)).rejects.toBeInstanceOf(GoogleAuthError);
  });

  it("treats other failures as errors to retry", async () => {
    google({ token: new Response("", { status: 500 }) });
    await expect(listCalendars(DOC)).rejects.toThrow("token refresh failed");
    google({ token: { access_token: "a" }, calendarList: new Response("", { status: 503 }) });
    await expect(listCalendars(DOC)).rejects.toThrow("calendar api 503");
  });

  it("turns Google's events into the day's blocks and chips", () => {
    const day = toCalEvents(
      [
        { summary: "Standup", iCalUID: "a", start: { dateTime: "2026-12-10T10:00:00+05:30" }, end: { dateTime: "2026-12-10T10:15:00+05:30" } },
        { summary: "Trip", iCalUID: "b", start: { date: "2026-12-09" }, end: { date: "2026-12-12" } },
        { summary: "Ended yesterday", iCalUID: "c", start: { date: "2026-12-09" }, end: { date: "2026-12-10" } },
        { summary: "Cancelled", status: "cancelled", start: { dateTime: "2026-12-10T11:00:00+05:30" } },
        { summary: "Declined", attendees: [{ self: true, responseStatus: "declined" }], start: { dateTime: "2026-12-10T12:00:00+05:30" } },
        { summary: "Home", eventType: "workingLocation", start: { date: "2026-12-10" }, end: { date: "2026-12-11" } },
        { iCalUID: "d", start: { dateTime: "2026-12-10T15:00:00+05:30" } },
        { summary: "Tomorrow", start: { dateTime: "2026-12-11T09:00:00+05:30" }, end: { dateTime: "2026-12-11T10:00:00+05:30" } },
        { summary: "No start", start: {} },
      ],
      "2026-12-10",
      TZ,
    ).map((f) => f.event);
    expect(day).toEqual([
      { title: "Standup", allDay: false, start: Date.parse("2026-12-10T04:30:00Z"), end: Date.parse("2026-12-10T04:45:00Z"), id: `a|${Date.parse("2026-12-10T04:30:00Z")}` },
      { title: "Trip", allDay: true },
      { title: "Busy", allDay: false, start: Date.parse("2026-12-10T09:30:00Z"), end: Date.parse("2026-12-10T10:30:00Z"), id: `d|${Date.parse("2026-12-10T09:30:00Z")}` },
    ]);
  });

  it("reads each ticked calendar for the day, once per event, all-day first", async () => {
    const shared = { summary: "Planning", iCalUID: "p", start: { dateTime: "2026-12-10T09:00:00+05:30" }, end: { dateTime: "2026-12-10T10:00:00+05:30" } };
    google({
      token: { access_token: "a", expires_in: 3600 },
      "me%40example.com/events": { items: [shared, { summary: "Gym", start: { dateTime: "2026-12-10T07:00:00+05:30" }, end: { dateTime: "2026-12-10T08:00:00+05:30" } }] },
      "work%40example.com/events": { items: [shared, { summary: "Offsite", iCalUID: "o", start: { date: "2026-12-10" }, end: { date: "2026-12-11" } }] },
    });
    const events = await googleEventsOn(DOC, "2026-12-10", TZ);
    expect(events.map((e) => e.title)).toEqual(["Offsite", "Gym", "Planning"]);
    const q = new URL(calls("me%40example.com/events")[0][0]).searchParams;
    expect(Object.fromEntries(q)).toMatchObject({ timeMin: "2026-12-09T18:30:00.000Z", timeMax: "2026-12-10T18:30:00.000Z", singleEvents: "true", timeZone: TZ });
    expect(await googleEventsOn({ ...DOC, calendars: [] }, "2026-12-10", TZ)).toEqual([]);
    expect(await googleEventsOn({ ...DOC, calendars: undefined }, "2026-12-10", TZ)).toEqual([]);
  });

  it("tags timed events with their calendar's tag, the first ticked calendar winning", async () => {
    const shared = { summary: "Planning", iCalUID: "p", start: { dateTime: "2026-12-10T09:00:00+05:30" }, end: { dateTime: "2026-12-10T10:00:00+05:30" } };
    google({
      token: { access_token: "a", expires_in: 3600 },
      "me%40example.com/events": { items: [shared, { summary: "Gym", iCalUID: "g", start: { dateTime: "2026-12-10T07:00:00+05:30" }, end: { dateTime: "2026-12-10T08:00:00+05:30" } }] },
      "work%40example.com/events": { items: [shared, { summary: "Offsite", iCalUID: "o", start: { date: "2026-12-10" }, end: { date: "2026-12-11" } }, { summary: "1:1", iCalUID: "w", start: { dateTime: "2026-12-10T11:00:00+05:30" }, end: { dateTime: "2026-12-10T11:30:00+05:30" } }] },
    });
    const events = await googleEventsOn({ ...DOC, calendars: ["work@example.com", "me@example.com"], tags: { "work@example.com": "work" } }, "2026-12-10", TZ);
    expect(events.map((e) => [e.title, e.allDay ? "all-day" : e.tag])).toEqual([
      ["Offsite", "all-day"],
      ["Gym", undefined],
      ["Planning", "work"],
      ["1:1", "work"],
    ]);
  });
});
