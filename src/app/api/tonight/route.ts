import { detail, discover, getRecommendations } from "@/lib/reel-radar/tmdb";
import { genreName } from "@/lib/reel-radar/genres";
import { Filters, NO_FILTERS, Profile, SeedRef, moodById, passes, passesQuick, reasonFor, scoreTitle } from "@/lib/reel-radar/taste";
import { MediaType, Title, keyOf } from "@/types/title";

// Tonight's picks. The browser sends a few seed titles (mostly ones the owner loved), its taste
// profile, the filters and the keys to leave out (watched, watchlist, dismissed). The pool is
// TMDB's recommendations for each seed plus a little popular and new; the best ~45 by list data
// get full details (cached 7 days), then are scored and filtered properly.
// TMDB calls per request: seeds (<= 10) + 2-6 list pools + <= 45 details, mostly from cache.
export const maxDuration = 30;

const MAX_SEEDS = 10;
const DETAIL_COUNT = 45;
const RESULT_COUNT = 30;
const MAX_EXCLUDE = 5000;

type Body = { seeds?: SeedRef[]; profile?: Profile; filters?: Partial<Filters>; exclude?: string[] };

const parseKey = (k: string): { type: MediaType; id: number } | null => {
  const [type, id] = String(k).split(":");
  const n = Number(id);
  return (type === "movie" || type === "tv") && n > 0 ? { type, id: n } : null;
};

const emptyProfile: Profile = { genres: {}, people: {}, keywords: {}, langs: {} };

export async function POST(r: Request) {
  let body: Body;
  try {
    body = await r.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  const seeds = (Array.isArray(body.seeds) ? body.seeds : []).filter((s) => s && parseKey(s.key)).slice(0, MAX_SEEDS);
  const profile = body.profile && typeof body.profile === "object" ? { ...emptyProfile, ...body.profile } : emptyProfile;
  const filters: Filters = { ...NO_FILTERS, ...(body.filters ?? {}) };
  const exclude = new Set((Array.isArray(body.exclude) ? body.exclude : []).slice(0, MAX_EXCLUDE).map(String));

  const types: MediaType[] = filters.format === "both" ? ["movie", "tv"] : [filters.format];
  const moodGenre = moodById(filters.mood)?.genres[0];
  const pools: Promise<{ from?: SeedRef; titles: Title[] }>[] = seeds.map((s) => {
    const k = parseKey(s.key)!;
    return getRecommendations(k.type, k.id).then((titles) => ({ from: s, titles }));
  });
  for (const t of types) {
    pools.push(discover(t, 1).then((titles) => ({ titles })));
    if (filters.region !== "global") pools.push(discover(t, 1, undefined, { originCountry: "IN", minVotes: t === "tv" ? 2 : 10 }).then((titles) => ({ titles })));
    if (moodGenre) pools.push(discover(t, 1, moodGenre).then((titles) => ({ titles })));
  }
  const settled = await Promise.all(pools.map((p) => p.catch(() => ({ from: undefined, titles: [] as Title[] }))));
  if (!settled.some((p) => p.titles.length)) {
    return Response.json({ error: "Could not reach TMDB" }, { status: 502 });
  }

  const pool = new Map<string, { title: Title; from: SeedRef[] }>();
  for (const { from, titles } of settled) {
    for (const t of titles) {
      const k = keyOf(t);
      if (exclude.has(k) || !passesQuick(t, filters)) continue;
      const entry = pool.get(k) ?? { title: t, from: [] };
      if (from && !entry.from.some((f) => f.key === from.key)) entry.from.push(from);
      pool.set(k, entry);
    }
  }

  const rough = [...pool.values()]
    .map((e) => ({ ...e, s: scoreTitle(e.title, profile, e.from.length).score }))
    .sort((a, b) => b.s - a.s)
    .slice(0, DETAIL_COUNT);
  const detailed = await Promise.all(
    rough.map((e) =>
      detail(e.title.mediaType, e.title.id)
        .then((d) => ({ ...e, title: d }))
        .catch(() => e)
    )
  );
  const picks = detailed
    .filter((e) => passes(e.title, filters))
    .map((e) => {
      const scored = scoreTitle(e.title, profile, e.from.length);
      const { trailerYoutubeId: _t, ...t } = e.title;
      return { ...t, match: scored.match, why: reasonFor(scored, e.from, genreName), score: scored.score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, RESULT_COUNT)
    .map(({ score: _s, ...t }) => t);
  return Response.json({ picks });
}
