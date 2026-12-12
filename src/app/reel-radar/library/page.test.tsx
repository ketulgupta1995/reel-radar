// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mk } from "@/test/fixtures";
import { requests, routeFetch, seed, stored } from "@/test/pages";
import { renderMovies } from "@/test/movies";

vi.mock("next/navigation", () => ({ usePathname: () => "/reel-radar/library" }));

import Library from "./page";
import Rate from "../rate/page";

const names = () => screen.getAllByRole("listitem").map((li) => li.querySelector(".truncate")?.textContent);

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  window.history.replaceState(null, "", "/reel-radar/library");
  fetchMock = routeFetch({
    "/api/titles": (_u: URL, init?: RequestInit) => ({
      titles: JSON.parse(init!.body as string)
        .keys.filter((k: string) => k !== "movie:404")
        .map((k: string) => mk(Number(k.split(":")[1]), { mediaType: k.startsWith("tv") ? "tv" : "movie", title: `Gone ${k.split(":")[1]}`, enrichedAt: "x" })),
      missing: [],
    }),
    "/api/title": mk(1),
    "/api/similar": { results: [] },
  });
});
afterEach(() => vi.restoreAllMocks());

describe("Library", () => {
  const watchlist = [
    mk(1, { title: "Crime one", genres: [80], runtime: 150, addedAt: "2026-10-01", enrichedAt: "x" }),
    mk(2, { title: "Romance", genres: [10749], runtime: 90, addedAt: "2026-12-01", enrichedAt: "x" }),
    mk(3, { title: "Show", mediaType: "tv", genres: [80], runtime: 50, episodes: 8, enrichedAt: "x" }),
    mk(4, { title: "No length", genres: [99], enrichedAt: "x" }),
  ];
  const watched = [
    mk(10, { title: "Zodiac", genres: [80], reaction: "love", watchedAt: "2026-11-01", enrichedAt: "x" }),
    mk(11, { title: "Bad", genres: [10749], reaction: "dislike", enrichedAt: "x" }),
    mk(12, { title: "Alpha", mediaType: "tv", watchedSeasons: [1, 2], reaction: "like", watchedAt: "2026-12-05", enrichedAt: "x" }),
    mk(13, { title: "Plain", originalLanguage: "hi", enrichedAt: "x" }),
  ];

  it("sorts the watchlist by match, date added and length, and filters it", async () => {
    seed({ watchlist, watched });
    renderMovies(<Library />);
    await screen.findByText("Crime one");
    expect(names()).toEqual(["Crime one", "Show", "No length", "Romance"]);
    expect(screen.getAllByText(/^\d+%$/)).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Recently added" }));
    expect(names()).toEqual(["Romance", "Crime one", "No length", "Show"]);
    fireEvent.click(screen.getByRole("button", { name: "Shortest" }));
    expect(names()).toEqual(["Romance", "Crime one", "Show", "No length"]);
    fireEvent.click(screen.getByRole("button", { name: "Series" }));
    expect(names()).toEqual(["Show"]);
    fireEvent.click(screen.getByRole("button", { name: "Indian" }));
    expect(screen.getByText("Nothing on your watchlist here.")).toBeTruthy();
  });

  it("lists watched titles with reactions, in three orders", async () => {
    seed({ watched });
    renderMovies(<Library />);
    fireEvent.click(await screen.findByRole("button", { name: /^Watched/ }));
    expect(names()).toEqual(["Alpha", "Zodiac", "Plain", "Bad"]);
    expect(screen.getByText("LOVED")).toBeTruthy();
    expect(screen.getByText("NOPE")).toBeTruthy();
    expect(screen.getByText("Series · S1, S2 · 5 Dec 2026")).toBeTruthy();
    expect(screen.getAllByText("2015 · Earlier")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Loved first" }));
    expect(names()).toEqual(["Zodiac", "Alpha", "Plain", "Bad"]);
    fireEvent.click(screen.getByRole("button", { name: "A–Z" }));
    expect(names()).toEqual(["Alpha", "Bad", "Plain", "Zodiac"]);
    fireEvent.click(screen.getByText("Zodiac"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("opens on ?tab=, loads dismissed titles, restores one and all", async () => {
    window.history.replaceState(null, "", "/reel-radar/library?tab=dismissed");
    seed({ dismissed: ["movie:5", "movie:404", "tv:6"] });
    renderMovies(<Library />);
    expect(await screen.findByText("Gone 5")).toBeTruthy();
    expect(names()).toEqual(["Gone 6", "movie:404", "Gone 5"]);
    expect(requests(fetchMock, "/api/titles")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "A–Z" }));
    expect(names()).toEqual(["Gone 5", "Gone 6", "movie:404"]);
    fireEvent.click(within(screen.getAllByRole("listitem")[0]).getByRole("button", { name: "RESTORE" }));
    expect(stored().dismissed).toEqual(["movie:404", "tv:6"]);
    fireEvent.click(screen.getByRole("button", { name: "Restore all" }));
    expect(stored().dismissed).toEqual([]);
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });

  it("shows empty states and survives a failed dismissed lookup", async () => {
    fetchMock = routeFetch({ "/api/titles": () => new Response("{}", { status: 500 }) });
    window.history.replaceState(null, "", "/reel-radar/library?tab=watched");
    renderMovies(<Library />);
    expect(await screen.findByText("Nothing watched here yet.")).toBeTruthy();
    seed({ dismissed: ["movie:5"] });
  });

  it("exports, imports and resets from the menu", async () => {
    seed({ watched: [mk(1)] });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderMovies(<Library />);
    fireEvent.click(await screen.findByRole("button", { name: "Backup and reset" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export backup" }));
    expect(click).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Backup and reset" }));
    expect(screen.getByRole("menuitem", { name: "Rate your history" }).getAttribute("href")).toBe("/reel-radar/rate");
    const file = new File([JSON.stringify({ watched: [mk(2)], watchlist: [mk(3)] })], "b.json", { type: "application/json" });
    fireEvent.click(screen.getByRole("menuitem", { name: "Import backup" }));
    fireEvent.change(screen.getByLabelText("Backup file"), { target: { files: [file] } });
    expect(await screen.findByText("Imported. 2 watched, 1 on the watchlist.")).toBeTruthy();
    expect(stored().watched.map((t) => t.id)).toEqual([1, 2]);
    fireEvent.change(screen.getByLabelText("Backup file"), { target: { files: [new File(["nope"], "b.json")] } });
    expect(await screen.findByText("Invalid JSON backup file.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Backup file"), { target: { files: [] } });

    fireEvent.click(screen.getByRole("button", { name: "Backup and reset" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Reset all…" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Backup and reset" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Reset all…" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Reset all" }));
    expect(await screen.findByText("Everything was cleared.")).toBeTruthy();
    expect(stored().watched).toEqual([]);
  });
});

describe("Rate your history", () => {
  const watched = [
    mk(1, { title: "Old", year: 1995, genres: [80], enrichedAt: "x" }),
    mk(2, { title: "Mid", year: 2012, genres: [18], reaction: "like", enrichedAt: "x" }),
    mk(3, { title: "New", year: 2023, genres: [18], originalLanguage: "ta", enrichedAt: "x" }),
  ];

  it("cycles a title through loved, liked, didn't like and none", async () => {
    seed({ watched });
    renderMovies(<Rate />);
    expect(await screen.findByText("1 OF 3 RATED")).toBeTruthy();
    const tile = () => screen.getByRole("button", { name: /^New,/ });
    expect(tile().getAttribute("aria-label")).toBe("New, no reaction");
    fireEvent.click(tile());
    expect(stored().watched[2].reaction).toBe("love");
    expect(tile().getAttribute("aria-label")).toBe("New, loved");
    fireEvent.click(tile());
    expect(stored().watched[2].reaction).toBe("like");
    fireEvent.click(tile());
    expect(stored().watched[2].reaction).toBe("dislike");
    expect(screen.getByText("2 OF 3 RATED")).toBeTruthy();
    fireEvent.click(tile());
    expect(stored().watched[2].reaction).toBeUndefined();
  });

  it("filters by unrated, decade, genre and region, keeping tapped titles", async () => {
    seed({ watched });
    renderMovies(<Rate />);
    await screen.findByText("1 OF 3 RATED");
    const tiles = () => screen.getAllByRole("button", { name: /, (no reaction|loved|liked|didn't like)$/ }).map((b) => b.getAttribute("aria-label")!.split(",")[0]);
    expect(tiles()).toEqual(["New", "Mid", "Old"]);
    fireEvent.click(screen.getByRole("button", { name: "Unrated only" }));
    expect(tiles()).toEqual(["New", "Old"]);
    fireEvent.click(screen.getByRole("button", { name: "Old, no reaction" }));
    expect(tiles()).toEqual(["New", "Old"]);
    fireEvent.click(screen.getByRole("button", { name: "Unrated only" }));
    fireEvent.click(screen.getByRole("button", { name: "2010s" }));
    expect(tiles()).toEqual(["Mid"]);
    fireEvent.click(screen.getByRole("button", { name: "Earlier" }));
    expect(tiles()).toEqual(["Old"]);
    fireEvent.click(screen.getByRole("button", { name: "Any year" }));
    fireEvent.change(screen.getByLabelText("Genre"), { target: { value: "18" } });
    expect(tiles()).toEqual(["New", "Mid"]);
    fireEvent.click(screen.getByRole("button", { name: "Indian" }));
    expect(tiles()).toEqual(["New"]);
    fireEvent.click(screen.getByRole("button", { name: "Indian" }));
    fireEvent.click(screen.getByRole("button", { name: "Global" }));
    expect(tiles()).toEqual(["Mid"]);
    fireEvent.click(screen.getByRole("button", { name: "2020s" }));
    expect(screen.getByText("Nothing matches these filters.")).toBeTruthy();
  });

  it("pages long histories and explains an empty one", async () => {
    seed({ watched: Array.from({ length: 65 }, (_, i) => mk(i + 1, { enrichedAt: "x" })) });
    const { unmount } = renderMovies(<Rate />);
    fireEvent.click(await screen.findByRole("button", { name: "Show more (5 left)" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /no reaction/ })).toHaveLength(65));
    unmount();
    localStorage.clear();
    renderMovies(<Rate />);
    expect(await screen.findByText("Titles you've watched will show up here.")).toBeTruthy();
  });
});
