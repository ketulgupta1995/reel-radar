import { isIndianTitle } from "@/lib/reel-radar/region";
import { Reaction, Title, keyOf } from "@/types/title";

// The picks engine (pure, shared by the browser and /api/tonight). The owner's own reactions
// drive it: TMDB's public score only pushes down poorly rated titles.

export const REACTION_WEIGHT: Record<Reaction | "none", number> = { love: 3, like: 1.5, none: 1, dislike: -2.5 };
const weightOf = (t: Title) => REACTION_WEIGHT[t.reaction ?? "none"];

type Named = { w: number; name: string };
export type Profile = {
  genres: Record<string, number>;
  people: Record<string, Named>;
  keywords: Record<string, number>;
  langs: Record<string, number>;
};

const MAX_PEOPLE = 80;
const MAX_KEYWORDS = 100;

const top = <T>(entries: [string, T][], n: number, size: (v: T) => number) =>
  Object.fromEntries(entries.sort((a, b) => Math.abs(size(b[1])) - Math.abs(size(a[1]))).slice(0, n));

// What the owner likes, from watched titles weighted by reaction. Small enough to send.
export function buildProfile(watched: Title[]): Profile {
  const genres = new Map<string, number>();
  const people = new Map<string, Named>();
  const keywords = new Map<string, number>();
  const langs = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, w: number) => m.set(k, (m.get(k) ?? 0) + w);
  const addPerson = (id: number, name: string, w: number) => {
    const p = people.get(String(id));
    people.set(String(id), { w: (p?.w ?? 0) + w, name });
  };
  for (const t of watched) {
    const w = weightOf(t);
    t.genres.forEach((g) => add(genres, String(g), w / Math.max(t.genres.length, 1)));
    (t.creators ?? []).forEach((p) => addPerson(p.id, p.name, w));
    (t.cast ?? []).slice(0, 5).forEach((p) => addPerson(p.id, p.name, w * 0.5));
    (t.keywords ?? []).forEach((k) => add(keywords, k.toLowerCase(), w * 0.5));
    if (t.originalLanguage) add(langs, t.originalLanguage, w);
  }
  const round = (m: Map<string, number>) => [...m].map(([k, v]) => [k, Math.round(v * 100) / 100] as [string, number]);
  return {
    genres: Object.fromEntries(round(genres)),
    people: top(
      [...people].filter(([, p]) => Math.abs(p.w) >= 1).map(([k, p]) => [k, { w: Math.round(p.w * 100) / 100, name: p.name }]),
      MAX_PEOPLE,
      (p) => p.w
    ),
    keywords: top(round(keywords).filter(([, v]) => Math.abs(v) >= 1), MAX_KEYWORDS, (v) => v),
    langs: Object.fromEntries(round(langs)),
  };
}

const maxOf = (values: number[]) => Math.max(1, ...values.map(Math.abs));

export type Scored = { score: number; match: number; person?: string; genre?: number };

// How well a title fits the profile. `seeds` = how many of the owner's titles point to it.
export function scoreTitle(t: Title, p: Profile, seeds = 0): Scored {
  const gMax = maxOf(Object.values(p.genres));
  const pMax = maxOf(Object.values(p.people).map((x) => x.w));
  const kMax = maxOf(Object.values(p.keywords));
  const lMax = maxOf(Object.values(p.langs));

  let genre = 0;
  let bestGenre: number | undefined;
  let bestG = 0;
  for (const g of t.genres) {
    const v = (p.genres[String(g)] ?? 0) / gMax;
    genre += v;
    if (v > bestG) [bestG, bestGenre] = [v, g];
  }
  genre = t.genres.length ? genre / t.genres.length : 0;

  let people = 0;
  let bestPerson: string | undefined;
  let bestP = 0;
  for (const person of [...(t.creators ?? []), ...(t.cast ?? []).slice(0, 5)]) {
    const v = (p.people[String(person.id)]?.w ?? 0) / pMax;
    people += v;
    if (v > bestP) [bestP, bestPerson] = [v, person.name];
  }
  people = Math.max(-1.5, Math.min(1.5, people));

  const kw = Math.max(-1, Math.min(1, (t.keywords ?? []).reduce((s, k) => s + (p.keywords[k.toLowerCase()] ?? 0) / kMax, 0)));
  const lang = t.originalLanguage ? (p.langs[t.originalLanguage] ?? 0) / lMax : 0;
  const seed = Math.min(seeds, 3) / 3;
  const quality = (t.voteCount ?? 20) >= 20 && t.rating > 0 ? Math.max(-1, Math.min(0.5, (t.rating - 6.3) / 2)) : 0;

  const score = 2 * genre + 1.5 * people + kw + 0.8 * lang + 1.5 * seed + 0.8 * quality;
  const match = Math.max(5, Math.min(99, Math.round(45 + score * 11)));
  return { score, match, person: bestP >= 0.3 ? bestPerson : undefined, genre: bestG >= 0.5 ? bestGenre : undefined };
}

// ---------------- Reasons ----------------

export type SeedRef = { key: string; title: string; reaction?: Reaction };

const verb = (r?: Reaction) => (r === "love" ? "loved" : "liked");

export function reasonFor(scored: Scored, from: SeedRef[], genreName?: (id: number) => string | undefined): string {
  if (from.length) {
    const loved = [...from].sort((a, b) => (b.reaction === "love" ? 1 : 0) - (a.reaction === "love" ? 1 : 0));
    const [a, b] = loved;
    const v = verb(a.reaction);
    return b && verb(b.reaction) === v ? `Because you ${v} ${a.title} and ${b.title}` : `Because you ${v} ${a.title}`;
  }
  if (scored.person) return `With ${scored.person}, from titles you rate highly`;
  const g = scored.genre !== undefined ? genreName?.(scored.genre) : undefined;
  if (g) return `Fits your taste for ${g.toLowerCase()}`;
  return "Popular right now";
}

