// Open Library (openlibrary.org): when the free catalogues find nothing, look the words up in a catalogue
// of all books, to say why. Straight from the browser (it allows cross-origin requests), so it costs no
// function call, and only after a search came back empty.
import { SEARCH_TIMEOUT_MS } from "./sources";

const SEARCH = "https://openlibrary.org/search.json";

export type Lookup = { title: string; author: string; year?: number; free: boolean };

// In the US a book is free once 95 years have passed since publication (1930's books in 2026).
export const freeYear = (now = new Date()) => now.getFullYear() - 96;

type Doc = { title?: unknown; author_name?: unknown; first_publish_year?: unknown; ebook_access?: unknown };

export function readLookup(body: unknown, now = new Date()): Lookup | null {
  const doc = (body as { docs?: Doc[] } | null)?.docs?.[0];
  if (!doc || typeof doc.title !== "string" || !doc.title.trim()) return null;
  const authors = Array.isArray(doc.author_name) ? doc.author_name.filter((a): a is string => typeof a === "string") : [];
  const year = typeof doc.first_publish_year === "number" ? doc.first_publish_year : undefined;
  const free = doc.ebook_access === "public" || (year !== undefined && year <= freeYear(now));
  return { title: doc.title.trim(), author: authors.slice(0, 2).join(", "), ...(year !== undefined && { year }), free };
}

/** The best match for the words, or null when there is none or Open Library can't be reached. */
export async function lookUpBook(query: string): Promise<Lookup | null> {
  const url = `${SEARCH}?q=${encodeURIComponent(query)}&limit=1&fields=title,author_name,first_publish_year,ebook_access`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
    return res.ok ? readLookup(await res.json()) : null;
  } catch {
    return null;
  }
}
