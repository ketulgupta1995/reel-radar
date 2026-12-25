import { search, searchPeople } from "@/lib/reel-radar/tmdb";
import { LIST_MAX_AGE, cachedJson } from "@/lib/http";

export const maxDuration = 10;

// Titles for a query, plus matching people when ?people=1 (Find's search box).
export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams;
    const query = p.get("query");
    if (!query) return Response.json({ results: [], people: [] });
    const [results, people] = await Promise.all([search(query), p.get("people") === "1" ? searchPeople(query).catch(() => []) : []]);
    return cachedJson({ results, people }, LIST_MAX_AGE);
  } catch (e) {
    return Response.json({ error: "Failed to search titles" }, { status: 500 });
  }
}
