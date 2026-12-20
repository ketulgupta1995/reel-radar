// Project Gutenberg. Search asks two places at once: Gutendex through our /api/books/gutendex route (it
// also matches parts of words and lists the most downloaded first) and Gutenberg's own OPDS feed from the
// browser (it allows cross-origin requests). Gutendex is often slow, so its answer is used only if it comes
// within GUTENDEX_WAIT_MS; otherwise the feed's. Downloads go through our /api/books/gutenberg/<number>
// route, because the EPUB files don't allow cross-origin requests. It sends the small no-illustrations edition.
import type { GutendexBook } from "./gutendex";
import { Found, MAX_DOWNLOAD_BYTES, SEARCH_TIMEOUT_MS, SourceError } from "./sources";

const FEED = "https://www.gutenberg.org/ebooks/search.opds/";
const BOOK_ID = /\/ebooks\/(\d{1,7})\.opds$/;
const DOWNLOADS = /^[\d,]+ downloads?$/;
const DOWN = "Couldn't reach Project Gutenberg. Check your connection and try again.";

export const gutenbergPath = (number: string) => `/api/books/gutenberg/${number}`;
export const gutenbergCover = (number: string | number) => `https://www.gutenberg.org/cache/epub/${number}/pg${number}.cover.medium.jpg`;
export const GUTENDEX_WAIT_MS = 4000;

const found = (number: string, title: string, author: string): Found => ({
  source: "gutenberg",
  sourceId: `gutenberg:${number}`,
  title,
  author,
  epubUrl: gutenbergPath(number),
  cover: gutenbergCover(number),
});

export function parseFeed(xml: string): Found[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length || !doc.getElementsByTagNameNS("*", "feed").length) {
    throw new SourceError("Project Gutenberg sent something unexpected, so results can't be read right now. Try the other source.");
  }
  const list: Found[] = [];
  for (const entry of Array.from(doc.getElementsByTagNameNS("*", "entry"))) {
    const text = (name: string) => entry.getElementsByTagNameNS("*", name)[0]?.textContent?.trim() ?? "";
    const number = BOOK_ID.exec(text("id"))?.[1]; // other entries are groupings, such as subjects
    const title = text("title");
    if (!number || !title) continue;
    const author = text("content");
    list.push(found(number, title, !author || DOWNLOADS.test(author) ? "Unknown author" : author));
  }
  return list;
}

// The feed, most downloaded first. `query` may be a subject search ("s.mystery") or empty (all books).
async function searchFeed(query: string): Promise<Found[]> {
  const params = `sort_order=downloads${query ? `&query=${encodeURIComponent(query)}` : ""}`;
  const res = await fetch(`${FEED}?${params}`, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) }).catch(() => null);
  if (!res?.ok) throw new SourceError(DOWN);
  return parseFeed(await res.text());
}

async function searchGutendex(params: string): Promise<Found[]> {
  const res = await fetch(`/api/books/gutendex?${params}`, { signal: AbortSignal.timeout(GUTENDEX_WAIT_MS) });
  if (!res.ok) throw new SourceError(DOWN);
  const { books } = (await res.json()) as { books?: GutendexBook[] };
  if (!Array.isArray(books)) throw new SourceError(DOWN);
  return books.map((b) => found(String(b.id), b.title, b.author));
}

// Gutendex if it answers in time, else the feed (already on its way).
async function either(gutendex: string, feed: string): Promise<Found[]> {
  const fromFeed = searchFeed(feed);
  fromFeed.catch(() => undefined); // not needed when Gutendex answers
  try {
    return await searchGutendex(gutendex);
  } catch {
    return fromFeed;
  }
}

export const searchGutenberg = (query: string) => either(`search=${encodeURIComponent(query)}`, query);

/** The most downloaded books, or those on a subject (Gutenberg's subjects and bookshelves). */
export const browseGutenberg = (topic = "") => either(topic ? `topic=${encodeURIComponent(topic)}` : "", topic ? `s.${topic}` : "");

export async function downloadGutenberg(path: string): Promise<ArrayBuffer> {
  if (!/^\/api\/books\/gutenberg\/\d{1,7}$/.test(path)) throw new SourceError(DOWN);
  const res = await fetch(path, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) }).catch(() => null);
  if (!res) throw new SourceError(DOWN);
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: "" }));
    throw new SourceError(error || DOWN);
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_DOWNLOAD_BYTES) throw new SourceError("That book is too big to download (max 50 MB).");
  return bytes;
}
