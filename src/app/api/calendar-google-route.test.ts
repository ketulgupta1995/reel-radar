import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { jsonResponse } from "@/test/fixtures";

// Same setup as calendar-route.test.ts: local files in a temp dir, Google faked through fetch.
let tmp: string;
const CLIENT = "123-abc.apps.googleusercontent.com";
const ORIGIN = "https://planner.test";
const LIST = { items: [{ id: "me@example.com", summary: "me@example.com", primary: true, selected: true }, { id: "work@example.com", summary: "Work", selected: true }, { id: "holidays", summary: "Holidays" }] };
const EVENT = { summary: "Review", iCalUID: "r", start: { dateTime: "2026-12-10T15:00:00+05:30" }, end: { dateTime: "2026-12-10T16:00:00+05:30" } };

let fetchMock: ReturnType<typeof vi.fn>;
let token: () => Response;
let events: () => Response;

async function load() {
  vi.resetModules();
  return {
    settings: await import("./calendar/google/route"),
    connect: await import("./calendar/google/connect/route"),
    callback: await import("./calendar/google/callback/route"),
    day: await import("./calendar/route"),
    store: await import("@/lib/todos/googleCalendarDoc"),
  };
}
const req = (pathAndQuery: string, init: Omit<RequestInit, "body"> & { body?: unknown } = {}) =>
  new Request(`${ORIGIN}${pathAndQuery}`, { ...init, body: init.body === undefined ? undefined : JSON.stringify(init.body), headers: { "Content-Type": "application/json", ...(init.headers as Record<string, string>) } });
