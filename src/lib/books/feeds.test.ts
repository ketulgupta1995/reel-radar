// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requests, routeFetch } from "@/test/pages";
import { jsonResponse } from "@/test/fixtures";
import { MAX_FEEDS, followFeed, loadFeeds, unfollowFeed } from "./booksDoc";
import { CHECK_EVERY_MS, POSTS_KEY, checkFeeds, feedLinkIn, feedProblem, follow, letGo, newPosts, parseFeed } from "./feeds";

const item = (n: number, extra = "") => `<item><title>Post ${n}</title><link>https://blog.example/${n}</link><pubDate>${new Date(Date.UTC(2026, 0, n)).toUTCString()}</pubDate>${extra}</item>`;
const rss = (items: string, title = "The Blog") => `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title><link>https://blog.example</link>${items}</channel></rss>`;
const FEED = "https://blog.example/feed";
const none = new Set<string | undefined>();
const titles = () => newPosts(none).map((p) => p.title);
const API = "/api/books/article";

beforeEach(() => void routeFetch());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("parseFeed", () => {
  it("reads RSS newest first, with titles as plain text, once per address", () => {
    const feed = parseFeed(rss(item(1) + item(3) + item(3) + `<item><title><![CDATA[Tea &amp; <em>Cake</em>]]></title><link>/two</link><pubDate>Fri, 02 Jan 2026 00:00:00 GMT</pubDate></item>`), FEED)!;
    expect(feed.title).toBe("The Blog");
    expect(feed.posts.map((p) => [p.title, p.url])).toEqual([
      ["Post 3", "https://blog.example/3"],
      ["Tea & Cake", "https://blog.example/two"],
      ["Post 1", "https://blog.example/1"],
    ]);
  });

  it("reads Atom and RSS 1.0, a guid as the address, and leaves out posts without a web address", () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Blog</title><entry><title>One</title><link rel="edit" href="https://a.example/edit"/><link href="https://a.example/one"/><updated>2026-01-05T00:00:00Z</updated></entry></feed>`;
    expect(parseFeed(atom, "https://a.example/atom")).toMatchObject({ title: "Atom Blog", posts: [{ title: "One", url: "https://a.example/one", at: Date.UTC(2026, 0, 5) }] });
    const rdf = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/"><channel></channel><item><title>Old style</title><link>https://r.example/1</link></item></rdf:RDF>`;
    expect(parseFeed(rdf, "https://www.r.example/rdf")).toMatchObject({ title: "r.example", posts: [{ title: "Old style" }] });
    const odd = parseFeed(rss(`<item><guid>https://blog.example/g</guid></item><item><title>No link</title></item><item><link>http://[bad</link></item><item><link>javascript:alert(1)</link></item>`), FEED)!;
    expect(odd.posts).toMatchObject([{ url: "https://blog.example/g", title: "https://blog.example/g" }]);
  });

  it("is null for anything else", () => {
    expect(parseFeed("<html><body>Hi</body></html>", FEED)).toBeNull();
    expect(parseFeed("not xml", FEED)).toBeNull();
    expect(parseFeed("<rss></rss>", FEED)).toBeNull();
  });
});

it("finds the feed a page names", () => {
  expect(feedLinkIn(`<head><link rel="alternate" type="application/rss+xml" href="/feed"></head>`, "https://blog.example/about")).toBe(FEED);
  expect(feedLinkIn(`<head><link rel="alternate" type="application/rss+xml" href="http://[bad"></head>`, FEED)).toBeNull();
  expect(feedLinkIn("<p>None</p>", FEED)).toBeNull();
});

describe("following", () => {
  const site = (items = item(1) + item(2) + item(3) + item(4) + item(5)) =>
    routeFetch({
      [API]: (u: URL) =>
        u.searchParams.get("url") === FEED ? { html: rss(items), url: FEED } : { html: `<head><link rel="alternate" type="application/rss+xml" href="/feed"></head>`, url: "https://blog.example/" },
    });

  it("finds the feed from the site's address and starts with its 3 newest posts", async () => {
    const fetch = site();
    expect(await follow("blog.example")).toEqual({ title: "The Blog", existing: false });
    expect(requests(fetch, API).map((r) => [r.url.searchParams.get("feed"), r.url.searchParams.get("url")])).toEqual([["1", "https://blog.example/"], ["1", FEED]]);
    expect(titles()).toEqual(["Post 5", "Post 4", "Post 3"]);
    expect(await follow(FEED)).toEqual({ title: "The Blog", existing: true });
    expect(loadFeeds()).toHaveLength(1);
  });

  it("explains what went wrong", async () => {
    await expect(follow("nonsense")).rejects.toThrow("isn't a web address");
    await expect(follow("javascript:alert(1)")).rejects.toThrow("isn't a web address");
    routeFetch({ [API]: { html: "<p>Hi</p>" } });
    await expect(follow("https://plain.example")).rejects.toThrow("doesn't name a feed");
    routeFetch({ [API]: { html: `<link rel="alternate" type="application/atom+xml" href="/feed">`, url: "https://blog.example/" } });
    await expect(follow("https://blog.example")).rejects.toThrow("Couldn't read that site's feed");
    routeFetch({ [API]: () => jsonResponse({}, { status: 500 }) });
    await expect(follow("https://blog.example")).rejects.toThrow("(500)");
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    await expect(follow("https://blog.example")).rejects.toThrow("Check your connection");
    site();
    for (let i = 0; i < MAX_FEEDS; i++) followFeed(`https://x.example/${i}`, "X", []);
    await expect(follow(FEED)).rejects.toThrow(`up to ${MAX_FEEDS} sites`);
  });

  it("asks a site again only after a few hours, or when told to, and keeps its posts when that fails", async () => {
    site();
    await follow(FEED);
    let fetch = site(item(6) + item(5));
    expect(await checkFeeds()).toBe(false);
    expect(requests(fetch, API)).toHaveLength(0);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + CHECK_EVERY_MS });
    expect(await checkFeeds()).toBe(true);
    expect(titles()).toEqual(["Post 6", "Post 5"]);

    fetch = routeFetch({ [API]: () => jsonResponse({ error: "That site took too long to answer." }, { status: 502 }) });
    await checkFeeds(true);
    expect(feedProblem(FEED)).toBe("That site took too long to answer.");
    expect(titles()).toEqual(["Post 6", "Post 5"]);
    expect(await checkFeeds()).toBe(false); // a failure waits its turn too
    routeFetch({ [API]: { html: "<p>Moved</p>" } });
    await checkFeeds(true);
    expect(feedProblem(FEED)).toBe("Couldn't read that site's feed.");
  });

  it("hides posts let go or already in the library, and all of them once unfollowed", async () => {
    site();
    await follow(FEED);
    letGo(newPosts(none).slice(0, 1));
    expect(titles()).toEqual(["Post 4", "Post 3"]);
    expect(newPosts(new Set(["article:https://blog.example/4"])).map((p) => p.title)).toEqual(["Post 3"]);
    unfollowFeed(FEED);
    expect(titles()).toEqual([]);
  });

  it("reads damaged kept posts as none", () => {
    followFeed(FEED, "The Blog", []);
    localStorage.setItem(POSTS_KEY, "{");
    expect(titles()).toEqual([]);
    localStorage.setItem(POSTS_KEY, "3");
    expect(titles()).toEqual([]);
  });
});