// ---------------- Filters ----------------

export type Format = "both" | "movie" | "tv";
export type Region = "all" | "in" | "global";
export type TimeFilter = "any" | "short" | "long" | "episodes";
export type MoodId = "any" | "edge" | "laugh" | "feelgood" | "dark" | "mind" | "tears" | "epic" | "family" | "comfort";
export type Filters = { format: Format; region: Region; mood: MoodId; time: TimeFilter };
export const NO_FILTERS: Filters = { format: "both", region: "all", mood: "any", time: "any" };

type Mood = { id: MoodId; label: string; genres: number[]; keywords: string[]; exclude?: number[] };

// TMDB genre ids for movies and series together.
export const MOODS: Mood[] = [
  { id: "any", label: "Any mood", genres: [], keywords: [] },
  { id: "edge", label: "Edge-of-seat", genres: [53, 28, 10759, 9648], keywords: ["suspense", "heist", "chase", "hostage", "survival", "manhunt", "cat and mouse", "escape"] },
  { id: "laugh", label: "Laugh out loud", genres: [35], keywords: ["satire", "parody", "slapstick", "dark comedy", "buddy"], exclude: [27] },
  { id: "feelgood", label: "Feel-good", genres: [10751, 16, 10749, 10402], keywords: ["friendship", "feel-good", "coming of age", "underdog", "hope", "sports"], exclude: [27, 80, 53] },
  { id: "dark", label: "Dark & gritty", genres: [80, 27], keywords: ["gangster", "revenge", "murder", "serial killer", "violence", "corruption", "neo-noir", "crime boss"] },
  { id: "mind", label: "Mind-bending", genres: [878, 10765], keywords: ["time travel", "twist", "dream", "psychological", "mind-bending", "parallel world", "alternate reality", "memory", "nonlinear"] },
  { id: "tears", label: "Tearjerker", genres: [], keywords: ["grief", "death", "tragedy", "terminal illness", "cancer", "loss of loved one", "sacrifice", "tearjerker", "dying"] },
  { id: "epic", label: "Epic", genres: [12, 10752, 36, 14, 10768], keywords: ["epic", "war", "kingdom", "battle", "mythology"] },
  { id: "family", label: "Family night", genres: [10751, 16, 10762], keywords: ["family"], exclude: [27, 80, 53] },
  { id: "comfort", label: "Comfort rewatch", genres: [], keywords: [] },
];

export const moodById = (id: MoodId) => MOODS.find((m) => m.id === id)!;

export function matchesMood(t: Title, mood: MoodId): boolean {
  if (mood === "any" || mood === "comfort") return true;
  const m = moodById(mood);
  if (m.exclude?.some((g) => t.genres.includes(g))) return false;
  if (m.genres.some((g) => t.genres.includes(g))) return true;
  const kws = (t.keywords ?? []).map((k) => k.toLowerCase());
  if (m.keywords.some((k) => kws.some((x) => x.includes(k)))) return true;
  if (mood === "tears") return t.genres.includes(18) && t.genres.includes(10749);
  if (mood === "epic") return (t.runtime ?? 0) >= 150;
  return false;
}

export function matchesTime(t: Title, time: TimeFilter): boolean {
  if (time === "any") return true;
  if (time === "episodes") return t.mediaType === "tv";
  if (t.mediaType !== "movie" || !t.runtime) return false;
  return time === "short" ? t.runtime <= 120 : t.runtime >= 150;
}

export const matchesFormat = (t: Title, f: Format) => f === "both" || t.mediaType === f;
export const matchesRegion = (t: Title, r: Region) => r === "all" || isIndianTitle(t) === (r === "in");

// Format and region need nothing but list data; mood and time need details.
export const passesQuick = (t: Title, f: Filters) => matchesFormat(t, f.format) && matchesRegion(t, f.region);
export const passes = (t: Title, f: Filters) => passesQuick(t, f) && matchesMood(t, f.mood) && matchesTime(t, f.time);

// ---------------- Seeds ----------------

// A small, fast seeded generator, so a given Shuffle round always picks the same seeds.
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(list: T[], seed: number): T[] {
  const r = rng(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Up to `n` titles to find picks from: mostly loved, some liked, one or two recent unrated, a
// different set each round. Only titles that pass the format filter seed (a series rarely leads
// to a good movie).
export function pickSeeds(watched: Title[], round: number, filters: Filters, n = 10): SeedRef[] {
  const ok = watched.filter((t) => matchesFormat(t, filters.format) && matchesRegion(t, filters.region));
  const pool = ok.length >= 3 ? ok : watched;
  const loved = shuffled(pool.filter((t) => t.reaction === "love"), round);
  const liked = shuffled(pool.filter((t) => t.reaction === "like"), round + 1);
  const recent = pool.filter((t) => !t.reaction).slice(-30);
  const unrated = shuffled(recent, round + 2);
  const want = [...loved.slice(0, 6), ...liked.slice(0, 3), ...unrated.slice(0, 2)];
  const rest = [...loved.slice(6), ...liked.slice(3), ...unrated.slice(2)];
  return [...want, ...rest].slice(0, n).map((t) => ({ key: keyOf(t), title: t.title, reaction: t.reaction }));
}
