import { describe, expect, it } from "vitest";
import { mk } from "@/test/fixtures";
import { genreName } from "@/lib/reel-radar/genres";
import {
  MOODS,
  NO_FILTERS,
  buildProfile,
  matchesMood,
  matchesTime,
  passes,
  pickSeeds,
  reasonFor,
  rng,
  scoreTitle,
  shuffled,
} from "./taste";

const dir = (id: number, name = `Dir ${id}`) => [{ id, name }];

describe("buildProfile", () => {
  it("weights genres, people, keywords and languages by reaction", () => {
    const p = buildProfile([
      mk(1, { genres: [80], creators: dir(7, "Bong"), keywords: ["Murder"], originalLanguage: "ko", reaction: "love" }),
      mk(2, { genres: [28], creators: dir(8), reaction: "dislike", originalLanguage: "en" }),
      mk(3, { genres: [80, 18], cast: [{ id: 9, name: "Song" }] }),
    ]);
    expect(p.genres["80"]).toBe(3.5);
    expect(p.genres["28"]).toBe(-2.5);
    expect(p.people["7"]).toEqual({ w: 3, name: "Bong" });
    expect(p.people["8"].w).toBe(-2.5);
    expect(p.people["9"]).toBeUndefined(); // half a weight is too small to keep
    expect(p.keywords.murder).toBe(1.5);
    expect(p.langs).toEqual({ ko: 3, en: -2.5 });
  });

  it("keeps only the strongest people and keywords", () => {
    const watched = Array.from({ length: 120 }, (_, i) =>
      mk(i + 1, { creators: dir(i + 1), keywords: [`k${i}`, `k${i}b`], reaction: "love" })
    );
    const p = buildProfile(watched);
    expect(Object.keys(p.people)).toHaveLength(80);
    expect(p.people["1"].w).toBe(3);
    expect(Object.keys(p.keywords)).toHaveLength(100);
  });
});

describe("scoreTitle", () => {
  const profile = buildProfile([
    mk(1, { genres: [80], creators: dir(7, "Bong"), keywords: ["murder"], originalLanguage: "ko", reaction: "love" }),
    mk(2, { genres: [80], creators: dir(7, "Bong"), originalLanguage: "ko", reaction: "love" }),
    mk(3, { genres: [10749], creators: dir(8), reaction: "dislike", originalLanguage: "en" }),
  ]);

  it("ranks loved genres, people and seeds above disliked ones", () => {
    const good = scoreTitle(mk(10, { genres: [80], creators: dir(7, "Bong"), keywords: ["Murder"], originalLanguage: "ko" }), profile, 2);
    const bad = scoreTitle(mk(11, { genres: [10749], creators: dir(8), originalLanguage: "en" }), profile);
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.match).toBeGreaterThan(bad.match);
    expect(good.person).toBe("Bong");
    expect(good.genre).toBe(80);
    expect(bad.person).toBeUndefined();
    expect(bad.match).toBeGreaterThanOrEqual(5);
  });

  it("pushes down poorly rated titles, and ignores the score with few votes", () => {
    const a = scoreTitle(mk(1, { rating: 8 }), profile).score;
    const b = scoreTitle(mk(1, { rating: 4 }), profile).score;
    const c = scoreTitle(mk(1, { rating: 4, voteCount: 3 }), profile).score;
    expect(a).toBeGreaterThan(b);
    expect(c).toBeGreaterThan(b);
    expect(scoreTitle(mk(1, { genres: [], rating: 0 }), { genres: {}, people: {}, keywords: {}, langs: {} }).match).toBe(45);
  });
});

describe("reasonFor", () => {
  const s = { score: 1, match: 60 };
  it("names the seeds, loved first", () => {
    expect(reasonFor(s, [{ key: "movie:1", title: "Drishyam", reaction: "love" }])).toBe("Because you loved Drishyam");
    expect(
      reasonFor(s, [
        { key: "movie:2", title: "Zodiac", reaction: "like" },
        { key: "movie:1", title: "Drishyam", reaction: "love" },
        { key: "movie:3", title: "Mother", reaction: "love" },
      ])
    ).toBe("Because you loved Drishyam and Mother");
    expect(
      reasonFor(s, [
        { key: "movie:1", title: "A", reaction: "love" },
        { key: "movie:2", title: "B" },
      ])
    ).toBe("Because you loved A");
    expect(reasonFor(s, [{ key: "movie:2", title: "B" }])).toBe("Because you liked B");
  });

  it("falls back to a person, a genre, then popularity", () => {
    expect(reasonFor({ ...s, person: "Bong" }, [])).toBe("With Bong, from titles you rate highly");
    expect(reasonFor({ ...s, genre: 80 }, [], genreName)).toBe("Fits your taste for crime");
    expect(reasonFor({ ...s, genre: 1 }, [], genreName)).toBe("Popular right now");
    expect(reasonFor(s, [])).toBe("Popular right now");
  });
});

