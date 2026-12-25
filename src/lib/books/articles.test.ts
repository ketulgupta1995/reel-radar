// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PASTE, addArticle, addText, articleEpub, readArticle, textArticle } from "./articles";
import { loadLibrary, openBook } from "./books";
import { parseEpub } from "./epub";
import { jsonResponse } from "@/test/fixtures";

const PAGE = `<!doctype html><html><head><title>The Clock Tower | Town News</title><meta property="og:site_name" content="Town News"></head>
<body><nav><a href="/">Home</a> <a href="/sport">Sport</a></nav>
<article><h1>The Clock Tower</h1><p class="byline">By Meera Rao</p>
<p>The clock in the square has run fast for as long as anyone can remember. Nobody in the town minds very much, and some people prefer it that way.</p>
<p>Last week the council voted to repair it at last. The baker, who sets his bread by the clock, was not pleased. "My customers like to be early," he said.</p>
<ul><li>Repairs start in March.</li><li>The bells will be quiet for a month.</li></ul>
<script>alert("never run")</script></article>
<footer>Copyright Town News</footer></body></html>`;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe("readArticle", () => {
  it("finds the article's title, author, site and paragraphs, leaving out the page around it", async () => {
    const a = await readArticle(PAGE, "https://www.townnews.example/clock");
    expect(a.title).toMatch(/The Clock Tower/);
    expect(a.byline).toBe("By Meera Rao");
    expect(a.site).toBe("Town News");
    expect(a.paragraphs[0]).toMatch(/^The clock in the square has run fast/);
    expect(a.paragraphs).toContain("Repairs start in March.");
    expect(a.paragraphs.join(" ")).not.toMatch(/Sport|Copyright|alert/);
  });

  it("names the site from the address when the page doesn't, and says when there is no article", async () => {
    const bare = `<html><head><title>Note</title></head><body><div><p>${"A plain page with a single long paragraph of text that goes on. ".repeat(12)}</p></div></body></html>`;
    const a = await readArticle(bare, "https://www.blog.example/post");
    expect(a.site).toBe("blog.example");
    await expect(readArticle("<html><body></body></html>", "https://x.example/")).rejects.toThrow("Couldn't find an article");
  });
});

describe("articleEpub", () => {
  it("makes a one-chapter book the reader opens, the same bytes each time, with the text kept as text", async () => {
    const article = { title: "Tea & <Cake>", byline: "", site: "Town News", paragraphs: ["First line.", "Second <b>bold</b> line."], url: "https://x.example/a?b=1&c=2" };
    const bytes = await articleEpub(article);
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array(await articleEpub(article)));
    const book = await parseEpub(bytes);
    expect(book.title).toBe("Tea & <Cake>");
    expect(book.author).toBe("Town News");
    expect(book.chapters).toHaveLength(1);
    expect(book.chapters[0].sentences).toEqual(["Tea & <Cake>", "First line.", "Second <b>bold</b> line."]); // the title is read first
  });
});

describe("addArticle", () => {
  const stub = (body: object, status = 200) => vi.stubGlobal("fetch", vi.fn(async (_url: string) => jsonResponse(body, { status })));

  it("fetches a page through our route and adds it as a book, once per link", async () => {
    const fetch = vi.fn(async (_url: string) => jsonResponse({ html: PAGE, url: "https://townnews.example/clock" }));
    vi.stubGlobal("fetch", fetch);
    const { entry, existing } = await addArticle("https://townnews.example/clock");
    expect(existing).toBe(false);
    expect(String(fetch.mock.calls[0][0])).toBe(`/api/books/article?url=${encodeURIComponent("https://townnews.example/clock")}`);
    expect(entry).toMatchObject({ source: "article", sourceId: "article:https://townnews.example/clock", author: "By Meera Rao" });
    expect((await openBook(entry.id))?.chapters[0].sentences[0]).toMatch(/^The Clock Tower/);
    expect((await addArticle("https://townnews.example/clock")).existing).toBe(true);
    expect(loadLibrary()).toHaveLength(1);
  });

  it("explains a bad link, no connection, an error from the route and a page without an article", async () => {
    await expect(addArticle("not a link")).rejects.toThrow("That isn't a web address");
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    await expect(addArticle("https://x.example/")).rejects.toThrow("Check your connection");
    stub({ error: "That link isn't a web page." }, 415);
    await expect(addArticle("https://x.example/a.pdf")).rejects.toThrow("That link isn't a web page.");
    stub({}, 500);
    await expect(addArticle("https://x.example/")).rejects.toThrow("Couldn't fetch the article (500).");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("oops", { status: 502 })));
    await expect(addArticle("https://x.example/")).rejects.toThrow("Couldn't fetch the article (502).");
    stub({ html: "<html><body></body></html>" });
    await expect(addArticle("https://x.example/")).rejects.toThrow("Couldn't find an article");
  });
});

describe("textArticle", () => {
  it("joins wrapped lines, keeps headings and list items apart, and drops Markdown signs", () => {
    const a = textArticle("# Better **sleep**\n\nGo to bed\r\nat the *same* time.\n\n---\n\n## Tips\n- No `phone`\n- Read [a book](https://x.example/b)\n1. Then sleep\u0001\n\n```\n2 * 3 * 4\n```");
    expect(a).toMatchObject({ title: "Better sleep", site: "Pasted text" });
    expect(a.paragraphs).toEqual(["Go to bed at the same time.", "Tips", "No phone", "Read a book", "1. Then sleep", "2 * 3 * 4"]);
  });

  it("makes each line a paragraph when there are no blank lines, and takes a title of your own", () => {
    expect(textArticle("First line.\nSecond line.", " My  notes ")).toMatchObject({ title: "My notes", paragraphs: ["First line.", "Second line."] });
  });

  it("names one paragraph, or a long first one, by the day", () => {
    const day = new Date(2026, 11, 23);
    expect(textArticle("Only this.", "", day)).toMatchObject({ title: "Pasted text, 23 Dec 2026", paragraphs: ["Only this."] });
    expect(textArticle(`${"long ".repeat(30)}\n\nNext.`, "", day).paragraphs).toHaveLength(2);
  });

  it("refuses text with nothing to read, and too much of it", () => {
    expect(() => textArticle(" \n ... \n")).toThrow("no text to read");
    expect(() => textArticle("a".repeat(MAX_PASTE + 1))).toThrow("too long");
  });
});

describe("addText", () => {
  it("adds the text as an article without a link, once", async () => {
    const { entry } = await addText("A & B\n\nSome <b>notes</b> here.");
    expect(entry).toMatchObject({ title: "A & B", author: "Pasted text", source: "article" });
    expect(entry.sourceId).toBeUndefined();
    expect((await openBook(entry.id))?.chapters[0].sentences).toEqual(["A & B", "Some <b>notes</b> here."]);
    expect((await addText("A & B\n\nSome <b>notes</b> here.")).existing).toBe(true);
    expect(loadLibrary()).toHaveLength(1);
  });
});
