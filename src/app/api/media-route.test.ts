import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { createClient, type Client } from "@libsql/client";

// Same setup as sync-route.test.ts: Turso is an in-memory libSQL database, and local files live in
// a temp dir so the real data/ is never touched.
let db: Client;
vi.mock("@libsql/client/web", () => ({ createClient: () => db }));

let tmp: string;
async function load(tursoUrl?: string) {
  vi.stubEnv("TURSO_DATABASE_URL", tursoUrl ?? "");
  vi.resetModules();
  return { media: await import("./media/[id]/route"), all: await import("./media/route"), usage: await import("./usage/route"), sync: await import("./sync/route") };
}

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });
const url = (id = ID) => `http://localhost/api/media/${id}`;
const put = (body: BodyInit | null, type = "image/jpeg", headers: Record<string, string> = {}) =>
  new Request(url(), { method: "PUT", body, headers: { "Content-Type": type, ...headers } });
const bytes = new Uint8Array([1, 2, 3, 250]);

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "reel-radar-test-"));
  vi.spyOn(process, "cwd").mockReturnValue(tmp);
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = createClient({ url: ":memory:" });
});
afterEach(async () => {
  db.close();
  await fs.rm(tmp, { recursive: true, force: true });
});

describe.each([
  ["local files", undefined],
  ["Turso", "libsql://test"],
])("/api/media with %s", (_name, tursoUrl) => {
  it("stores a file, serves it back cached for good, and deletes it", async () => {
    const { media, usage } = await load(tursoUrl);
    const saved = await media.PUT(put(bytes, "audio/webm;codecs=opus"), ctx());
    expect(saved.status).toBe(200);

    const res = await media.GET(new Request(url()), ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("audio/webm");
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);

    expect((await media.DELETE(new Request(url(), { method: "DELETE" }), ctx())).status).toBe(200);
    expect((await media.GET(new Request(url()), ctx())).status).toBe(404);
    expect((await media.DELETE(new Request(url(), { method: "DELETE" }), ctx())).status).toBe(200); // already gone

    const { buckets } = await (await usage.GET()).json();
    const total = (k: "reads" | "writes") => buckets.reduce((n: number, b: Record<string, number>) => n + b[k], 0);
    expect(total("reads")).toBe(2);
    expect(total("writes")).toBeGreaterThanOrEqual(3);
  });

  it("isn't reachable through /api/sync", async () => {
    const { media, sync } = await load(tursoUrl);
    await media.PUT(put(bytes), ctx());
    const res = await sync.GET(new Request(`http://localhost/api/sync?keys=media-${ID}`));
    expect(res.status).toBe(400);
  });
});

describe("/api/media validation", () => {
  it("rejects bad ids, types, sizes and empty bodies", async () => {
    const { media } = await load();
    expect((await media.GET(new Request(url("../x")), ctx("../x"))).status).toBe(400);
    expect((await media.PUT(put(bytes), ctx("BAD.png"))).status).toBe(400);
    expect((await media.DELETE(new Request(url("x")), ctx("x"))).status).toBe(400);
    expect((await media.PUT(put(bytes, "text/html"), ctx())).status).toBe(415);
    expect((await media.PUT(put(bytes, "image/svg+xml"), ctx())).status).toBe(415);
    expect((await media.PUT(put(bytes, "image/jpeg", { "Content-Length": "99999999" }), ctx())).status).toBe(413);
    expect((await media.PUT(put(new Uint8Array(1_500_001)), ctx())).status).toBe(413);
    expect((await media.PUT(put(null), ctx())).status).toBe(400);
    expect((await media.GET(new Request(url()), ctx())).status).toBe(404);
  });

  it("won't serve a stored doc with a type it doesn't allow", async () => {
    const { media } = await load();
    await fs.mkdir(path.join(tmp, "data"), { recursive: true });
    await fs.writeFile(path.join(tmp, "data", `media-${ID}.json`), JSON.stringify({ mime: "text/html", data: "PHNjcmlwdD4=" }));
    expect((await media.GET(new Request(url()), ctx())).status).toBe(404);
  });

  it("answers 500 when storage fails", async () => {
    const { media } = await load("libsql://test");
    db.close(); // every query now throws
    expect((await media.PUT(put(bytes), ctx())).status).toBe(500);
    expect((await media.GET(new Request(url()), ctx())).status).toBe(500);
    expect((await media.DELETE(new Request(url(), { method: "DELETE" }), ctx())).status).toBe(500);
    db = createClient({ url: ":memory:" }); // for afterEach
  });
});

