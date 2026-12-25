import { describe, expect, it } from "vitest";
import { mk } from "@/test/fixtures";
import { computeStats, minutesOf, yearsOf } from "./movieStats";
import { languageName } from "./genres";

const nolan = { id: 1, name: "Nolan" };
const bale = { id: 2, name: "Bale" };

describe("minutesOf", () => {
  it("counts films by runtime and series by episodes and seasons watched", () => {
    expect(minutesOf(mk(1, { runtime: 120 }))).toBe(120);
    expect(minutesOf(mk(1))).toBe(0);
    expect(minutesOf(mk(2, { mediaType: "tv", runtime: 50 }))).toBe(0);
    expect(minutesOf(mk(2, { mediaType: "tv", runtime: 50, episodes: 20 }))).toBe(1000);
    expect(minutesOf(mk(2, { mediaType: "tv", runtime: 50, episodes: 20, numberOfSeasons: 4, watchedSeasons: [1] }))).toBe(250);
  });
});

describe("computeStats", () => {
  const watched = [
    mk(1, { genres: [80, 53], reaction: "love", watchedAt: "2026-03-01", runtime: 150, creators: [nolan], cast: [bale], originalLanguage: "en" }),
    mk(2, { genres: [80], reaction: "love", watchedAt: "2026-04-01", runtime: 90, creators: [nolan], cast: [bale], originalLanguage: "en" }),
    mk(3, { genres: [80], reaction: "love", watchedAt: "2025-01-01", originalLanguage: "hi" }),
    mk(4, { genres: [10749], reaction: "dislike", watchedAt: "2026-05-01", originalLanguage: "hi" }),
    mk(5, { genres: [10749, 99999], reaction: "dislike", watchedAt: "2026-06-01", mediaType: "tv", originalLanguage: "en" }),
    mk(6, { genres: [35] }),
    mk(7, { genres: [80], reaction: "like", watchedAt: "2026-07-01" }),
  ];

  it("lists years newest first", () => {
    expect(yearsOf(watched)).toEqual(["2026", "2025"]);
  });

  it("sums a year", () => {
    const s = computeStats(watched, "2026");
    expect(s.count).toBe(5);
    expect(s.hours).toBe(4);
    expect(s.lovedPct).toBe(40);
    expect(s.genres.map((g) => [g.name, g.loved, g.disliked])).toEqual([
      ["Crime", 2, 0],
      ["Romance", 0, 2],
      ["Thriller", 1, 0],
    ]);
    expect(s.indianPct).toBe(20);
    expect(s.lovedIndianPct).toBe(0);
    expect(s.lovedGlobalPct).toBe(50);
    expect(s.directors).toEqual([{ id: 1, name: "Nolan", count: 2 }]);
    expect(s.actors).toEqual([{ id: 2, name: "Bale", count: 2 }]);
    expect(s.persona?.name).toBe("The Slow-Burn Detective");
    expect(s.persona?.line).toBe("You keep coming back to crime, English titles most of all. Romance mostly misses.");
  });

  it("counts undated titles in all time and filters by format and region", () => {
    const all = computeStats(watched, "all");
    expect(all.count).toBe(7);
    expect(all.undated).toBe(1);
    expect(computeStats(watched, "all", "tv").count).toBe(1);
    expect(computeStats(watched, "all", "both", "in").count).toBe(2);
  });

  it("has no persona or shares with too little to go on", () => {
    const s = computeStats([], "2026");
    expect(s).toMatchObject({ count: 0, hours: 0, lovedPct: 0, indianPct: 0, persona: null, genres: [] });
  });

  it("names a persona from loved titles once there are five", () => {
    const loved = [1, 2, 3, 4, 5].map((i) => mk(i, { genres: [35], reaction: "love" }));
    expect(computeStats(loved, "all").persona).toEqual({ name: "The Comedy Connoisseur", line: "You love comedy." });
    const odd = [1, 2, 3].map((i) => mk(i, { genres: [37], reaction: "like", originalLanguage: "xx" }));
    expect(computeStats(odd, "all").persona).toEqual({ name: "The Omnivore", line: "You keep coming back to western, XX titles most of all." });
    const unknown = [1, 2, 3].map((i) => mk(i, { genres: [99999] }));
    expect(computeStats(unknown, "all").persona?.line).toBe("You keep coming back to a bit of everything.");
  });

  it("names languages", () => {
    expect(languageName("hi")).toBe("Hindi");
    expect(languageName()).toBe("");
  });
});