const stored = () => fs.readFile(path.join(tmp, "data", "google-calendar.json"), "utf-8");
const sentTo = (part: string) => fetchMock.mock.calls.filter(([url]) => String(url).includes(part));

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "reel-radar-test-"));
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("TURSO_DATABASE_URL", "");
  vi.stubEnv("MONEY_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  token = () => jsonResponse({ access_token: "access", refresh_token: "refresh-1", expires_in: 3600 });
  events = () => jsonResponse({ items: [EVENT] });
  fetchMock = vi.fn(async (input: string) => {
    const url = String(input);
    if (url.includes("/token")) return token();
    if (url.includes("/revoke")) return new Response("");
    if (url.includes("calendarList")) return jsonResponse(LIST);
    if (url.includes("/events")) return events();
    return new Response("feed", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await fs.rm(tmp, { recursive: true, force: true });
});

async function connected() {
  const m = await load();
  await m.settings.PUT(req("/api/calendar/google", { method: "PUT", body: { clientId: CLIENT, clientSecret: "s3cret" } }));
  const go = await m.connect.GET(req("/api/calendar/google/connect"));
  const state = new URL(go.headers.get("Location")!).searchParams.get("state")!;
  const back = await m.callback.GET(req(`/api/calendar/google/callback?code=c0de&state=${state}`, { headers: { cookie: `other=1; google_oauth_state=${state}` } }));
  return { ...m, back };
}

describe("/api/calendar/google", () => {
  it("starts with nothing saved", async () => {
    const { settings } = await load();
    expect(await (await settings.GET()).json()).toEqual({ keys: false, connected: false });
  });

  it("checks and saves the keys encrypted, never sending the secret back", async () => {
    const { settings } = await load();
    const put = (body: unknown) => settings.PUT(req("/api/calendar/google", { method: "PUT", body }));
    expect((await put({ clientId: "nope", clientSecret: "x" })).status).toBe(400);
    expect((await put({ clientId: CLIENT, clientSecret: "" })).status).toBe(400);
    expect((await put({ clientId: CLIENT, clientSecret: "has space" })).status).toBe(400);
    expect((await settings.PUT(new Request(`${ORIGIN}/x`, { method: "PUT", body: "{" }))).status).toBe(400);
    expect((await put({ clientId: ` ${CLIENT} `, clientSecret: "s3cret" })).status).toBe(200);
    const text = await stored();
    expect(text.startsWith("enc:v1:")).toBe(true);
    expect(text).not.toContain("s3cret");
    const body = await (await settings.GET()).json();
    expect(body).toEqual({ keys: true, clientId: CLIENT, connected: false });
  });

  it("refuses to save keys without the encryption key", async () => {
    vi.stubEnv("MONEY_ENCRYPTION_KEY", "");
    const { settings } = await load();
    expect((await settings.PUT(req("/api/calendar/google", { method: "PUT", body: { clientId: CLIENT, clientSecret: "s" } }))).status).toBe(500);
    expect((await settings.GET()).status).toBe(200); // nothing stored reads as not set up
  });

  it("connects: state cookie, code for a refresh token, the shown calendars ticked", async () => {
    const m = await load();
    expect((await m.connect.GET(req("/api/calendar/google/connect"))).headers.get("Location")).toBe(`${ORIGIN}/todos`); // no keys yet
    await m.settings.PUT(req("/api/calendar/google", { method: "PUT", body: { clientId: CLIENT, clientSecret: "s3cret" } }));
    const go = await m.connect.GET(req("/api/calendar/google/connect"));
    expect(go.status).toBe(303);
    const to = new URL(go.headers.get("Location")!);
    expect(to.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/calendar/google/callback`);
    const state = to.searchParams.get("state")!;
    expect(go.headers.get("Set-Cookie")).toMatch(new RegExp(`^google_oauth_state=${state}; Path=/api/calendar/google; Max-Age=600; HttpOnly; SameSite=Lax; Secure$`));

    const back = await m.callback.GET(req(`/api/calendar/google/callback?code=c0de&state=${state}`, { headers: { cookie: `google_oauth_state=${state}` } }));
    expect(back.status).toBe(303);
    expect(back.headers.get("Location")).toBe(`${ORIGIN}/todos`);
    expect(back.headers.get("Set-Cookie")).toContain("Max-Age=0");
    expect(await m.store.readGoogleDoc()).toEqual({ clientId: CLIENT, clientSecret: "s3cret", refreshToken: "refresh-1", calendars: ["me@example.com", "work@example.com"] });
    expect(await stored()).not.toContain("refresh-1");

    const status = await (await m.settings.GET()).json();
    expect(status).toEqual({
      keys: true,
      clientId: CLIENT,
      connected: true,
      calendars: [
        { id: "me@example.com", name: "me@example.com", on: true },
        { id: "holidays", name: "Holidays", on: false },
        { id: "work@example.com", name: "Work", on: true },
      ],
    });
    expect(JSON.stringify(status)).not.toContain("refresh-1");
  });

  it("refuses a callback without the matching state, or after Google said no", async () => {
    const m = await load();
    await m.settings.PUT(req("/api/calendar/google", { method: "PUT", body: { clientId: CLIENT, clientSecret: "s" } }));
    const cb = (q: string, cookie?: string) => m.callback.GET(req(`/api/calendar/google/callback${q}`, cookie ? { headers: { cookie } } : {}));
    expect((await cb("?code=c&state=abc")).status).toBe(400);
    expect((await cb("?code=c&state=abc", "google_oauth_state=abd")).status).toBe(400);
    expect((await cb("?code=c&state=abc", "google_oauth_state=abcd")).status).toBe(400);
    expect(await (await cb("?error=access_denied")).text()).toContain("access_denied");
    expect(sentTo("/token")).toHaveLength(0);
  });

  it("explains a callback that can't finish", async () => {
    const m = await load();
    expect(await (await m.callback.GET(req("/api/calendar/google/callback?code=c&state=ab", { headers: { cookie: "google_oauth_state=ab" } }))).text()).toContain("client ID and secret");
    await m.settings.PUT(req("/api/calendar/google", { method: "PUT", body: { clientId: CLIENT, clientSecret: "s" } }));
    token = () => jsonResponse({ error: "redirect_uri_mismatch" }, { status: 400 });
    const res = await m.callback.GET(req("/api/calendar/google/callback?code=c&state=ab", { headers: { cookie: "google_oauth_state=ab" } }));
    expect(res.status).toBe(502);
    expect(await m.store.readGoogleDoc()).toEqual({ clientId: CLIENT, clientSecret: "s" });
  });

  it("ticks calendars", async () => {
    const { settings, store } = await connected();
    const patch = (body: unknown) => settings.PATCH(req("/api/calendar/google", { method: "PATCH", body }));
    expect((await patch({ calendars: "work" })).status).toBe(400);
    expect((await patch({ calendars: [1] })).status).toBe(400);
    expect((await patch({ calendars: ["work@example.com", "work@example.com", "holidays"] })).status).toBe(200);
    expect((await store.readGoogleDoc())?.calendars).toEqual(["work@example.com", "holidays"]);
  });

  it("sets and clears the tag each calendar's tasks get, keeping the ticks", async () => {
    const { settings, store } = await connected();
    const patch = (body: unknown) => settings.PATCH(req("/api/calendar/google", { method: "PATCH", body }));
    expect((await patch({})).status).toBe(400);
    expect((await patch({ tags: ["work"] })).status).toBe(400);
    expect((await patch({ tags: { "work@example.com": 3 } })).status).toBe(400);
    expect((await patch({ tags: { "work@example.com": "x".repeat(65) } })).status).toBe(400);
    expect((await patch({ tags: { "": "work" } })).status).toBe(400);
    expect((await patch({ tags: { "work@example.com": "work", "me@example.com": "home" } })).status).toBe(200);
    expect(await store.readGoogleDoc()).toMatchObject({ calendars: ["me@example.com", "work@example.com"], tags: { "work@example.com": "work", "me@example.com": "home" } });
    const listed = await (await settings.GET()).json();
    expect(listed.calendars).toEqual([
      { id: "me@example.com", name: "me@example.com", on: true, tag: "home" },
      { id: "holidays", name: "Holidays", on: false },
      { id: "work@example.com", name: "Work", on: true, tag: "work" },
    ]);
    expect((await patch({ tags: { "me@example.com": null, "work@example.com": null } })).status).toBe(200);
    expect((await store.readGoogleDoc())?.tags).toBeUndefined();
    expect((await patch({ tags: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`c${i}`, "work"])) })).status).toBe(400);
  });

  it("won't tick calendars before connecting", async () => {
    const { settings } = await load();
    expect((await settings.PATCH(req("/api/calendar/google", { method: "PATCH", body: { calendars: [] } }))).status).toBe(409);
  });

  it("says when Google ended the connection, or can't be reached", async () => {
    const { settings } = await connected();
    token = () => jsonResponse({ error: "invalid_grant" }, { status: 400 });
    vi.resetModules();
    const fresh = await import("./calendar/google/route");
    expect((await (await fresh.GET()).json()).error).toBe("Google ended the connection. Connect again.");
    token = () => new Response("", { status: 500 });
    expect((await (await settings.GET()).json()).error).toBeUndefined(); // still has its access token
    vi.resetModules();
    expect((await (await (await import("./calendar/google/route")).GET()).json()).error).toBe("Couldn't reach Google.");
  });

  it("disconnects, revoking the token, and can forget the keys", async () => {
    const { settings, store } = await connected();
    expect((await settings.DELETE(req("/api/calendar/google", { method: "DELETE" }))).status).toBe(200);
    expect(form(sentTo("/revoke")[0])).toEqual({ token: "refresh-1" });
    expect(await store.readGoogleDoc()).toEqual({ clientId: CLIENT, clientSecret: "s3cret" });
    expect((await settings.DELETE(req("/api/calendar/google?keys=1", { method: "DELETE" }))).status).toBe(200);
    expect(await store.readGoogleDoc()).toBeNull();
    expect((await settings.DELETE(req("/api/calendar/google", { method: "DELETE" }))).status).toBe(200); // nothing left
  });

  it("drops the old connection when new keys are saved", async () => {
    const { settings, store } = await connected();
    await settings.PUT(req("/api/calendar/google", { method: "PUT", body: { clientId: "9-z.apps.googleusercontent.com", clientSecret: "new" } }));
    expect(sentTo("/revoke")).toHaveLength(1);
    expect(await store.readGoogleDoc()).toEqual({ clientId: "9-z.apps.googleusercontent.com", clientSecret: "new" });
  });

  it("answers 500 when the store can't be read", async () => {
    const { settings, connect } = await load();
    await fs.mkdir(path.join(tmp, "data"), { recursive: true });
    await fs.writeFile(path.join(tmp, "data", "google-calendar.json"), "enc:v1:garbage:garbage");
    expect((await settings.GET()).status).toBe(500);
    expect((await settings.PATCH(req("/api/calendar/google", { method: "PATCH", body: { calendars: [] } }))).status).toBe(500);
    expect((await settings.DELETE(req("/api/calendar/google", { method: "DELETE" }))).status).toBe(500);
    expect((await connect.GET(req("/api/calendar/google/connect"))).status).toBe(500);
  });
});

describe("/api/calendar with Google connected", () => {
  const day = "?date=2026-12-10&tz=Asia%2FKolkata";

  it("shows the ticked calendars' events on the day", async () => {
    const { day: route } = await connected();
    const body = await (await route.GET(req(`/api/calendar${day}`))).json();
    expect(body).toEqual({ configured: true, events: [{ title: "Review", allDay: false, start: Date.parse("2026-12-10T09:30:00Z"), end: Date.parse("2026-12-10T10:30:00Z"), id: `r|${Date.parse("2026-12-10T09:30:00Z")}` }] });
    expect(sentTo("/events")).toHaveLength(2);
  });

  it("gives the events of a tagged calendar its tag", async () => {
    const { day: route, settings } = await connected();
    await settings.PATCH(req("/api/calendar/google", { method: "PATCH", body: { tags: { "me@example.com": "work" } } }));
    const body = await (await route.GET(req(`/api/calendar${day}`))).json();
    expect(body.events).toEqual([expect.objectContaining({ title: "Review", tag: "work" })]);
  });

  it("puts all-day events first across both sources, and keeps one source when the other fails", async () => {
    const m = await connected();
    const LINK = "https://calendar.google.com/calendar/ical/me%40example.com/private-abc/basic.ics";
    await m.day.PUT(req("/api/calendar", { method: "PUT", body: { url: LINK } }));
    const feed = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:x", "SUMMARY:Early", "DTSTART:20261210T020000Z", "DTEND:20261210T030000Z", "END:VEVENT", "BEGIN:VEVENT", "UID:y", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20261210", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    fetchMock.mockImplementation(async (input: string) => {
      const url = String(input);
      if (url === LINK) return new Response(feed);
      if (url.includes("/token")) return token();
      return events();
    });
    const both = await (await m.day.GET(req(`/api/calendar${day}`))).json();
    expect(both.events.map((e: { title: string }) => e.title)).toEqual(["Holiday", "Early", "Review"]);
    events = () => new Response("", { status: 503 });
    const one = await (await m.day.GET(req(`/api/calendar?date=2026-12-11&tz=Asia%2FKolkata`))).json();
    expect(one).toEqual({ configured: true, events: [] }); // the feed still answered
  });

  it("answers 502 when Google is the only source and fails", async () => {
    const { day: route } = await connected();
    events = () => new Response("", { status: 500 });
    expect((await route.GET(req(`/api/calendar${day}`))).status).toBe(502);
  });

  it("leaves Google out when no calendar is ticked", async () => {
    const { day: route, settings } = await connected();
    await settings.PATCH(req("/api/calendar/google", { method: "PATCH", body: { calendars: [] } }));
    expect(await (await route.GET(req(`/api/calendar${day}`))).json()).toEqual({ configured: false, events: [] });
  });
});

function form(call: unknown[]) {
  return Object.fromEntries(new URLSearchParams(String((call[1] as RequestInit).body)));
}
