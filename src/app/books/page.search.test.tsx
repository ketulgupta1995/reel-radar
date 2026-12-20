// @vitest-environment jsdom
// The Books page's search, browsing and + Add panel (the rest is in page.test.tsx).
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { epubFile, makeEpub } from "@/test/epub";
import { opdsFeed } from "@/test/gutenberg";
import { jsonResponse } from "@/test/fixtures";
import { bytesResponse, resultsPage, textResponse } from "@/test/standardEbooks";
import { addUpload, loadLibrary } from "@/lib/books";
import BooksPage from "./page";

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

type Reply = Response | Promise<Response>;
// Answers by address: Standard Ebooks' search, Gutenberg's feed, our Gutendex route, Open Library. Anything
// not given: Standard Ebooks and the feed find nothing, Gutendex is down, Open Library knows nothing.
type Routes = { se?: (url: string) => Reply; feed?: (url: string) => Reply; gutendex?: (url: string) => Reply; openLibrary?: (url: string) => Reply; other?: (url: string) => Reply };
const stub = (r: Routes = {}) => {
  const fetch = vi.fn(async (url: string) => {
    if (url.startsWith("/api/sync")) return jsonResponse({ docs: {} });
    if (url.startsWith("/api/books/gutendex")) return r.gutendex ? r.gutendex(url) : jsonResponse({ error: "slow" }, { status: 502 });
    if (url.startsWith("https://openlibrary.org/")) return r.openLibrary ? r.openLibrary(url) : jsonResponse({ docs: [] });
    if (url.includes("gutenberg.org/ebooks/search")) return r.feed ? r.feed(url) : textResponse(opdsFeed([]));
    if (url.startsWith("https://standardebooks.org/ebooks?")) return r.se ? r.se(url) : textResponse(resultsPage([]));
    return r.other ? r.other(url) : jsonResponse({});
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const calls = (fetch: ReturnType<typeof stub>, start: string) => fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith(start));
const type = (text: string) => fireEvent.change(screen.getByLabelText("Search for a book"), { target: { value: text } });
const searchNow = (text: string) => {
  type(text);
  fireEvent.submit(screen.getByRole("search"));
};
const SE = "https://standardebooks.org/ebooks?";

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => vi.unstubAllGlobals());

describe("Searching as you type", () => {
  it("searches once typing stops, for the last words typed", async () => {
    const fetch = stub({ se: () => textResponse(resultsPage([["jane-austen/emma", "Emma", ["Jane Austen"]]])) });
    render(<BooksPage />);
    type("au");
    type("aust");
    type("austen");
    expect(calls(fetch, SE)).toEqual([]); // not while typing
    await screen.findByText("Free books for “austen”");
    expect(calls(fetch, SE)).toEqual([`${SE}query=austen`]);
    expect(screen.getByRole("button", { name: "Add Emma" })).toBeTruthy();
  });

  it("shows only the latest search when an earlier one answers late", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    stub({
      se: async (url) => {
        if (url.includes("query=emma")) {
          await held;
          return textResponse(resultsPage([["jane-austen/emma", "Emma", ["Jane Austen"]]]));
        }
        return textResponse(resultsPage([["jane-austen/persuasion", "Persuasion", ["Jane Austen"]]]));
      },
    });
    render(<BooksPage />);
    searchNow("emma");
    await screen.findByText("Searching…");
    searchNow("persuasion");
    await screen.findByRole("button", { name: "Add Persuasion" });
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole("button", { name: "Add Emma" })).toBeNull();
    expect(screen.getByText("Free books for “persuasion”")).toBeTruthy();
    expect(screen.queryByText("Searching…")).toBeNull();
  });

  it("only looks in your library for a single letter, and a cleared box shows the library again", async () => {
    const fetch = stub();
    render(<BooksPage />);
    type("a");
    expect(await screen.findByText("Keep typing to search free books.")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 600));
    expect(calls(fetch, SE)).toEqual([]);
    type("");
    expect(await screen.findByText("Your library is empty")).toBeTruthy();
  });

  it("finds your own books first, at once, and Escape clears the search", async () => {
    await addUpload(await epubFile()); // “The Station Clock” by A. Writer
    stub();
    render(<BooksPage />);
    await screen.findByLabelText("Your library");
    type("clock writ");
    const mine = screen.getByRole("region", { name: "Your books" });
    expect(within(mine).getByRole("link", { name: /The Station Clock/ }).getAttribute("href")).toBe(`/books/${loadLibrary()[0].id}`);
    expect(screen.queryByLabelText("Free books to browse")).toBeNull();
    await screen.findByText("Free books for “clock writ”");

    type("clock dickens");
    expect(screen.queryByRole("region", { name: "Your books" })).toBeNull();

    fireEvent.keyDown(screen.getByLabelText("Search for a book"), { key: "Escape" });
    expect((screen.getByLabelText("Search for a book") as HTMLInputElement).value).toBe("");
    expect(await screen.findByLabelText("Your library")).toBeTruthy();
  });

  it("shows each result's cover, or its first letter when there is none or it doesn't load", async () => {
    stub({
      se: () => textResponse(resultsPage([["jane-austen/emma", "Emma", ["Jane Austen"]], ["jane-austen/persuasion", "Persuasion", ["Jane Austen"]]])),
      feed: () => textResponse(opdsFeed([[158, "Emma", "Jane Austen"]])),
    });
    render(<BooksPage />);
    searchNow("austen");
    const results = await screen.findByLabelText("Search results");
    const img = results.querySelector("img")!; // Standard Ebooks' Emma, with Gutenberg's cover
    expect(img.getAttribute("src")).toBe("https://www.gutenberg.org/cache/epub/158/pg158.cover.medium.jpg");
    expect(within(results).getAllByText("Jane Austen · Standard Ebooks")).toHaveLength(2);
    expect(within(results).getByText("P")).toBeTruthy();
    fireEvent.error(img);
    expect(results.querySelector("img")).toBeNull();
    expect(within(results).getByText("E")).toBeTruthy();
  });
});

