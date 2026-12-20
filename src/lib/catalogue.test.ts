// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { opdsFeed } from "@/test/gutenberg";
import { bytesResponse, resultsPage, textResponse } from "@/test/standardEbooks";
import { rankResults, TOPICS, browseCatalogue, downloadFound, explainNothingFound, matchesQuery, mergeResults, searchCatalogue, sourceName } from "./catalogue";
import { jsonResponse } from "@/test/fixtures";
import { Found, SourceError } from "./sources";

afterEach(() => vi.unstubAllGlobals());

const f = (source: Found["source"], title: string, author: string, n = 1): Found => ({ source, sourceId: `${source}:${n}`, title, author, epubUrl: "x" });

describe("mergeResults", () => {
  it("lists a book once, keeping the Standard Ebooks edition when it comes first", () => {
    const merged = mergeResults(
      [f("standard-ebooks", "Pride and Prejudice", "Jane Austen")],
      [f("gutenberg", "Pride and Prejudice", "Austen, Jane", 2), f("gutenberg", "Pride & Prejudice", "Jane Austen", 3), f("gutenberg", "Emma", "Jane Austen", 4)]
    );
    expect(merged.map((m) => m.sourceId)).toEqual(["standard-ebooks:1", "gutenberg:4"]);
  });

  it("gives the kept edition the other's cover when it has none", () => {
    const pg = { ...f("gutenberg", "Emma", "Jane Austen", 2), cover: "pg.jpg" };
    expect(mergeResults([f("standard-ebooks", "Emma", "Jane Austen")], [pg])).toEqual([{ ...f("standard-ebooks", "Emma", "Jane Austen"), cover: "pg.jpg" }]);
    const own = { ...f("standard-ebooks", "Emma", "Jane Austen"), cover: "se.jpg" };
    expect(mergeResults([own], [pg])[0].cover).toBe("se.jpg");
  });

  it("ignores a leading The and punctuation, and needs a name in common", () => {
    expect(mergeResults([f("standard-ebooks", "The Iliad", "Homer, William Cullen Bryant")], [f("gutenberg", "Iliad", "Homer", 2)])).toHaveLength(1);
    expect(mergeResults([f("standard-ebooks", "Emma", "Jane Austen")], [f("gutenberg", "Emma", "Someone Else", 2)])).toHaveLength(2);
  });
});

describe("searchCatalogue", () => {
  const stub = (se: () => Promise<Response> | Response, pg: () => Promise<Response> | Response) =>
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("gutenberg.org") ? pg() : se())));
  const sePage = () => textResponse(resultsPage([["jane-austen/emma", "Emma", ["Jane Austen"]]]));
  const pgFeed = () => textResponse(opdsFeed([[158, "Emma", "Jane Austen"], [1342, "Pride and Prejudice", "Jane Austen"]]));

  it("asks both sources and merges their results", async () => {
    stub(sePage, pgFeed);
    const { results, problems } = await searchCatalogue("austen");
    expect(results.map((r) => r.sourceId)).toEqual(["standard-ebooks:jane-austen/emma", "gutenberg:1342"]);
    expect(problems).toEqual([]);
  });

  it("still shows one source's results, with a note, when the other fails", async () => {
    stub(sePage, () => Promise.reject(new Error("slow")));
    const { results, problems } = await searchCatalogue("austen");
    expect(results).toHaveLength(1);
    expect(problems).toEqual([expect.stringContaining("Project Gutenberg")]);

    stub(() => textResponse("", false), pgFeed);
    expect((await searchCatalogue("austen")).problems[0]).toContain("Standard Ebooks");
  });

  it("fails when both sources fail", async () => {
    stub(() => Promise.reject(new Error("a")), () => Promise.reject(new Error("b")));
    await expect(searchCatalogue("austen")).rejects.toBeInstanceOf(SourceError);
  });

  it("names the right download for each source", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => bytesResponse(new Uint8Array([1]))));
    const se = { ...f("standard-ebooks", "A", "B"), epubUrl: "https://standardebooks.org/ebooks/a/b/downloads/a_b.epub" };
    const pg = { ...f("gutenberg", "A", "B"), epubUrl: "/api/books/gutenberg/5" };
    expect((await downloadFound(se)).byteLength).toBe(1);
    expect((await downloadFound(pg)).byteLength).toBe(1);
    expect([sourceName(se), sourceName(pg)]).toEqual(["Standard Ebooks", "Project Gutenberg"]);
  });
});

