import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

// Same setup as media-route.test.ts: local files live in a temp dir, so the real data/ is never touched.
let tmp: string;
const LINK = "https://calendar.google.com/calendar/ical/me%40example.com/private-abc123/basic.ics";
const FEED = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "UID:a",
  "SUMMARY:Standup",
  "DTSTART:20261210T033000Z",
  "DTEND:20261210T040000Z",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

async function load() {
  vi.resetModules();
  return import("./calendar/route");
}
const req = (method: string, body?: unknown, search = "") =>
  new Request(`http://localhost/api/calendar${search}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "Content-Type": "application/json" } });
const day = (date = "2026-12-10", tz = "Asia/Kolkata") => `?date=${date}&tz=${encodeURIComponent(tz)}`;

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "reel-radar-test-"));
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("TURSO_DATABASE_URL", "");
  vi.stubEnv("MONEY_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  fetchMock = vi.fn(async () => new Response(FEED, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await fs.rm(tmp, { recursive: true, force: true });
});

describe("/api/calendar", () => {
  it("says no link is saved until one is", async () => {
    const { GET } = await load();
    expect(await (await GET(req("GET"))).json()).toEqual({ configured: false });
    expect(await (await GET(req("GET", undefined, day()))).json()).toEqual({ configured: false, events: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves only a Google secret iCal address, and never sends it back", async () => {
    const { PUT, GET } = await load();
    expect((await PUT(req("PUT", { url: "https://example.com/feed.ics" }))).status).toBe(400);
    expect((await PUT(req("PUT", { url: LINK }))).status).toBe(200);
    expect(JSON.stringify(await (await GET(req("GET"))).json())).not.toContain("private-abc123");
    expect(await (await GET(req("GET"))).json()).toEqual({ configured: true });
  });

  it("encrypts the stored link at rest", async () => {
    const { PUT } = await load();
    await PUT(req("PUT", { url: LINK }));
    const stored = await fs.readFile(path.join(tmp, "data", "calendar-link.json"), "utf-8");
    expect(stored.startsWith("enc:v1:")).toBe(true);
    expect(stored).not.toContain("private-abc123");
  });

  it("refuses to save without the encryption key", async () => {
    vi.stubEnv("MONEY_ENCRYPTION_KEY", "");
    const { PUT } = await load();
    expect((await PUT(req("PUT", { url: LINK }))).status).toBe(500);
  });

  it("returns the day's events in the viewer's zone, and fetches the feed once", async () => {
    const { PUT, GET } = await load();
    await PUT(req("PUT", { url: LINK }));
    const res = await GET(req("GET", undefined, day()));
    expect(res.headers.get("Cache-Control")).toBe("no-store"); // the page keeps its own copy, cleared on Save and Disconnect
    expect(await res.json()).toEqual({
      configured: true,
      events: [{ title: "Standup", allDay: false, start: Date.parse("2026-12-10T03:30:00Z"), end: Date.parse("2026-12-10T04:00:00Z"), id: `a|${Date.parse("2026-12-10T03:30:00Z")}` }],
    });
    await GET(req("GET", undefined, day("2026-12-11")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(LINK);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "error" });
  });

  it("rejects a bad date or zone", async () => {
    const { PUT, GET } = await load();
    await PUT(req("PUT", { url: LINK }));
    expect((await GET(req("GET", undefined, day("10/12/2026")))).status).toBe(400);
    expect((await GET(req("GET", undefined, day("2026-12-10", "Mars/Olympus")))).status).toBe(400);
  });

  it("answers 502 without the link when the feed can't be read", async () => {
    const { PUT, GET } = await load();
    await PUT(req("PUT", { url: LINK }));
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 404 }));
    const res = await GET(req("GET", undefined, day()));
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("private-abc123");
  });

  it("notices within a minute a link removed through another instance", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { PUT, GET } = await load();
      await PUT(req("PUT", { url: LINK }));
      const { deleteDoc } = await import("@/lib/docStore"); // what another instance's DELETE does
      await deleteDoc("calendar-link");
      expect(await (await GET(req("GET"))).json()).toEqual({ configured: true }); // still this instance's copy
      vi.setSystemTime(Date.now() + 61_000);
      expect(await (await GET(req("GET"))).json()).toEqual({ configured: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("forgets the link on DELETE", async () => {
    const { PUT, GET, DELETE } = await load();
    await PUT(req("PUT", { url: LINK }));
    expect((await DELETE()).status).toBe(200);
    expect(await (await GET(req("GET"))).json()).toEqual({ configured: false });
  });
});
