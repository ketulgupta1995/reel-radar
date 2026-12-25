// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_RECENT, RECENT_KEY, addRecent, loadRecent, saveRecent } from "./recentPlaces";
import { TRACK_KEY, loadTrackButtons, saveTrackButtons } from "./trackButtons";
import { nextRate, stepRate } from "./player";

const at = (chapter: number, sentence: number) => ({ chapter, sentence, at: 1 });

describe("Recent places", () => {
  beforeEach(() => localStorage.clear());
  it("puts the newest first, one for places close together, and stops at the limit", () => {
    expect(addRecent([at(0, 5)], at(0, 9))).toEqual([at(0, 9)]);
    expect(addRecent([at(0, 5)], at(1, 5))).toEqual([at(1, 5), at(0, 5)]);
    let list = [at(0, 0)];
    for (let c = 1; c < 20; c++) list = addRecent(list, at(c, 0));
    expect(list).toHaveLength(MAX_RECENT);
  });
  it("is kept per book, and damaged storage reads as none", () => {
    saveRecent("a", [at(1, 2)]);
    saveRecent("b", [at(3, 4)]);
    expect(loadRecent("a")).toEqual([at(1, 2)]);
    localStorage.setItem(RECENT_KEY, '{"a":[null,{"chapter":-1}],"b":5}');
    expect(loadRecent("a")).toEqual([]);
    expect(loadRecent("b")).toEqual([]);
    localStorage.setItem(RECENT_KEY, "{");
    expect(loadRecent("a")).toEqual([]);
  });
});

describe("Previous and Next buttons", () => {
  beforeEach(() => localStorage.clear());
  it("skip unless chosen otherwise", () => {
    expect(loadTrackButtons()).toEqual({ previous: "skip", next: "skip" });
    saveTrackButtons({ previous: "mark", next: "chapter" });
    expect(loadTrackButtons()).toEqual({ previous: "mark", next: "chapter" });
    localStorage.setItem(TRACK_KEY, '{"previous":"explode"}');
    expect(loadTrackButtons()).toEqual({ previous: "skip", next: "skip" });
    localStorage.setItem(TRACK_KEY, "{");
    expect(loadTrackButtons()).toEqual({ previous: "skip", next: "skip" });
  });
});

describe("Speeds", () => {
  it("move in small steps within the limits, or to the next usual speed", () => {
    expect(stepRate(1.05, 1)).toBe(1.1);
    expect(stepRate(1.35, -1)).toBe(1.3);
    expect(stepRate(2, 1)).toBe(2);
    expect(stepRate(0.75, -1)).toBe(0.75);
    expect(nextRate(1.1, 1)).toBe(1.25);
    expect(nextRate(1.1, -1)).toBe(1);
    expect(nextRate(2, 1)).toBe(2);
    expect(nextRate(0.75, -1)).toBe(0.75);
  });
});
