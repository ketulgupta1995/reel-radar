// One search across the book catalogues. Standard Ebooks comes first, so when both have the same book
// its better-formatted edition is the one listed.
import type { BookEntry } from "./booksDoc";
import { browseGutenberg, downloadGutenberg, gutenbergPath, searchGutenberg } from "./gutenberg";
import { Lookup, lookUpBook } from "./openLibrary";
import { Found, SOURCE_NAMES, SourceError } from "./sources";
import { downloadEpub, epubUrlOf, searchStandardEbooks } from "./standardEbooks";

const words = (s: string) => s.toLowerCase().replaceAll("&", " and ").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
const titleKey = (t: string) => words(t).filter((w, i) => !(i === 0 && w === "the")).join(" ");

// The same title, and at least one name in common: "Austen, Jane" and "Jane Austen" match, as do
// "Homer" and "Homer, William Cullen Bryant".
function sameBook(a: Found, b: Found): boolean {
  if (titleKey(a.title) !== titleKey(b.title)) return false;
  const names = new Set(words(a.author).filter((w) => w.length > 2));
  return words(b.author).some((w) => names.has(w));
}

// A book listed twice keeps the first edition, with the other's cover if it has none (Standard Ebooks
// refuses to show its covers on other sites, so only Gutenberg's are used).
export function mergeResults(...lists: Found[][]): Found[] {
  const out: Found[] = [];
  for (const found of lists.flat()) {
    const i = out.findIndex((kept) => sameBook(kept, found));
    if (i < 0) out.push(found);
    else if (!out[i].cover && found.cover) out[i] = { ...out[i], cover: found.cover };
  }
  return out;
}

// Standard Ebooks also matches words inside a book, so "pride" lists fairy tales before Pride and Prejudice.
// Books whose title has every word come first, then those whose title and author do; otherwise the order stays.
export function rankResults(query: string, list: Found[]): Found[] {
  const score = (f: Found) => (matchesQuery(query, f.title, "") ? 2 : matchesQuery(query, f.title, f.author) ? 1 : 0);
  return list.map((f, i) => ({ f, i, s: score(f) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.f);
}

export type CatalogueResult = { results: Found[]; problems: string[] };

// Both sources are asked at once. If one fails, the other's results are still shown with a note about it;
// if both fail, the search fails.
export async function searchCatalogue(query: string): Promise<CatalogueResult> {
  const settled = await Promise.allSettled([searchStandardEbooks(query), searchGutenberg(query)]);
  const problems = settled.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : "A source failed."] : []));
  const ok = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!ok.length) throw new SourceError(problems[0]);
  return { results: rankResults(query, mergeResults(...ok)), problems };
}

/** Every word typed appears in the title or author, in any order ("austen emma" finds Emma). */
export function matchesQuery(query: string, title: string, author: string): boolean {
  const want = words(query);
  if (!want.length) return false;
  const have = words(`${title} ${author}`);
  return want.every((w) => have.some((h) => h.startsWith(w)));
}

// Why a search found nothing: the book is still under copyright, it is free but these catalogues know it
// by other words (offer its title), or nobody knows those words (check the spelling).
export type NothingFound = { kind: "copyright"; book: Lookup } | { kind: "elsewhere"; book: Lookup; tryQuery?: string } | { kind: "unknown" };

export async function explainNothingFound(query: string): Promise<NothingFound> {
  const book = await lookUpBook(query);
  if (!book) return { kind: "unknown" };
  if (!book.free) return { kind: "copyright", book };
  const tryQuery = titleKey(book.title) !== titleKey(query) ? book.title : undefined;
  return { kind: "elsewhere", book, ...(tryQuery && { tryQuery }) };
}

// Subjects to browse; the label is shown, the topic is what Gutenberg files books under.
export const TOPICS: { label: string; topic: string }[] = [
  { label: "Mystery", topic: "detective" },
  { label: "Sci-fi", topic: "science fiction" },
  { label: "Adventure", topic: "adventure" },
  { label: "Romance", topic: "love stories" },
  { label: "Horror", topic: "horror" },
  { label: "Philosophy", topic: "philosophy" },
  { label: "Poetry", topic: "poetry" },
  { label: "History", topic: "history" },
  { label: "Children's", topic: "children" },
];

/** Popular free books (Gutenberg's most downloaded), or those on a subject. */
export const browseCatalogue = (topic = "") => browseGutenberg(topic);

export const downloadFound = (found: Found) => (found.source === "gutenberg" ? downloadGutenberg(found.epubUrl) : downloadEpub(found.epubUrl));
export const sourceName = (found: Found) => SOURCE_NAMES[found.source];

// Where to download a catalogue book again, from its saved catalogue id. Uploads have no catalogue.
export function foundFromEntry(entry: BookEntry): Found | null {
  const [site, rest = ""] = (entry.sourceId ?? "").split(":");
  if (site === "standard-ebooks" && /^[a-z0-9-]+(\/[a-z0-9-]+)+$/.test(rest)) {
    return { source: "standard-ebooks", sourceId: entry.sourceId!, title: entry.title, author: entry.author, epubUrl: epubUrlOf(rest) };
  }
  if (site === "gutenberg" && /^\d{1,7}$/.test(rest)) {
    return { source: "gutenberg", sourceId: entry.sourceId!, title: entry.title, author: entry.author, epubUrl: gutenbergPath(rest) };
  }
  return null;
}