describe("Saying why nothing was found", () => {
  it("says a book is still under copyright, and offers to upload a copy", async () => {
    const fetch = stub({ openLibrary: () => jsonResponse({ docs: [{ title: "Dune", author_name: ["Frank Herbert"], first_publish_year: 1965, ebook_access: "borrowable" }] }) });
    render(<BooksPage />);
    searchNow("dune herbert");
    await screen.findByText("No free books found for “dune herbert”.");
    expect(await screen.findByText(/“Dune” by Frank Herbert \(1965\) is still under copyright, so the free catalogues don't have it\. Upload an EPUB you own\./)).toBeTruthy();
    expect(screen.getByText("Upload a file").getAttribute("for")).toBe("upload-epub");
    expect(calls(fetch, "https://openlibrary.org/")).toHaveLength(1);
  });

  it("offers the real title of a free book, and searches for it", async () => {
    const fetch = stub({
      openLibrary: () => jsonResponse({ docs: [{ title: "Pride and Prejudice", author_name: ["Jane Austen"], first_publish_year: 1813 }] }),
      feed: (url) => textResponse(opdsFeed(url.includes("Pride") ? [[1342, "Pride and Prejudice", "Jane Austen"]] : [])),
    });
    render(<BooksPage />);
    searchNow("prejudise");
    expect(await screen.findByText(/Did you mean “Pride and Prejudice” by Jane Austen\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Search for “Pride and Prejudice”" }));
    expect((screen.getByLabelText("Search for a book") as HTMLInputElement).value).toBe("Pride and Prejudice");
    expect(await screen.findByRole("button", { name: "Add Pride and Prejudice" })).toBeTruthy();
    expect(calls(fetch, SE).at(-1)).toBe(`${SE}query=Pride%20and%20Prejudice`);
  });

  it("says when a free book is known by the same words but not listed, and when nothing knows the words", async () => {
    let docs: object[] = [{ title: "Obscure Tract", author_name: ["Anon"], first_publish_year: 1801 }];
    stub({ openLibrary: () => jsonResponse({ docs }) });
    render(<BooksPage />);
    searchNow("obscure tract");
    expect(await screen.findByText(/Did you mean “Obscure Tract” by Anon\?/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Search for/ })).toBeNull();

    docs = [];
    searchNow("zzqx");
    expect(await screen.findByText(/No book matches those words anywhere\. Check the spelling/)).toBeTruthy();
  });
});

describe("Browsing free books", () => {
  it("lists popular books on open, with covers, and adds one", async () => {
    const epub = await makeEpub({ title: "Frankenstein", author: "Mary Shelley" });
    const fetch = stub({
      gutendex: () => jsonResponse({ books: [{ id: 84, title: "Frankenstein", author: "Mary Shelley" }, { id: 1342, title: "Pride and Prejudice", author: "Jane Austen" }] }),
      other: (url) => (url === "/api/books/gutenberg/84" ? bytesResponse(epub) : jsonResponse({})),
    });
    render(<BooksPage />);
    const list = await screen.findByRole("list", { name: "Browse results" });
    expect(within(list).getByText("Mary Shelley")).toBeTruthy();
    expect(list.querySelector("img")!.getAttribute("src")).toBe("https://www.gutenberg.org/cache/epub/84/pg84.cover.medium.jpg");
    expect(screen.getByRole("button", { name: "Popular" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(within(list).getByRole("button", { name: "Add Frankenstein" }));
    await screen.findByText("Added “Frankenstein”.");
    expect(loadLibrary()[0]).toMatchObject({ source: "gutenberg", sourceId: "gutenberg:84" });
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Browse results" })).getByText("In your library")).toBeTruthy());
    expect(calls(fetch, "/api/books/gutendex")).toEqual(["/api/books/gutendex?"]);
  });

  it("lists a subject's books, from Gutenberg's feed when Gutendex is slow", async () => {
    const fetch = stub({ feed: (url) => textResponse(opdsFeed(url.includes("s.science") ? [[35, "The Time Machine", "H. G. Wells"]] : [[84, "Frankenstein", "Mary Shelley"]])) });
    render(<BooksPage />);
    await screen.findByText("Frankenstein");
    fireEvent.click(screen.getByRole("button", { name: "Sci-fi" }));
    expect(await screen.findByText("The Time Machine")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sci-fi" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Frankenstein")).toBeNull();
    expect(calls(fetch, "/api/books/gutendex")).toContain("/api/books/gutendex?topic=science%20fiction");
  });

  it("says when the books can't be loaded", async () => {
    stub({ feed: () => Promise.reject(new Error("offline")) });
    render(<BooksPage />);
    expect(await screen.findByText("Couldn't load these books right now. Searching still works.")).toBeTruthy();
  });
});

describe("The + Add panel", () => {
  it("opens and closes, and closes once a file is chosen", async () => {
    stub();
    render(<BooksPage />);
    const add = screen.getByRole("button", { name: "+ Add" });
    expect(add.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText("Link to a web article")).toBeNull();
    fireEvent.click(add);
    expect(add.getAttribute("aria-expanded")).toBe("true");
    const panel = screen.getByRole("region", { name: "Add a book or article" });
    expect(within(panel).getByText("Upload an EPUB or PDF you own").getAttribute("for")).toBe("upload-epub");
    fireEvent.click(add);
    expect(screen.queryByRole("region", { name: "Add a book or article" })).toBeNull();

    fireEvent.click(add);
    fireEvent.change(screen.getByLabelText("Upload an EPUB or PDF"), { target: { files: [await epubFile()] } });
    expect(screen.queryByRole("region", { name: "Add a book or article" })).toBeNull();
    await screen.findByText("Added “The Station Clock”.");
  });

  it("shows that an article is being fetched once the panel is closed", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    stub({ other: async (url) => (url.startsWith("/api/books/article") ? (await held, jsonResponse({ error: "No." }, { status: 415 })) : jsonResponse({})) });
    render(<BooksPage />);
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
    fireEvent.change(screen.getByLabelText("Link to a web article"), { target: { value: "https://news.example/a" } });
    fireEvent.submit(screen.getByLabelText("Link to a web article"));
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
    expect(await screen.findByText("Fetching the article…")).toBeTruthy();
    release();
    expect(await screen.findByText("No.")).toBeTruthy();
  });
});
