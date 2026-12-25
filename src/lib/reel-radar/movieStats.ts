import { genreName, languageName } from "@/lib/reel-radar/genres";
import { isIndianTitle } from "@/lib/reel-radar/region";
import { Format, Region, matchesFormat, matchesRegion } from "@/lib/reel-radar/taste";
import { PersonInfo, Title } from "@/types/title";

// Reel Radar's Stats tab (pure). A year counts titles watched in it (by watchedAt); "all" counts
// everything, including titles logged before dates were kept.

export type Period = "all" | string; // a year, "2026"

export type GenreRow = { id: number; name: string; loved: number; disliked: number };
export type PersonRow = { id: number; name: string; count: number };
export type MovieStats = {
  count: number;
  hours: number;
  lovedPct: number;
  genres: GenreRow[];
  indianPct: number;
  lovedIndianPct: number;
  lovedGlobalPct: number;
  directors: PersonRow[];
  actors: PersonRow[];
  persona: { name: string; line: string } | null;
  undated: number;
};

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

// Minutes spent: a film's runtime; a series' episode length times the episodes of the seasons
// ticked (or all of them when none are).
export function minutesOf(t: Title): number {
  if (!t.runtime) return 0;
  if (t.mediaType === "movie") return t.runtime;
  if (!t.episodes) return 0;
  const seasons = t.watchedSeasons?.length ?? 0;
  const share = seasons && t.numberOfSeasons ? Math.min(1, seasons / t.numberOfSeasons) : 1;
  return Math.round(t.runtime * t.episodes * share);
}

export const yearsOf = (watched: Title[]): string[] =>
  Array.from(new Set(watched.filter((t) => t.watchedAt).map((t) => t.watchedAt!.slice(0, 4)))).sort().reverse();

const topPeople = (titles: Title[], pick: (t: Title) => PersonInfo[], n = 4): PersonRow[] => {
  const m = new Map<number, PersonRow>();
  titles.forEach((t) => pick(t).forEach((p) => m.set(p.id, { id: p.id, name: p.name, count: (m.get(p.id)?.count ?? 0) + 1 })));
  return [...m.values()].filter((p) => p.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);
};

const PERSONAS: [number[], string][] = [
  [[80, 9648, 53], "The Slow-Burn Detective"],
  [[35], "The Comedy Connoisseur"],
  [[28, 12, 10759], "The Adrenaline Junkie"],
  [[878, 10765, 14], "The Mind-Bender"],
  [[27], "The Night Owl"],
  [[10749], "The Romantic"],
  [[16, 10751, 10762], "The Big Kid"],
  [[18], "The Drama Devotee"],
  [[36, 10752, 10768, 99], "The History Buff"],
];

function personaOf(titles: Title[], genres: GenreRow[]): MovieStats["persona"] {
  const loved = titles.filter((t) => t.reaction === "love");
  const basis = loved.length >= 5 ? loved : titles.filter((t) => t.reaction !== "dislike");
  if (basis.length < 3) return null;
  const count = new Map<number, number>();
  basis.forEach((t) => t.genres.forEach((g) => count.set(g, (count.get(g) ?? 0) + 1)));
  const [top] = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const name = PERSONAS.find(([ids]) => ids.includes(top[0]))?.[1] ?? "The Omnivore";
  const langs = new Map<string, number>();
  basis.forEach((t) => t.originalLanguage && langs.set(t.originalLanguage, (langs.get(t.originalLanguage) ?? 0) + 1));
  const lang = [...langs].sort((a, b) => b[1] - a[1])[0]?.[0];
  const worst = [...genres].sort((a, b) => b.disliked - b.loved - (a.disliked - a.loved))[0];
  const g = genreName(top[0])?.toLowerCase() ?? "a bit of everything";
  let line = `You ${loved.length >= 5 ? "love" : "keep coming back to"} ${g}${lang ? `, ${languageName(lang)} titles most of all` : ""}.`;
  if (worst && worst.disliked >= 2 && worst.disliked > worst.loved) line += ` ${worst.name} mostly misses.`;
  return { name, line };
}

export function computeStats(watched: Title[], period: Period, format: Format = "both", region: Region = "all"): MovieStats {
  const fits = watched.filter((t) => matchesFormat(t, format) && matchesRegion(t, region));
  const titles = period === "all" ? fits : fits.filter((t) => t.watchedAt?.startsWith(period));
  const loved = titles.filter((t) => t.reaction === "love");
  const rows = new Map<number, GenreRow>();
  for (const t of titles) {
    if (t.reaction !== "love" && t.reaction !== "dislike") continue;
    for (const g of t.genres) {
      const name = genreName(g);
      if (!name) continue;
      const row = rows.get(g) ?? { id: g, name, loved: 0, disliked: 0 };
      if (t.reaction === "love") row.loved++;
      else row.disliked++;
      rows.set(g, row);
    }
  }
  const genres = [...rows.values()].sort((a, b) => b.loved + b.disliked - (a.loved + a.disliked) || a.name.localeCompare(b.name)).slice(0, 8);
  const indian = titles.filter(isIndianTitle);
  const global = titles.filter((t) => !isIndianTitle(t));
  return {
    count: titles.length,
    hours: Math.round(titles.reduce((s, t) => s + minutesOf(t), 0) / 60),
    lovedPct: pct(loved.length, titles.length),
    genres,
    indianPct: pct(indian.length, titles.length),
    lovedIndianPct: pct(indian.filter((t) => t.reaction === "love").length, indian.length),
    lovedGlobalPct: pct(global.filter((t) => t.reaction === "love").length, global.length),
    directors: topPeople(loved, (t) => t.creators ?? []),
    actors: topPeople(loved, (t) => (t.cast ?? []).slice(0, 5)),
    persona: personaOf(titles, genres),
    undated: fits.filter((t) => !t.watchedAt).length,
  };
}
