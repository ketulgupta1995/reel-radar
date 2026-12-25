import { beforeEach, describe, expect, it, vi } from "vitest";
import { mk } from "@/test/fixtures";

vi.mock("@/lib/reel-radar/tmdb", () => ({ detail: vi.fn(), discover: vi.fn(), getRecommendations: vi.fn() }));

import * as tmdb from "@/lib/reel-radar/tmdb";
import { buildProfile } from "@/lib/reel-radar/taste";
import { POST } from "./route";
import { Title } from "@/types/title";

const m = vi.mocked(tmdb);
const post = (body: unknown) => new Request("http://localhost/api/tonight", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const keys = (ts: Title[]) => ts.map((t) => `${t.mediaType}:${t.id}`);

const loved = [mk(1, { genres: [80], creators: [{ id: 7, name: "Bong" }], reaction: "love" })];
const profile = buildProfile(loved);
const seeds = [{ key: "movie:1", title: "Memories", reaction: "love" }];

beforeEach(() => {
  vi.resetAllMocks();
  m.getRecommendations.mockImplementation(async () => [
    mk(10, { genres: [80] }),
    mk(11, { genres: [80], originalLanguage: "ml" }),
    mk(1, { genres: [80] }), // watched: left out
  ]);
  m.discover.mockImplementation(async (type, _page, genre, opts) =>
    type === "tv" ? [mk(20, { mediaType: "tv", genres: [18] })] : opts?.originCountry ? [mk(30, { originalLanguage: "hi", genres: [35] })] : [mk(40, { genres: genre ? [genre] : [10749] })]
  );
  m.detail.mockImplementation(async (type, id) => {
    if (id === 11) throw new Error("down");
    return mk(id, { mediaType: type, genres: id === 10 ? [80] : id === 20 ? [18] : id === 30 ? [35] : [10749], creators: id === 10 ? [{ id: 7, name: "Bong" }] : [], runtime: id === 10 ? 110 : 160, trailerYoutubeId: "yt" });
  });
});

describe("POST /api/tonight", () => {
  it("returns scored picks with reasons, best first, leaving out excluded titles", async () => {
    const res = await POST(post({ seeds, profile, exclude: ["movie:1"] }));
    expect(res.status).toBe(200);
    const { picks } = (await res.json()) as { picks: Title[] };
    expect(picks[0].id).toBe(10);
    expect(picks[0].why).toBe("Because you loved Memories");
    expect(picks[0].match).toBeGreaterThan(picks[picks.length - 1].match!);
    expect(picks[0].trailerYoutubeId).toBeUndefined();
    expect(keys(picks)).not.toContain("movie:1");
    expect(keys(picks)).toEqual(expect.arrayContaining(["movie:11", "tv:20", "movie:30", "movie:40"]));
    expect(m.getRecommendations).toHaveBeenCalledWith("movie", 1);
  });

  it("applies format, region, mood and time", async () => {
    const res = await POST(post({ seeds, profile, filters: { format: "movie", region: "global", mood: "dark", time: "short" } }));
    const { picks } = await res.json();
    expect(keys(picks)).toEqual(["movie:10"]);
    expect(m.discover).not.toHaveBeenCalledWith("tv", expect.anything());
    expect(m.discover).toHaveBeenCalledWith("movie", 1, 80);
    expect(m.discover).not.toHaveBeenCalledWith("movie", 1, undefined, expect.objectContaining({ originCountry: "IN" }));
  });

  it("works with no seeds or profile, and ignores bad seeds", async () => {
    const res = await POST(post({ seeds: [{ key: "bad" }, null], filters: { format: "tv" } }));
    const { picks } = await res.json();
    expect(keys(picks)).toEqual(["tv:20"]);
    expect(picks[0].why).toBe("Popular right now");
    expect(m.getRecommendations).not.toHaveBeenCalled();
  });

  it("refuses bad JSON and reports when TMDB is down", async () => {
    expect((await POST(post("nope"))).status).toBe(400);
    m.discover.mockRejectedValue(new Error("down"));
    m.getRecommendations.mockRejectedValue(new Error("down"));
    expect((await POST(post({ seeds }))).status).toBe(502);
  });
});
