import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./books/gutendex/route";
import { jsonResponse } from "@/test/fixtures";

afterEach(() => vi.unstubAllGlobals());

const call = (query: string) => GET(new Request(`http://localhost/api/books/gutendex?${query}`));
const book = (id: number, title: string, names: string[], extra: object = {}) => ({
  id,
  title,
  authors: names.map((name) => ({ name })),
  media_type: "Text",
  formats: { "application/epub+zip": "x", "text/html": "y" },
  ...extra,
});
const upstream = (reply: () => Response | Promise<Response>) => {
  const fetch = vi.fn(async (_url: URL, _init?: RequestInit) => reply());
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

describe("GET /api/books/gutendex", () => {
  it("asks Gutendex for the words, most popular first, and sends a short list the browser may keep", async () => {
    const fetch = upstream(() =>
      jsonResponse({
        results: [
          book(1342, "Pride and Prejudice", ["Austen, Jane"]),
          book(2, "Two Authors", ["Marx, Karl", "Engels, Friedrich"]),
          book(3, "Odd, Name, Here", ["Somebody, Jr., Sam"]),
          book(4, "Nobody\r\nA Subtitle", []),
          book(5, "A Recording", ["Reader, A"], { media_type: "Sound" }),
          book(6, "No EPUB", ["Writer, A"], { formats: { "text/html": "y" } }),
          { id: "7", title: "Bad id" },
          { id: 8, title: "No formats", media_type: "Text" },
          { id: 9, title: "Odd authors", media_type: "Text", formats: { "application/epub+zip": "x" }, authors: [{ name: 5 }, {}] },
          { id: 10, title: "No authors", media_type: "Text", formats: { "application/epub+zip": "x" } },
        ],
      })
    );
    const res = await call("search=pride");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect((await res.json()).books).toEqual([
      { id: 1342, title: "Pride and Prejudice", author: "Jane Austen" },
      { id: 2, title: "Two Authors", author: "Karl Marx, Friedrich Engels" },
      { id: 3, title: "Odd, Name, Here", author: "Somebody, Jr., Sam" },
      { id: 4, title: "Nobody: A Subtitle", author: "Unknown author" },
      { id: 9, title: "Odd authors", author: "Unknown author" },
      { id: 10, title: "No authors", author: "Unknown author" },
    ]);
    const url = fetch.mock.calls[0][0];
    expect(url.origin).toBe("https://gutendex.com");
    expect(url.searchParams.get("search")).toBe("pride");
    expect(url.searchParams.get("sort")).toBe("popular");
    expect(fetch.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("browses a subject, or the most popular books with nothing given", async () => {
    const fetch = upstream(() => jsonResponse({ results: [] }));
    await call("topic=science%20fiction");
    expect(fetch.mock.calls[0][0].searchParams.get("topic")).toBe("science fiction");
    await call("");
    expect([...fetch.mock.calls[1][0].searchParams.keys()]).toEqual(["sort"]);
  });

  it("refuses a very long search without contacting Gutendex", async () => {
    const fetch = upstream(() => jsonResponse({ results: [] }));
    expect((await call(`search=${"a".repeat(101)}`)).status).toBe(400);
    expect((await call(`topic=${"a".repeat(101)}`)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers 502, not cached, when Gutendex is slow, down or sends something else", async () => {
    for (const reply of [() => Promise.reject(new Error("timeout")), () => jsonResponse({}, { status: 500 }), () => jsonResponse({ results: "no" }), () => new Response("<html>")]) {
      upstream(reply);
      const res = await call("search=x");
      expect(res.status).toBe(502);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
});