describe("matchesQuery", () => {
  it("needs every word, in any order, at the start of a word in the title or author", () => {
    expect(matchesQuery("austen emma", "Emma", "Jane Austen")).toBe(true);
    expect(matchesQuery("pride prej", "Pride & Prejudice", "Jane Austen")).toBe(true);
    expect(matchesQuery("Prejudice & Pride", "Pride and Prejudice", "Jane Austen")).toBe(true);
    expect(matchesQuery("emma dickens", "Emma", "Jane Austen")).toBe(false);
    expect(matchesQuery("mma", "Emma", "Jane Austen")).toBe(false);
    expect(matchesQuery(" ! ", "Emma", "Jane Austen")).toBe(false);
  });
});

describe("explainNothingFound", () => {
  const openLibrary = (docs: object[] | Error) =>
    vi.stubGlobal("fetch", vi.fn(async () => (docs instanceof Error ? Promise.reject(docs) : jsonResponse({ docs }))));

  it("says a recent book is still under copyright", async () => {
    openLibrary([{ title: "Dune", author_name: ["Frank Herbert"], first_publish_year: 1965, ebook_access: "borrowable" }]);
    expect(await explainNothingFound("dune")).toEqual({ kind: "copyright", book: { title: "Dune", author: "Frank Herbert", year: 1965, free: false } });
  });

  it("offers the real title of a free book these catalogues know by other words", async () => {
    openLibrary([{ title: "The Adventures of Sherlock Holmes", author_name: ["Arthur Conan Doyle"], first_publish_year: 1892 }]);
    expect(await explainNothingFound("holmes adventures doyle")).toMatchObject({ kind: "elsewhere", tryQuery: "The Adventures of Sherlock Holmes" });
    // the same title: nothing new to try
    expect(await explainNothingFound("adventures of sherlock holmes")).toEqual({ kind: "elsewhere", book: expect.anything() });
  });

  it("says nobody knows the words when there's no match or Open Library is down", async () => {
    openLibrary([]);
    expect(await explainNothingFound("zzqx")).toEqual({ kind: "unknown" });
    openLibrary(new Error("offline"));
    expect(await explainNothingFound("zzqx")).toEqual({ kind: "unknown" });
  });
});

describe("browseCatalogue", () => {
  it("lists Gutenberg's popular books, or a subject's", async () => {
    const fetch = vi.fn(async (url: string) => (url.startsWith("/api/") ? jsonResponse({ books: [{ id: 84, title: "Frankenstein", author: "Mary Shelley" }] }) : textResponse(opdsFeed([]))));
    vi.stubGlobal("fetch", fetch);
    expect(await browseCatalogue()).toEqual([expect.objectContaining({ sourceId: "gutenberg:84", title: "Frankenstein" })]);
    await browseCatalogue(TOPICS[0].topic);
    expect(fetch.mock.calls.map(([u]) => u)).toContain(`/api/books/gutendex?topic=${encodeURIComponent(TOPICS[0].topic)}`);
  });
});

describe("rankResults", () => {
  it("puts books whose title has the words first, then title and author, keeping the order otherwise", () => {
    const list = [
      f("standard-ebooks", "Indian Fairy Tales", "Joseph Jacobs", 1),
      f("standard-ebooks", "Emma", "Jane Austen", 2),
      f("standard-ebooks", "Pride and Prejudice", "Jane Austen", 3),
      f("gutenberg", "Poetry", "Ambrose Bierce", 4),
      f("gutenberg", "The Pride of Palomar", "Peter Kyne", 5),
    ];
    expect(rankResults("pride", list).map((r) => r.title)).toEqual(["Pride and Prejudice", "The Pride of Palomar", "Indian Fairy Tales", "Emma", "Poetry"]);
    expect(rankResults("austen", list).map((r) => r.title)).toEqual(["Emma", "Pride and Prejudice", "Indian Fairy Tales", "Poetry", "The Pride of Palomar"]);
  });
});
