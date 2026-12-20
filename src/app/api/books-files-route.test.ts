import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { createClient, type Client } from "@libsql/client";

// Same setup as media-route.test.ts: Turso is an in-memory libSQL database, and local files live in a
// temp dir so the real data/ is never touched.
let db: Client;
vi.mock("@libsql/client/web", () => ({ createClient: () => db }));

let tmp: string;
async function load(tursoUrl?: string) {
  vi.stubEnv("TURSO_DATABASE_URL", tursoUrl ?? "");
  vi.resetModules();
  return { part: await import("./books/files/[id]/[part]/route"), file: await import("./books/files/[id]/route") };
}

const ID = "0123456789abcdef";
const at = (id = ID, part = "0") => ({ params: Promise.resolve({ id, part }) });
const url = (id = ID, part = "0", of?: string) => `http://localhost/api/books/files/${id}/${part}${of ? `?of=${of}` : ""}`;
const put = (body: BodyInit | null, of = "2", part = "0", headers: Record<string, string> = {}) =>
  new Request(url(ID, part, of), { method: "PUT", body, headers: { "Content-Type": "application/octet-stream", ...headers } });
const get = (part = "0", id = ID) => new Request(url(id, part));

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
])("/api/books/files with %s", (_name, tursoUrl) => {
  it("stores the pieces of a book, serves each back cached for good with the piece count, and deletes them all", async () => {
    const { part, file } = await load(tursoUrl);
    expect((await part.PUT(put(new Uint8Array([1, 2, 3])), at())).status).toBe(200);
    expect((await part.PUT(put(new Uint8Array([4, 5]), "2", "1"), at(ID, "1"))).status).toBe(200);

    const first = await part.GET(get(), at());
    expect(first.status).toBe(200);
    expect([...new Uint8Array(await first.arrayBuffer())]).toEqual([1, 2, 3]);
    expect(first.headers.get("X-Book-Parts")).toBe("2");
    expect(first.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect(first.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(first.headers.get("Content-Disposition")).toBe("attachment");
    expect([...new Uint8Array(await (await part.GET(get("1"), at(ID, "1"))).arrayBuffer())]).toEqual([4, 5]);

    expect((await file.DELETE(new Request(url(), { method: "DELETE" }), { params: Promise.resolve({ id: ID }) })).status).toBe(200);
    expect((await part.GET(get(), at())).status).toBe(404);
    expect((await part.GET(get("1"), at(ID, "1"))).status).toBe(404);
  });

  it("refuses bad ids, pieces and counts, empty pieces and pieces over 1.5 MB", async () => {
    const { part, file } = await load(tursoUrl);
    const body = new Uint8Array([1]);
    expect((await part.GET(get("0", "NOTHEX0123456789"), at("NOTHEX0123456789"))).status).toBe(400);
    expect((await part.GET(get("x"), at(ID, "x"))).status).toBe(400);
    expect((await part.GET(get("34"), at(ID, "34"))).status).toBe(400);
    expect((await part.PUT(put(body, "2", "2"), at(ID, "2"))).status).toBe(400); // piece 2 of 2
    expect((await part.PUT(put(body, "35"), at())).status).toBe(400);
    expect((await part.PUT(put(body, "0"), at())).status).toBe(400);
    expect((await part.PUT(new Request(url(), { method: "PUT", body }), at())).status).toBe(400); // no count
    expect((await part.PUT(put(null), at())).status).toBe(400);
    expect((await part.PUT(put(body, "2", "0", { "Content-Length": "1500001" }), at())).status).toBe(413);
    expect((await part.PUT(put(new Uint8Array(1_500_001)), at())).status).toBe(413);
    expect((await file.DELETE(new Request(url("../x"), { method: "DELETE" }), { params: Promise.resolve({ id: "../x" }) })).status).toBe(400);
  });
});

it("answers 500 when storage fails", async () => {
  const { part, file } = await load("libsql://test");
  db.close(); // every query now throws
  expect((await part.PUT(put(new Uint8Array([1])), at())).status).toBe(500);
  expect((await part.GET(get(), at())).status).toBe(500);
  expect((await file.DELETE(new Request(url(), { method: "DELETE" }), { params: Promise.resolve({ id: ID }) })).status).toBe(500);
});

it("treats a stored piece without data as missing", async () => {
  const { part } = await load("libsql://test");
  await db.execute("CREATE TABLE IF NOT EXISTS docs (key TEXT PRIMARY KEY, data TEXT NOT NULL, etag TEXT NOT NULL)");
  await db.execute({ sql: "INSERT INTO docs (key, data, etag) VALUES (?, ?, ?)", args: [`bookfile-${ID}-0`, JSON.stringify({ of: 1 }), '"x"'] });
  expect((await part.GET(get(), at())).status).toBe(404);
});
