import { describe, expect, it } from "vitest";
import { mk } from "@/test/fixtures";
import { empty } from "@/lib/syncDocs";
import {
  addToWatchlist,
  applyDetails,
  dismiss,
  findTitle,
  markWatched,
  needsDetails,
  removeFromWatchlist,
  restore,
  restoreAll,
  setReaction,
  setSeasons,
  setWatchedDate,
  statusOf,
  unwatch,
} from "./library";

const T = "2026-12-12";
const st = (o: Partial<ReturnType<typeof empty>> = {}) => ({ ...empty(), ...o });

describe("library changes", () => {
  it("logs a title as watched, off the watchlist and Not interested", () => {
    const s = st({ watchlist: [mk(1, { addedAt: "2026-01-01" })], dismissed: ["movie:1"] });
    const next = markWatched(s, mk(1, { why: "w", match: 80 }), T, "love");
    expect(next.watched).toEqual([mk(1, { watchedAt: T, watchedSeasons: [], reaction: "love" })]);
    expect(next.watchlist).toEqual([]);
    expect(next.dismissed).toEqual([]);
    expect(statusOf(next, "movie:1")).toBe("watched");
  });

  it("updating a watched title keeps its date, place and seasons", () => {
    const s = st({ watched: [mk(1, { watchedAt: "2026-01-02", watchedSeasons: [1] }), mk(2)] });
    const next = markWatched(s, mk(1), T, "dislike");
    expect(next.watched.map((t) => t.id)).toEqual([1, 2]);
    expect(next.watched[0]).toMatchObject({ watchedAt: "2026-01-02", watchedSeasons: [1], reaction: "dislike" });
    expect(markWatched(s, mk(1), T).watched[0].reaction).toBeUndefined();
  });

  it("sets and clears the reaction and date", () => {
    let s = markWatched(st(), mk(1), T);
    s = setReaction(s, "movie:1", "like");
    expect(s.watched[0].reaction).toBe("like");
    s = setReaction(s, "movie:1", null);
    expect("reaction" in s.watched[0]).toBe(false);
    s = setWatchedDate(s, "movie:1", "2025-05-05");
    expect(s.watched[0].watchedAt).toBe("2025-05-05");
    s = setWatchedDate(s, "movie:1", null);
    expect("watchedAt" in s.watched[0]).toBe(false);
  });

  it("ticking a season logs the show, and seasons stay sorted", () => {
    const show = mk(5, { mediaType: "tv", numberOfSeasons: 3 });
    let s = setSeasons(st({ watchlist: [show] }), show, [2, 1, 2], T);
    expect(statusOf(s, "tv:5")).toBe("watched");
    expect(s.watched[0].watchedSeasons).toEqual([1, 2]);
    s = setSeasons(s, show, [3], T);
    expect(s.watched[0].watchedSeasons).toEqual([3]);
    expect(s.watched[0].watchedAt).toBe(T);
  });

  it("removes from watched", () => {
    expect(unwatch(markWatched(st(), mk(1), T), "movie:1").watched).toEqual([]);
  });

  it("adds to the watchlist with the date, once, and not when watched", () => {
    let s = addToWatchlist(st({ dismissed: ["movie:1"] }), mk(1, { why: "x" }), T);
    expect(s.watchlist).toEqual([mk(1, { addedAt: T })]);
    expect(s.dismissed).toEqual([]);
    expect(addToWatchlist(s, mk(1), T)).toBe(s);
    const w = markWatched(st(), mk(2), T);
    expect(addToWatchlist(w, mk(2), T)).toBe(w);
    s = removeFromWatchlist(s, "movie:1");
    expect(s.watchlist).toEqual([]);
    expect(statusOf(s, "movie:1")).toBeNull();
  });

  it("dismisses and restores", () => {
    let s = dismiss(st({ watchlist: [mk(1)] }), mk(1));
    expect(s.watchlist).toEqual([]);
    expect(statusOf(s, "movie:1")).toBe("dismissed");
    expect(dismiss(s, mk(1)).dismissed).toEqual(["movie:1"]);
    s = dismiss(s, mk(2));
    expect(restore(s, "movie:1").dismissed).toEqual(["movie:2"]);
    expect(restoreAll(s).dismissed).toEqual([]);
  });

  it("finds a saved title", () => {
    const s = st({ watched: [mk(1)], watchlist: [mk(2)] });
    expect(findTitle(s, "movie:2")?.id).toBe(2);
    expect(findTitle(s, "movie:3")).toBeUndefined();
  });
});

describe("details", () => {
  it("lists titles without details and fills them in, keeping the owner's choices", () => {
    const s = st({
      watched: [mk(1, { reaction: "love", watchedAt: "2026-01-01", watchedSeasons: [] }), mk(2, { enrichedAt: "2026-01-01" }), mk(3)],
      watchlist: [mk(4, { addedAt: "2026-02-02" })],
    });
    expect(needsDetails(s)).toEqual(["movie:1", "movie:3", "movie:4"]);
    const fresh = [
      mk(1, { title: "Fresh", runtime: 120, keywords: ["k"], trailerYoutubeId: "yt", reaction: undefined }),
      mk(4, { runtime: 90 }),
    ];
    const next = applyDetails(s, fresh, ["movie:1", "movie:3", "movie:4"], T);
    expect(next.watched[0]).toEqual(
      mk(1, { title: "Fresh", runtime: 120, keywords: ["k"], reaction: "love", watchedAt: "2026-01-01", watchedSeasons: [], enrichedAt: T })
    );
    expect(next.watched[1]).toEqual(s.watched[1]);
    expect(next.watched[2]).toEqual(mk(3, { enrichedAt: T }));
    expect(next.watchlist[0]).toEqual(mk(4, { runtime: 90, addedAt: "2026-02-02", enrichedAt: T }));
    expect(needsDetails(next)).toEqual([]);
  });
});
