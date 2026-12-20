// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { opdsFeed } from "@/test/gutenberg";
import { bytesResponse, textResponse } from "@/test/standardEbooks";
import { browseGutenberg, downloadGutenberg, gutenbergCover, gutenbergPath, parseFeed, searchGutenberg } from "./gutenberg";
import { jsonResponse } from "@/test/fixtures";
import { SourceError } from "./sources";

afterEach(() => vi.unstubAllGlobals());
const stubFetch = (impl: (url: string) => Promise<Response> | Response) => {
  const fetch = vi.fn(async (url: string) => impl(url));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("Project Gutenberg", () => {
  it("reads books from the feed, skipping groupings, and names the download route", () => {
    const found = parseFeed(
      opdsFeed([
        [null, "Subjects", "One subject heading matches your search."],
        [1342, "Pride and Prejudice", "Jane Austen"],
        [10471, "The World's Greatest Books", "1,228 downloads"],
        [9, "", "Nobody"],
      ])
    );
    expect(found).toEqual([
      {
        source: "gutenberg",
        sourceId: "gutenberg:1342",
        title: "Pride and Prejudice",
        author: "Jane Austen",
        epubUrl: "/api/books/gutenberg/1342",
        cover: "https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg",
      },
      expect.objectContaining({ sourceId: "gutenberg:10471", author: "Unknown author" }),
    ]);
    expect(gutenbergPath("5")).toBe("/api/books/gutenberg/5");
    expect(gutenbergCover(5)).toBe("https://www.gutenberg.org/cache/epub/5/pg5.cover.medium.jpg");
  });

  it("reports a reply that isn't a feed", () => {
    expect(() => parseFeed("<html><body>Maintenance</body></html>")).toThrow(/unexpected/);
    expect(() => parseFeed("not xml <")).toThrow(SourceError);
  });

  // Gutendex (our route) answers unless `gutendex` is null, in which case only the feed does.
  const both = (gutendex: unknown, feed: () => Response | Promise<Response> = () => textResponse(opdsFeed([[1, "A", "B"]]))) =>
    stubFetch((url) => (url.startsWith("/api/books/gutendex") ? (gutendex === null ? Promise.reject(new Error("slow")) : jsonResponse(gutendex)) : feed()));

  it("uses Gutendex when it answers, with the words encoded, most downloaded first", async () => {
    const fetch = both({ books: [{ id: 1342, title: "Pride and Prejudice", author: "Jane Austen" }] });
    expect(await searchGutenberg("pride & prejudice")).toEqual([expect.objectContaining({ sourceId: "gutenberg:1342", cover: gutenbergCover(1342) })]);
    const urls = fetch.mock.calls.map(([u]) => u);
    expect(urls).toContain("/api/books/gutendex?search=pride%20%26%20prejudice");
    // the feed was asked at the same time, in case Gutendex is slow
    expect(urls).toContain("https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads&query=pride%20%26%20prejudice");
  });

  it("falls back to the feed when Gutendex fails or sends something else, and explains when neither can be reached", async () => {
    both(null);
    expect(await searchGutenberg("x")).toEqual([expect.objectContaining({ sourceId: "gutenberg:1" })]);
    both({ nothing: true });
    expect(await searchGutenberg("x")).toHaveLength(1);
    stubFetch((url) => (url.startsWith("/api/") ? jsonResponse({ error: "down" }, { status: 502 }) : textResponse(opdsFeed([]))));
    expect(await searchGutenberg("x")).toEqual([]);

    both(null, () => Promise.reject(new Error("offline")));
    await expect(searchGutenberg("x")).rejects.toThrow("Couldn't reach Project Gutenberg");
    both(null, () => textResponse("", false));
    await expect(searchGutenberg("x")).rejects.toBeInstanceOf(SourceError);
  });

  it("browses the most popular books, or a subject's", async () => {
    const fetch = both(null);
    await browseGutenberg();
    await browseGutenberg("science fiction");
    const urls = fetch.mock.calls.map(([u]) => u);
    expect(urls).toEqual([
      "https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads",
      "/api/books/gutendex?",
      "https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads&query=s.science%20fiction",
      "/api/books/gutendex?topic=science%20fiction",
    ]);
  });

  it("downloads through our route, passing on its message when it refuses", async () => {
    stubFetch(() => bytesResponse(new Uint8Array([7, 8])));
    expect(new Uint8Array(await downloadGutenberg("/api/books/gutenberg/1342"))).toEqual(new Uint8Array([7, 8]));

    stubFetch(() => ({ ok: false, status: 413, json: async () => ({ error: "Too big for here." }) }) as Response);
    await expect(downloadGutenberg("/api/books/gutenberg/1342")).rejects.toThrow("Too big for here.");
    stubFetch(() => ({ ok: false, status: 500, json: async () => Promise.reject(new Error("no json")) }) as unknown as Response);
    await expect(downloadGutenberg("/api/books/gutenberg/1342")).rejects.toThrow("Couldn't reach Project Gutenberg");
    stubFetch(() => Promise.reject(new Error("offline")));
    await expect(downloadGutenberg("/api/books/gutenberg/1342")).rejects.toThrow("Couldn't reach Project Gutenberg");
  });

  it("only downloads from our own route, and not past the size limit", async () => {
    const fetch = stubFetch(() => bytesResponse(new Uint8Array(1)));
    await expect(downloadGutenberg("https://evil.example/x")).rejects.toBeInstanceOf(SourceError);
    await expect(downloadGutenberg("/api/books/gutenberg/12/../../x")).rejects.toBeInstanceOf(SourceError);
    expect(fetch).not.toHaveBeenCalled();
    stubFetch(() => bytesResponse(new Uint8Array(50_000_001)));
    await expect(downloadGutenberg("/api/books/gutenberg/1")).rejects.toThrow("too big");
  });
});
