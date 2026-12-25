// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { mk } from "@/test/fixtures";
import { requests, routeFetch, seed, stored } from "@/test/pages";
import { renderMovies, stubLaptop } from "@/test/movies";
import { Title } from "@/types/title";

const path = vi.hoisted(() => ({ current: "/reel-radar" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.current }));

import Tonight from "./page";
import { fillDetails } from "./movies";

const pick = (id: number, o: Partial<Title> = {}) => mk(id, { title: `Pick ${id}`, match: 90 - id, why: `Because you loved Seed ${id}`, ...o });
const picks = Array.from({ length: 6 }, (_, i) => pick(i + 1));

let fetchMock: ReturnType<typeof routeFetch>;
const setup = (o: { tonight?: unknown; title?: unknown; similar?: unknown } = {}) => {
  fetchMock = routeFetch({
    "/api/tonight": o.tonight ?? { picks },
    "/api/title": o.title ?? ((u: URL) => mk(Number(u.searchParams.get("id")), { title: `Pick ${u.searchParams.get("id")}`, runtime: 125, trailerYoutubeId: "yt1", cast: [{ id: 50, name: "Actor A" }], creators: [{ id: 60, name: "Dir B" }] })),
    "/api/similar": o.similar ?? { results: [mk(100, { title: "Similar One" })] },
    "/api/titles": { titles: [], missing: [] },
  });
};
const tonightBodies = () => requests(fetchMock, "/api/tonight").map((r) => JSON.parse(r.init!.body as string));
const cards = () => screen.getAllByRole("listitem").map((li) => within(li).getAllByText(/^Pick \d+$|^Saved \d+$/)[0].textContent);