describe("filters", () => {
  it("knows every mood", () => {
    expect(MOODS.map((m) => m.id)).toEqual(["any", "edge", "laugh", "feelgood", "dark", "mind", "tears", "epic", "family", "comfort"]);
  });

  it("matches moods by genre, keyword and exclusions", () => {
    expect(matchesMood(mk(1, { genres: [53] }), "edge")).toBe(true);
    expect(matchesMood(mk(1, { genres: [35, 27] }), "laugh")).toBe(false);
    expect(matchesMood(mk(1, { genres: [18], keywords: ["Time Travel"] }), "mind")).toBe(true);
    expect(matchesMood(mk(1, { genres: [18, 10749] }), "tears")).toBe(true);
    expect(matchesMood(mk(1, { genres: [18] }), "tears")).toBe(false);
    expect(matchesMood(mk(1, { genres: [18], runtime: 170 }), "epic")).toBe(true);
    expect(matchesMood(mk(1, { genres: [18] }), "family")).toBe(false);
    expect(matchesMood(mk(1, { genres: [18] }), "any")).toBe(true);
    expect(matchesMood(mk(1, { genres: [18] }), "comfort")).toBe(true);
  });

  it("matches time by runtime and format", () => {
    expect(matchesTime(mk(1, { runtime: 110 }), "short")).toBe(true);
    expect(matchesTime(mk(1, { runtime: 0 }), "short")).toBe(false);
    expect(matchesTime(mk(1, { runtime: 160 }), "long")).toBe(true);
    expect(matchesTime(mk(1, { runtime: 130 }), "long")).toBe(false);
    expect(matchesTime(mk(1, { mediaType: "tv", runtime: 40 }), "short")).toBe(false);
    expect(matchesTime(mk(1, { mediaType: "tv" }), "episodes")).toBe(true);
    expect(matchesTime(mk(1), "episodes")).toBe(false);
    expect(matchesTime(mk(1), "any")).toBe(true);
  });

  it("combines format, region, mood and time", () => {
    const indian = mk(1, { originalLanguage: "ml", genres: [80], runtime: 100 });
    expect(passes(indian, { ...NO_FILTERS, region: "in", mood: "dark", time: "short" })).toBe(true);
    expect(passes(indian, { ...NO_FILTERS, region: "global" })).toBe(false);
    expect(passes(indian, { ...NO_FILTERS, format: "tv" })).toBe(false);
  });
});

describe("seeds", () => {
  it("is repeatable for a round and different across rounds", () => {
    expect(rng(1)()).toBe(rng(1)());
    const list = Array.from({ length: 20 }, (_, i) => i);
    expect(shuffled(list, 3)).toEqual(shuffled(list, 3));
    expect(shuffled(list, 3)).not.toEqual(shuffled(list, 4));
    expect([...shuffled(list, 3)].sort((a, b) => a - b)).toEqual(list);
  });

  it("picks loved first, then liked, then recent unrated, within the format", () => {
    const watched = [
      ...Array.from({ length: 8 }, (_, i) => mk(i + 1, { reaction: "love" })),
      ...Array.from({ length: 4 }, (_, i) => mk(20 + i, { reaction: "like" })),
      mk(30),
      mk(31, { reaction: "dislike" }),
      mk(40, { mediaType: "tv", reaction: "love" }),
    ];
    const seeds = pickSeeds(watched, 1, { ...NO_FILTERS, format: "movie" });
    expect(seeds).toHaveLength(10);
    expect(seeds.filter((s) => s.reaction === "love")).toHaveLength(6);
    expect(seeds.filter((s) => s.reaction === "like")).toHaveLength(3);
    expect(seeds.some((s) => s.key === "movie:30")).toBe(true);
    expect(seeds.some((s) => s.key === "tv:40" || s.key === "movie:31")).toBe(false);
    expect(pickSeeds(watched, 2, { ...NO_FILTERS, format: "movie" }).map((s) => s.key)).not.toEqual(seeds.map((s) => s.key));
  });

  it("uses every title when too few fit the format, and fills with the rest", () => {
    const watched = [mk(1, { reaction: "love" }), mk(2)];
    expect(pickSeeds(watched, 1, { ...NO_FILTERS, format: "tv" }).map((s) => s.key).sort()).toEqual(["movie:1", "movie:2"]);
    const many = Array.from({ length: 12 }, (_, i) => mk(i + 1, { reaction: "love" }));
    expect(pickSeeds(many, 1, NO_FILTERS)).toHaveLength(10);
  });
});
