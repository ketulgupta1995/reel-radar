"use client";

// Sites you follow in Books: a site's RSS or Atom feed is fetched through api/books/article?feed=1 and read here.
// The list of sites syncs (booksDoc `feeds`); the posts found are kept on this device (POSTS_KEY) and
// asked for again at most every CHECK_EVERY_MS, only when the library is opened. A new post becomes an
// article only when you add it.
import { cleanArticleUrl } from "./articleUrl";
import { Feed, MAX_FEEDS, dropPosts, followFeed, loadFeeds } from "./booksDoc";

export type Post = { key: string; url: string; title: string; at?: number };
export type NewPost = Post & { feed: string; site: string };

export const CHECK_EVERY_MS = 3 * 3600_000;
export const POSTS_KEY = "books-feed-posts-v1";
const MAX_POSTS = 30; // the newest of a feed; many list hundreds
const FIRST_POSTS = 3; // shown when you start following; older ones are left out

type Kept = Record<string, { at: number; posts: Post[]; error?: string }>;

const tidy = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
// Titles often hold HTML (&amp;amp;, <em>); parsed inertly, only the text is kept.
const textOf = (s: string | null | undefined) => tidy(new DOMParser().parseFromString(s ?? "", "text/html").body.textContent);
const children = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);
const child = (el: Element, name: string) => children(el, name)[0]?.textContent;

// A short key for a post's address (FNV-1a), so the synced list of dealt-with posts stays small.
export function postKey(url: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** A feed's name and posts (RSS, RSS 1.0 or Atom), newest first, or null when the text isn't a feed. */
export function parseFeed(xml: string, base: string): { title: string; posts: Post[] } | null {
  const root = new DOMParser().parseFromString(xml.trim(), "text/xml").documentElement;
  if (!["rss", "RDF", "feed"].includes(root?.localName)) return null;
  const channel = root.localName === "feed" ? root : children(root, "channel")[0];
  if (!channel) return null;
  const found = new Map<string, Post>();
  for (const item of [...children(channel, "entry"), ...children(channel, "item"), ...children(root, "item")]) {
    const links = children(item, "link");
    const link = links.find((l) => l.hasAttribute("href") && (l.getAttribute("rel") ?? "alternate") === "alternate")?.getAttribute("href") ?? (tidy(links.find((l) => tidy(l.textContent))?.textContent) || tidy(child(item, "guid")));
    let url: string | null = null;
    try {
      url = link ? cleanArticleUrl(new URL(link, base).href) : null;
    } catch {
      // Not an address: the post is left out.
    }
    if (!url || found.has(url)) continue;
    const at = Date.parse(tidy(child(item, "pubDate") ?? child(item, "published") ?? child(item, "date") ?? child(item, "updated")));
    found.set(url, { key: postKey(url), url, title: textOf(child(item, "title")) || url, ...(Number.isFinite(at) && { at }) });
  }
  const posts = [...found.values()];
  if (posts.every((p) => p.at !== undefined)) posts.sort((a, b) => b.at! - a.at!);
  return { title: textOf(child(channel, "title")) || new URL(base).hostname.replace(/^www\./, ""), posts: posts.slice(0, MAX_POSTS) };
}

/** The feed a web page names in its head, if any. */
export function feedLinkIn(html: string, base: string): string | null {
  const page = new DOMParser().parseFromString(html, "text/html");
  const link = page.querySelector('link[rel~="alternate"][type="application/rss+xml"], link[rel~="alternate"][type="application/atom+xml"]');
  try {
    return link?.getAttribute("href") ? cleanArticleUrl(new URL(link.getAttribute("href")!, base).href) : null;
  } catch {
    return null;
  }
}

async function get(url: string): Promise<{ text: string; url: string }> {
  const res = await fetch(`/api/books/article?feed=1&url=${encodeURIComponent(url)}`).catch(() => null);
  if (!res) throw new Error("Couldn't reach that site. Check your connection and try again.");
  const body = (await res.json().catch(() => ({}))) as { html?: string; url?: string; error?: string };
  if (!res.ok || typeof body.html !== "string") throw new Error(body.error || `Couldn't reach that site (${res.status}).`);
  return { text: body.html, url: body.url ?? url };
}

function readKept(): Kept {
  try {
    const kept = JSON.parse(localStorage.getItem(POSTS_KEY) || "{}");
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}
const keep = (url: string, found: Kept[string]) => localStorage.setItem(POSTS_KEY, JSON.stringify({ ...readKept(), [url]: found }));

/** Follow a site from its address or its feed's. Throws with a message to show. */
export async function follow(raw: string): Promise<{ title: string; existing: boolean }> {
  const typed = raw.trim();
  const start = cleanArticleUrl(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  if (!start || !new URL(start).hostname.includes(".")) throw new Error("That isn't a web address.");
  const page = await get(start);
  let url = start;
  let feed = parseFeed(page.text, page.url);
  if (!feed) {
    const link = feedLinkIn(page.text, page.url);
    if (!link) throw new Error("That site doesn't name a feed. If you know its feed's address, paste that.");
    const got = await get(link);
    url = link;
    feed = parseFeed(got.text, got.url);
    if (!feed) throw new Error("Couldn't read that site's feed.");
  }
  const feeds = loadFeeds();
  if (feeds.some((f) => f.url === url)) return { title: feed.title, existing: true };
  if (feeds.length >= MAX_FEEDS) throw new Error(`You can follow up to ${MAX_FEEDS} sites. Unfollow one first.`);
  keep(url, { at: Date.now(), posts: feed.posts });
  followFeed(url, feed.title, feed.posts.slice(FIRST_POSTS).map((p) => p.key));
  return { title: feed.title, existing: false };
}

/** Ask the sites that are due for their posts (all of them with `force`). Resolves to whether any was asked. */
export async function checkFeeds(force = false): Promise<boolean> {
  const kept = readKept();
  const age = (f: Feed) => Date.now() - (kept[f.url]?.at ?? 0);
  const due = loadFeeds().filter((f) => force || age(f) >= CHECK_EVERY_MS);
  await Promise.all(
    due.map(async ({ url }) => {
      try {
        const got = await get(url);
        const feed = parseFeed(got.text, got.url);
        if (!feed) throw new Error("Couldn't read that site's feed.");
        keep(url, { at: Date.now(), posts: feed.posts });
      } catch (err) {
        keep(url, { at: Date.now(), posts: kept[url]?.posts ?? [], error: (err as Error).message });
      }
    })
  );
  return due.length > 0;
}

/** Posts not yet added or let go, newest first. `owned` holds the library's sourceIds. */
export function newPosts(owned: Set<string | undefined>): NewPost[] {
  const kept = readKept();
  return loadFeeds()
    .flatMap((f) => (kept[f.url]?.posts ?? []).filter((p) => !f.gone.includes(p.key) && !owned.has(`article:${p.url}`)).map((p) => ({ ...p, feed: f.url, site: f.title })))
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}

/** Why a site couldn't be checked last time, if it couldn't. */
export const feedProblem = (url: string): string | undefined => readKept()[url]?.error;

/** Take posts off the new list, on every device: one write per site. */
export function letGo(posts: NewPost[]): void {
  const kept = readKept();
  for (const feed of new Set(posts.map((p) => p.feed))) {
    dropPosts(feed, posts.filter((p) => p.feed === feed).map((p) => p.key), (kept[feed]?.posts ?? []).map((p) => p.key));
  }
}