describe.each([
  ["local files", undefined],
  ["Turso", "libsql://test"],
])("/api/media (all files) with %s", (_name, tursoUrl) => {
  const ID2 = "1f8fad5b-d9cb-469f-a165-70867728950e";
  const del = (body: unknown) => new Request("http://localhost/api/media", { method: "DELETE", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "Content-Type": "application/json" } });

  it("lists every file's type and size in one read, and deletes several in one write", async () => {
    const { media, all, usage } = await load(tursoUrl);
    await media.PUT(put(bytes), ctx());
    await media.PUT(put(new Uint8Array(1000), "application/pdf"), ctx(ID2));
    const before = await (await usage.GET()).json();
    const count = (b: { buckets: Record<string, number>[] }, k: string) => b.buckets.reduce((n, x) => n + x[k], 0);

    const res = await all.GET();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const { files } = await res.json();
    expect(files.sort((a: { size: number }, b: { size: number }) => a.size - b.size)).toEqual([
      { id: ID, mime: "image/jpeg", size: 4, at: expect.any(Number) },
      { id: ID2, mime: "application/pdf", size: 1000, at: expect.any(Number) },
    ]);
    const after = await (await usage.GET()).json();
    expect(count(after, "reads") - count(before, "reads")).toBe(1);

    const gone = await all.DELETE(del({ ids: [ID, ID2, ID] }));
    expect(await gone.json()).toEqual({ deleted: 2 });
    expect((await (await all.GET()).json()).files).toEqual([]);
    expect((await media.GET(new Request(url()), ctx())).status).toBe(404);
  });

  it("refuses a bad delete", async () => {
    const { all } = await load(tursoUrl);
    for (const body of ["not json", {}, { ids: [] }, { ids: ["../etc"] }, { ids: [5] }, { ids: Array(501).fill(ID) }]) expect((await all.DELETE(del(body))).status).toBe(400);
  });
});

describe("/api/media serving files safely", () => {
  it("serves text as plain text, sandboxed and never sniffed, and a PDF as itself", async () => {
    const { media } = await load();
    await media.PUT(put(new TextEncoder().encode("<script>alert(1)</script>"), "text/markdown"), ctx());
    const res = await media.GET(new Request(url()), ctx());
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toContain("sandbox");
    await media.PUT(put(bytes, "application/pdf"), ctx());
    const pdf = await media.GET(new Request(url()), ctx());
    expect(pdf.headers.get("Content-Type")).toBe("application/pdf");
    expect(pdf.headers.get("Content-Security-Policy")).toBeNull();
    expect((await media.PUT(put(bytes, "text/html"), ctx())).status).toBe(415);
    expect((await media.PUT(put(bytes, "image/svg+xml"), ctx())).status).toBe(415);
  });

  it("reports a store failure when listing or deleting", async () => {
    const { all } = await load("libsql://test");
    db.close();
    expect((await all.GET()).status).toBe(500);
    expect((await all.DELETE(new Request("http://localhost/api/media", { method: "DELETE", body: JSON.stringify({ ids: [ID] }) }))).status).toBe(500);
    db = createClient({ url: ":memory:" });
  });

  it("lists a file from before upload times without one", async () => {
    for (const tursoUrl of [undefined, "libsql://test"]) {
      const { all } = await load(tursoUrl);
      if (tursoUrl) {
        await db.execute("CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, data TEXT NOT NULL, etag TEXT NOT NULL)");
        await db.execute({ sql: "INSERT INTO docs (key, data, etag) VALUES (?, ?, ?)", args: [`media-${ID}`, JSON.stringify({ mime: "image/png", data: "AAAA" }), '"x"'] });
      } else {
        await fs.mkdir(path.join(tmp, "data"), { recursive: true });
        await fs.writeFile(path.join(tmp, "data", `media-${ID}.json`), JSON.stringify({ mime: "image/png", data: "AAAA" }));
      }
      expect((await (await all.GET()).json()).files).toEqual([{ id: ID, mime: "image/png", size: 3 }]);
    }
  });

  it("skips a local file it can't read when listing", async () => {
    const { all } = await load();
    await fs.mkdir(path.join(tmp, "data"), { recursive: true });
    await fs.writeFile(path.join(tmp, "data", `media-${ID}.json`), "not json");
    expect((await (await all.GET()).json()).files).toEqual([]);
  });
});
