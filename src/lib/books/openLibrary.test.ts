import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test/fixtures";
import { freeYear, lookUpBook, readLookup } from "./openLibrary";

afterEach(() => vi.unstubAllGlobals());

const NOW = new Date("2026-12-20T12:00:00");

describe("Open Library lookup", () => {
  it("counts a book free 95 years after it came out", () => {
    expect(freeYear(NOW)).toBe(1930);
  });

  it("reads the best match and says whether it should be free", () => {
    const doc = (d: object) => ({ docs: [{ title: "Dune", author_name: ["Frank Herbert"], ...d }] });
    expect(readLookup(doc({ first_publish_year: 1965, ebook_access: "borrowable" }), NOW)).toEqual({ title: "Dune", author: "Frank Herbert", year: 1965, free: false });
    expect(readLookup(doc({ first_publish_year: 1813 }), NOW)?.free).toBe(true);
    expect(readLookup(doc({ first_publish_year: 1930 }), NOW)?.free).toBe(true);
    expect(readLookup(doc({ first_publish_year: 1931 }), NOW)?.free).toBe(false);
    expect(readLookup(doc({ ebook_access: "public" }), NOW)).toEqual({ title: "Dune", author: "Frank Herbert", free: true });
    expect(readLookup(doc({}), NOW)?.free).toBe(false); // no year: can't tell, so not promised as free
    expect(readLookup({ docs: [{ title: " Iliad ", author_name: ["Homer", "Pope", "Butler", 5] }] }, NOW)?.author).toBe("Homer, Pope");
    expect(readLookup({ docs: [{ title: "Untold", author_name: "not a list" }] }, NOW)?.author).toBe("");
  });

  it("finds nothing in an empty or odd reply", () => {
    for (const body of [null, {}, { docs: [] }, { docs: [{ title: "" }] }, { docs: [{ title: 5 }] }]) expect(readLookup(body)).toBeNull();
  });

  it("asks for one match with the words encoded, and gives null when it can't be reached", async () => {
    const fetch = vi.fn(async (_url: string) => jsonResponse({ docs: [{ title: "Emma", author_name: ["Jane Austen"], first_publish_year: 1815 }] }));
    vi.stubGlobal("fetch", fetch);
    expect(await lookUpBook("emma & austen")).toMatchObject({ title: "Emma", free: true });
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("https://openlibrary.org/search.json");
    expect(url.searchParams.get("q")).toBe("emma & austen");
    expect(url.searchParams.get("limit")).toBe("1");

    for (const reply of [() => Promise.reject(new Error("offline")), async () => jsonResponse({}, { status: 503 }), async () => new Response("<html>")]) {
      vi.stubGlobal("fetch", vi.fn(reply));
      expect(await lookUpBook("x")).toBeNull();
    }
  });
});
