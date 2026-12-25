// GET /api/books/gutendex?search=<words> or ?topic=<subject> (or neither, for the most popular books):
// Project Gutenberg books from Gutendex (gutendex.com), most downloaded first. Gutendex is often slow,
// so this gives up quickly and the browser falls back to Gutenberg's own feed. Next's data cache keeps
// Gutendex's answers for a day (a repeat is fast even when Gutendex is slow), and the browser keeps ours.
import { cachedJson } from "@/lib/http";
import { toBooks } from "@/lib/books/gutendex";

const DAY = 24 * 60 * 60;

export const maxDuration = 10;

const TIMEOUT_MS = 6000;
const MAX_QUERY = 100;
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const search = (params.get("search") ?? "").trim();
  const topic = (params.get("topic") ?? "").trim();
  if (search.length > MAX_QUERY || topic.length > MAX_QUERY) return fail("That search is too long.", 400);

  const url = new URL("https://gutendex.com/books/");
  url.searchParams.set("sort", "popular");
  if (search) url.searchParams.set("search", search);
  if (topic) url.searchParams.set("topic", topic);

  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: DAY } }).catch(() => null);
  const body = res?.ok ? await res.json().catch(() => null) : null;
  if (!body || !Array.isArray(body.results)) return fail("Couldn't reach Gutendex.", 502);

  return cachedJson({ books: toBooks(body.results) }, DAY);
}
