// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mk } from "@/test/fixtures";
import { requests, routeFetch, seed, stored } from "@/test/pages";
import { renderMovies } from "@/test/movies";

const nav = vi.hoisted(() => ({ path: "/reel-radar/find", id: "7" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useParams: () => ({ id: nav.id }) }));

import Find from "./page";
import Person from "../person/[id]/page";

const feed = (u: URL) => {
  const page = Number(u.searchParams.get("page"));
  const base = page === 2 ? 20 : 0;
  return {
    results: [mk(base + 1, { title: `Feed ${base + 1}` }), mk(base + 2, { title: `Feed ${base + 2}`, mediaType: "tv" }), mk(3, { title: "Seen 3" })],
    genres: { movie: [{ id: 80, name: "Crime" }], tv: [{ id: 10759, name: "Action & Adventure" }] },
  };
};

let fetchMock: ReturnType<typeof routeFetch>;
const discoverUrls = () => requests(fetchMock, "/api/discover").map((r) => r.url.search);

beforeEach(() => {
  nav.path = "/reel-radar/find";
  window.history.replaceState(null, "", "/reel-radar/find");
});
afterEach(() => vi.useRealTimers());

describe("Find", () => {
  it("shows the popular feed without watched or dismissed titles, and filters it", async () => {
    seed({ watched: [mk(3)], dismissed: ["movie:99"], watchlist: [mk(2, { mediaType: "tv" })] });
    fetchMock = routeFetch({ "/api/discover": feed, "/api/title": mk(1), "/api/similar": { results: [] } });
    renderMovies(<Find />);
    expect(await screen.findByText("Feed 1")).toBeTruthy();
    expect(screen.queryByText("Seen 3")).toBeNull();
    expect(screen.getByText("HIDING 2 YOU'VE WATCHED OR DISMISSED")).toBeTruthy();
    expect(screen.getByText(/Series · Watchlist/)).toBeTruthy();
    expect(discoverUrls()[0]).toBe("?type=all&region=all&sort=popular&page=1");

    fireEvent.click(screen.getByRole("button", { name: "New releases" }));
    await waitFor(() => expect(discoverUrls().at(-1)).toBe("?type=all&region=all&sort=new&page=1"));
    fireEvent.click(screen.getByRole("button", { name: "Series" }));
    await waitFor(() => expect(discoverUrls().at(-1)).toContain("type=tv"));
    expect(within(screen.getByLabelText("Genre")).getByText("Action & Adventure")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Movies" }));
    fireEvent.click(screen.getByRole("button", { name: "Indian" }));
    await waitFor(() => expect(discoverUrls().at(-1)).toBe("?type=all&region=in&sort=new&page=1"));
    fireEvent.change(screen.getByLabelText("Genre"), { target: { value: "80" } });
    await waitFor(() => expect(discoverUrls().at(-1)).toBe("?type=all&region=in&sort=new&page=1&genre=80"));

    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Feed 21")).toBeTruthy();
    expect(screen.getByText("Feed 1")).toBeTruthy();
    expect(discoverUrls().at(-1)).toContain("page=2");

    fireEvent.click(screen.getByText("Feed 1"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Watchlist" }));
    expect(stored().watchlist.map((t) => t.id)).toEqual([2, 1]);
  });

  it("searches titles and people after a pause, from ?q= too", async () => {
    window.history.replaceState(null, "", "/reel-radar/find?q=bong");
    fetchMock = routeFetch({
      "/api/discover": feed,
      "/api/search": (u: URL) =>
        u.searchParams.get("query") === "nobody"
          ? { results: [], people: [] }
          : { results: [mk(50, { title: "Mother" })], people: [{ id: 7, name: "Bong Joon-ho", department: "Directing" }, { id: 8, name: "No Dept", department: "" }] },
    });
    renderMovies(<Find />);
    expect(await screen.findByText("Mother")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Bong Joon-ho/ }).getAttribute("href")).toBe("/reel-radar/person/7");
    expect(requests(fetchMock, "/api/search")[0].url.search).toBe("?query=bong&people=1");
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nobody" } });
    expect(await screen.findByText("Nothing found for “nobody”.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "" } });
    expect(await screen.findByText("Feed 1")).toBeTruthy();
  });

  it("reports a failed feed and an empty one", async () => {
    fetchMock = routeFetch({ "/api/discover": () => new Response("{}", { status: 500 }) });
    renderMovies(<Find />);
    expect(await screen.findByText(/Couldn't load titles/)).toBeTruthy();
  });

  it("says when everything is already seen", async () => {
    fetchMock = routeFetch({ "/api/discover": { results: [] } });
    renderMovies(<Find />);
    expect(await screen.findByText("Nothing new here.")).toBeTruthy();
  });
});

describe("Person", () => {
  it("lists a person's titles with what the owner has done", async () => {
    nav.path = "/reel-radar/person/7";
    seed({ watched: [mk(1, { reaction: "love" }), mk(2), mk(5, { reaction: "like" }), mk(6, { reaction: "dislike" })], watchlist: [mk(3)], dismissed: ["movie:4"] });
    fetchMock = routeFetch({
      "/api/person/7": { name: "Bong Joon-ho", titles: [1, 2, 3, 4, 5, 6, 9].map((id) => mk(id, { title: `T${id}` })) },
      "/api/title": mk(9),
      "/api/similar": { results: [] },
    });
    renderMovies(<Person />);
    expect(await screen.findByRole("heading", { name: "Bong Joon-ho" })).toBeTruthy();
    expect(screen.getByText("7 TITLES · YOU'VE SEEN 4")).toBeTruthy();
    for (const label of ["2015 · Loved", "2015 · Watched", "2015 · Watchlist", "2015 · Not interested", "2015 · Liked", "2015 · Didn't like"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    const tabs = screen.getByRole("navigation", { name: "Tabs" });
    expect(within(tabs).getByRole("link", { name: "Find" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByText("T9"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("reports a failure", async () => {
    nav.path = "/reel-radar/person/7";
    routeFetch({ "/api/person/7": () => new Response("{}", { status: 500 }) });
    renderMovies(<Person />);
    expect(await screen.findByText(/Couldn't load this person/)).toBeTruthy();
    await act(async () => {});
  });
});
