import { beforeEach, describe, expect, it, vi } from "vitest";
import { mk } from "@/test/fixtures";

vi.mock("@/lib/reel-radar/tmdb", () => ({ detail: vi.fn() }));

import * as tmdb from "@/lib/reel-radar/tmdb";
import { MAX_KEYS, POST } from "./route";

const m = vi.mocked(tmdb);
const post = (body: unknown) => new Request("http://localhost/api/titles", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

beforeEach(() => {
  vi.resetAllMocks();
  m.detail.mockImplementation(async (type, id) => {
    if (id === 404) throw new Error("gone");
    return mk(id, { mediaType: type, runtime: 100 });
  });
});

describe("POST /api/titles", () => {
  it("returns details and the keys TMDB couldn't answer", async () => {
    const res = await POST(post({ keys: ["movie:1", "tv:2", "movie:404"] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.titles.map((t: { id: number; mediaType: string }) => `${t.mediaType}:${t.id}`)).toEqual(["movie:1", "tv:2"]);
    expect(body.missing).toEqual(["movie:404"]);
  });

  it("refuses bad requests", async () => {
    expect((await POST(post("nope"))).status).toBe(400);
    expect((await POST(post({}))).status).toBe(400);
    expect((await POST(post({ keys: [] }))).status).toBe(400);
    expect((await POST(post({ keys: Array.from({ length: MAX_KEYS + 1 }, (_, i) => `movie:${i + 1}`) }))).status).toBe(400);
    expect((await POST(post({ keys: ["person:1"] }))).status).toBe(400);
    expect((await POST(post({ keys: [5] }))).status).toBe(400);
    expect((await POST(post({ keys: ["movie:x"] }))).status).toBe(400);
    expect(m.detail).not.toHaveBeenCalled();
  });

  it("answers 502 when nothing could be read", async () => {
    expect((await POST(post({ keys: ["movie:404"] }))).status).toBe(502);
  });
});