beforeEach(() => {
  path.current = "/reel-radar";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T20:00:00"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Tonight", () => {
  it("shows three picks from the owner's loved titles and shuffles through them", async () => {
    seed({ watched: [mk(1000, { title: "Seed", reaction: "love", enrichedAt: "2026-12-01" })], dismissed: ["movie:77"] });
    setup();
    renderMovies(<Tonight />);
    expect(await screen.findByText("Pick 1")).toBeTruthy();
    expect(screen.getByText("SAT 12 DEC")).toBeTruthy();
    expect(cards()).toEqual(["Pick 1", "Pick 2", "Pick 3"]);
    expect(screen.getByText("89% MATCH")).toBeTruthy();
    expect(screen.getByText("Because you loved Seed 1")).toBeTruthy();
    const body = tonightBodies()[0];
    expect(body.seeds).toEqual([{ key: "movie:1000", title: "Seed", reaction: "love" }]);
    expect(body.exclude).toEqual(["movie:1000", "movie:77"]);
    expect(body.profile.genres).toEqual({ 18: 3 });
    fireEvent.click(screen.getByRole("button", { name: /Shuffle/ }));
    expect(cards()).toEqual(["Pick 4", "Pick 5", "Pick 6"]);
    fireEvent.click(screen.getByRole("button", { name: /Shuffle/ }));
    await waitFor(() => expect(tonightBodies()).toHaveLength(2));
    expect(tonightBodies()[1].exclude).toEqual(expect.arrayContaining(["movie:1", "movie:6"]));
  });

  it("mixes in watchlist titles that fit, and refetches when a filter changes", async () => {
    seed({ watchlist: [mk(500, { title: "Saved 500", genres: [80], runtime: 100 }), mk(501, { title: "Saved 501", mediaType: "tv" })] });
    setup({ tonight: { picks: [pick(1, { match: 40 })] } });
    renderMovies(<Tonight />);
    expect(await screen.findByText("Saved 500")).toBeTruthy();
    expect(screen.getAllByText("WATCHLIST")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Movies" }));
    await waitFor(() => expect(tonightBodies()).toHaveLength(2));
    expect(tonightBodies()[1].filters).toEqual({ format: "movie", region: "all", mood: "any", time: "any" });
    await waitFor(() => expect(screen.queryByText("Saved 501")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Under 2 h" }));
    fireEvent.click(screen.getByRole("button", { name: "Indian" }));
    fireEvent.click(screen.getByRole("button", { name: "Dark & gritty" }));
    await waitFor(() => expect(tonightBodies().at(-1).filters).toEqual({ format: "movie", region: "in", mood: "dark", time: "short" }));
    expect(screen.getByRole("button", { name: "Dark & gritty" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("offers loved titles again for a comfort rewatch, without asking TMDB", async () => {
    seed({ watched: [mk(1, { title: "Pick 1", reaction: "love" }), mk(2, { title: "Pick 2", reaction: "like" })] });
    setup();
    renderMovies(<Tonight />);
    await screen.findByText("Pick 3");
    const before = tonightBodies().length;
    fireEvent.click(screen.getByRole("button", { name: "Comfort rewatch" }));
    expect(await screen.findByText("You loved it")).toBeTruthy();
    expect(screen.queryByText("Pick 2")).toBeNull();
    expect(tonightBodies()).toHaveLength(before);
  });

  it("says when nothing fits, when comfort has nothing, and when TMDB is down", async () => {
    setup({ tonight: { picks: [] } });
    renderMovies(<Tonight />);
    expect(await screen.findByText("No picks match these filters.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Comfort rewatch" }));
    expect(await screen.findByText(/Love a few titles first/)).toBeTruthy();
  });

  it("opens on the last visit's picks while it asks again, without ones handled since", async () => {
    setup();
    const first = renderMovies(<Tonight />);
    await screen.findByText("Pick 1");
    first.unmount();

    seed({ dismissed: ["movie:1"] });
    let answer: (r: Response) => void = () => {};
    setup({ tonight: () => new Promise<Response>((r) => (answer = r)) });
    renderMovies(<Tonight />);
    await waitFor(() => expect(tonightBodies()).toHaveLength(1));
    expect(screen.queryByText("Finding picks…")).toBeNull();
    expect(cards()).toEqual(["Pick 2", "Pick 3", "Pick 4"]);

    // Shuffling while waiting works, and what was shuffled past stays away from the new list.
    fireEvent.click(screen.getByRole("button", { name: /Shuffle/ }));
    await act(async () => answer(new Response(JSON.stringify({ picks: [...picks.slice(1), pick(8), pick(9)] }))));
    await waitFor(() => expect(cards()).toEqual(["Pick 5", "Pick 6", "Pick 8"]));
  });

  it("shows a pick once when it's since been saved to the watchlist", async () => {
    setup({ tonight: { picks: picks.slice(0, 2) } });
    const first = renderMovies(<Tonight />);
    await screen.findByText("Pick 1");
    first.unmount();
    seed({ watchlist: [mk(1, { title: "Pick 1" })] });
    renderMovies(<Tonight />);
    await waitFor(() => expect(cards()).toEqual(["Pick 2", "Pick 1"]));
    expect(screen.getAllByText("WATCHLIST")).toHaveLength(1);
  });

  it("keeps the last picks when TMDB can't be reached, but not under other filters", async () => {
    setup();
    const first = renderMovies(<Tonight />);
    await screen.findByText("Pick 1");
    first.unmount();
    setup({ tonight: () => new Response("{}", { status: 502 }) });
    renderMovies(<Tonight />);
    await waitFor(() => expect(tonightBodies()).toHaveLength(1));
    expect(cards()).toEqual(["Pick 1", "Pick 2", "Pick 3"]);
    fireEvent.click(screen.getByRole("button", { name: "Movies" }));
    expect(await screen.findByText(/Couldn't reach TMDB/)).toBeTruthy();
  });

  it("reports a failed request", async () => {
    setup({ tonight: () => new Response("{}", { status: 502 }) });
    renderMovies(<Tonight />);
    expect(await screen.findByText(/Couldn't reach TMDB/)).toBeTruthy();
  });
});

describe("title sheet", () => {
  const openPick = async (n = 1) => {
    renderMovies(<Tonight />);
    fireEvent.click(await screen.findByText(`Pick ${n}`));
    return screen.findByRole("dialog");
  };

  it("logs a pick as watched with a reaction, and it leaves Tonight", async () => {
    setup();
    const dialog = await openPick();
    expect(await within(dialog).findByText("2h 5m", { exact: false })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Dir B" }).getAttribute("href")).toBe("/reel-radar/person/60");
    expect(within(dialog).getByRole("link", { name: "Actor A" }).getAttribute("href")).toBe("/reel-radar/person/50");
    expect(await within(dialog).findByText("Similar One")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Watched" }));
    expect(within(dialog).getByText("How was it?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Loved" }));
    const w = stored().watched;
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ id: 1, reaction: "love", watchedAt: "2026-12-12", runtime: 125 });
    expect(w[0].why).toBeUndefined();
    expect(within(dialog).getByText("Your reaction")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Loved" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(dialog).getByRole("button", { name: "Liked" }));
    expect(stored().watched[0].reaction).toBe("like");
    fireEvent.click(within(dialog).getByRole("button", { name: "Liked" }));
    expect(stored().watched[0].reaction).toBeUndefined();
    fireEvent.change(within(dialog).getByLabelText("Watched on"), { target: { value: "2026-11-01" } });
    expect(stored().watched[0].watchedAt).toBe("2026-11-01");
    fireEvent.change(within(dialog).getByLabelText("Watched on"), { target: { value: "" } });
    expect(stored().watched[0].watchedAt).toBeUndefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Pick 1")).toBeNull();
  });

  it("logs with Skip and an earlier date", async () => {
    setup();
    const dialog = await openPick(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "Watched" }));
    fireEvent.change(within(dialog).getByLabelText("Watched on"), { target: { value: "2026-10-10" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Skip" }));
    expect(stored().watched[0]).toMatchObject({ id: 2, watchedAt: "2026-10-10" });
    expect(stored().watched[0].reaction).toBeUndefined();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove from watched" }));
    expect(stored().watched).toEqual([]);
  });

  it("adds to and takes off the watchlist, dismisses and restores, and plays the trailer", async () => {
    setup();
    const dialog = await openPick();
    await within(dialog).findByText("Similar One");
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Watchlist" }));
    expect(stored().watchlist[0]).toMatchObject({ id: 1, addedAt: "2026-12-12" });
    fireEvent.click(within(dialog).getByRole("button", { name: "On watchlist" }));
    expect(stored().watchlist).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Not interested" }));
    expect(stored().dismissed).toEqual(["movie:1"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore from Not interested" }));
    expect(stored().dismissed).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Trailer" }));
    expect(within(dialog).getByTitle("Pick 1 trailer").getAttribute("src")).toContain("youtube-nocookie.com/embed/yt1");
    fireEvent.click(within(dialog).getByText("Similar One"));
    expect(await screen.findByRole("dialog", { name: "Similar One" })).toBeTruthy();
  });

  it("ticks seasons of a series, which logs it", async () => {
    setup({
      tonight: { picks: [pick(7, { mediaType: "tv" })] },
      title: mk(7, { mediaType: "tv", title: "Pick 7", numberOfSeasons: 3, trailerYoutubeId: "yt" }),
      similar: { results: [] },
    });
    const dialog = await openPick(7);
    fireEvent.click(await within(dialog).findByRole("button", { name: "S2" }));
    expect(stored().watched[0]).toMatchObject({ id: 7, watchedSeasons: [2] });
    expect(within(dialog).getByText("How was it?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "S1" }));
    expect(stored().watched[0].watchedSeasons).toEqual([1, 2]);
    fireEvent.click(within(dialog).getByRole("button", { name: "S2" }));
    expect(stored().watched[0].watchedSeasons).toEqual([1]);
    expect(within(dialog).getByText("Nothing similar found.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Trailer" }));
    expect(within(dialog).getByTitle("Pick 7 trailer")).toBeTruthy();
  });

  it("closes on Escape and on the backdrop, and survives failed detail requests", async () => {
    setup({ title: () => new Response("{}", { status: 500 }), similar: () => new Response("{}", { status: 500 }) });
    const dialog = await openPick();
    expect(await within(dialog).findByText("Nothing similar found.")).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Trailer" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByText("Pick 1"));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens as a side panel on a laptop, with the rail", async () => {
    stubLaptop();
    setup();
    renderMovies(<Tonight />);
    fireEvent.click(await screen.findByText("Pick 1"));
    expect(await screen.findByRole("complementary", { name: "Pick 1" })).toBeTruthy();
    const rail = screen.getByRole("navigation", { name: "Reel Radar" });
    expect(within(rail).getByRole("link", { name: "Tonight" }).getAttribute("aria-current")).toBe("page");
    expect(within(rail).getByRole("link", { name: /Rate your history/ }).getAttribute("href")).toBe("/reel-radar/rate");
  });
});

describe("details catch-up", () => {
  it("takes in another device's changes, and keeps this copy when the server can't be reached", async () => {
    seed({ watched: [mk(1000, { title: "Seed", reaction: "love", enrichedAt: "x" })] });
    setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockImplementation(async (input: string) => {
      if (String(input).startsWith("/api/sync")) throw new Error("offline");
      return new Response(JSON.stringify({ picks }));
    });
    renderMovies(<Tonight />);
    expect(await screen.findByText("Pick 1")).toBeTruthy();
    seed({ watched: [mk(1000, { title: "Seed", reaction: "love", enrichedAt: "x" })], dismissed: ["movie:1"] });
    act(() => {
      window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: ["planner-daily"] } }));
      window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: ["library"] } }));
    });
    await waitFor(() => expect(screen.queryByText("Pick 1")).toBeNull());
  });

  it("fills in saved titles in batches and stops at a failure", async () => {
    seed({ watched: Array.from({ length: 45 }, (_, i) => mk(i + 1, { reaction: i === 0 ? "love" : undefined })) });
    let calls = 0;
    fetchMock = routeFetch({
      "/api/titles": (_u: URL, init?: RequestInit) => {
        calls++;
        if (calls === 3) return new Response("{}", { status: 502 });
        const { keys } = JSON.parse(init!.body as string);
        return { titles: keys.map((k: string) => mk(Number(k.split(":")[1]), { runtime: 99 })), missing: [] };
      },
    });
    const onState = vi.fn();
    await fillDetails("2026-12-12", onState);
    expect(calls).toBe(2);
    expect(onState).toHaveBeenCalledTimes(2);
    expect(stored().watched.every((t) => t.runtime === 99 && t.enrichedAt === "2026-12-12")).toBe(true);
    expect(stored().watched[0].reaction).toBe("love");
    await fillDetails("2026-12-12", onState);
    expect(calls).toBe(2);
  });

  it("gives up quietly when offline", async () => {
    seed({ watched: [mk(1)] });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await act(() => fillDetails("2026-12-12", vi.fn()));
    expect(stored().watched[0].enrichedAt).toBeUndefined();
  });
});
