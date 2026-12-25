import { detail } from "@/lib/reel-radar/tmdb";
import { MediaType, Title } from "@/types/title";

// Details for up to MAX_KEYS titles at once, for filling in saved titles (genres, people,
// keywords, runtime). Each detail() is in Next's data cache for 7 days, so a repeat costs no
// TMDB call. Keys TMDB can't answer come back in `missing`.
export const MAX_KEYS = 40;
export const maxDuration = 20;

const parse = (k: unknown): { type: MediaType; id: number } | null => {
  if (typeof k !== "string") return null;
  const [type, id] = k.split(":");
  const n = Number(id);
  return (type === "movie" || type === "tv") && Number.isInteger(n) && n > 0 ? { type, id: n } : null;
};

export async function POST(r: Request) {
  let body: unknown;
  try {
    body = await r.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const keys = (body as { keys?: unknown })?.keys;
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > MAX_KEYS) {
    return Response.json({ error: `Send 1 to ${MAX_KEYS} keys` }, { status: 400 });
  }
  const parsed = keys.map(parse);
  if (parsed.some((p) => !p)) return Response.json({ error: "Invalid key" }, { status: 400 });
  const settled = await Promise.allSettled(parsed.map((p) => detail(p!.type, p!.id)));
  const titles: Title[] = [];
  const missing: string[] = [];
  settled.forEach((s, i) => (s.status === "fulfilled" ? titles.push(s.value) : missing.push(keys[i] as string)));
  if (!titles.length && missing.length) return Response.json({ error: "Could not reach TMDB" }, { status: 502 });
  return Response.json({ titles, missing });
}
