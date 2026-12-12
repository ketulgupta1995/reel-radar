// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { mk } from "@/test/fixtures";
import { routeFetch, seed } from "@/test/pages";
import { renderMovies, stubLaptop } from "@/test/movies";

vi.mock("next/navigation", () => ({ usePathname: () => "/reel-radar/stats" }));

import Stats from "./page";

const nolan = { id: 7, name: "Nolan" };
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T20:00:00"));
  routeFetch({});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Stats", () => {
  const watched = [
    mk(1, { genres: [80], reaction: "love", watchedAt: "2026-03-01", runtime: 120, creators: [nolan], cast: [nolan], enrichedAt: "x" }),
    mk(2, { genres: [80], reaction: "love", watchedAt: "2026-04-01", runtime: 120, creators: [nolan], enrichedAt: "x" }),
    mk(3, { genres: [10749], reaction: "dislike", watchedAt: "2026-05-01", originalLanguage: "hi", enrichedAt: "x" }),
    mk(4, { genres: [35], reaction: "like", watchedAt: "2024-05-01", enrichedAt: "x" }),
    mk(6, { genres: [80], reaction: "like", watchedAt: "2026-06-01", enrichedAt: "x" }),
    mk(5, { genres: [35], enrichedAt: "x" }),
  ];

  it("shows this year, then other years and all time", async () => {
    seed({ watched });
    renderMovies(<Stats />);
    expect(await screen.findByText("The Slow-Burn Detective")).toBeTruthy();
    expect(screen.getByRole("button", { name: "2026" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("~4")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Genres" }).textContent).toContain("Crime: 2 loved, 0 didn't like");
    const directors = screen.getByRole("region", { name: "Directors you love" });
    expect(within(directors).getByRole("link", { name: "Nolan" }).getAttribute("href")).toBe("/reel-radar/person/7");
    expect(within(screen.getByRole("region", { name: "Actors you love" })).getByText("Nobody shows up twice yet.")).toBeTruthy();
    expect(screen.getByText("25%")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "2024" }));
    expect(screen.getByText("React to a few titles to see this.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(screen.getByText("1 WITH NO WATCH DATE COUNT ONLY IN ALL TIME")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Series" }));
    expect(screen.getByText("Nothing watched yet.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2026" }));
    expect(screen.getByText("Nothing watched in 2026.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All" , pressed: false }));
    fireEvent.click(within(screen.getByRole("group", { name: "Region" })).getByRole("button", { name: "Indian" }));
    expect(screen.getByText("100%")).toBeTruthy();
  });

  it("offers this year with nothing logged, and lays out two columns on a laptop", async () => {
    stubLaptop();
    seed({ watched: [mk(9, { reaction: "love", watchedAt: "2026-01-02", enrichedAt: "x" })] });
    renderMovies(<Stats />);
    expect(await screen.findByRole("region", { name: "Genres" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Persona" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^20/ }).map((b) => b.textContent)).toEqual(["2026"]);
  });
});
