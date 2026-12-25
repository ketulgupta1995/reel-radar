import type { State } from "@/lib/syncDocs";
import { Reaction, Title, keyOf } from "@/types/title";

// What the owner has done with Reel Radar titles: pure changes to the saved State. Pages save the
// result with storage.save(). `today` is YYYY-MM-DD, passed in so these stay pure.

export type Status = "watched" | "watchlist" | "dismissed" | null;

export function statusOf(s: State, key: string): Status {
  if (s.watched.some((t) => keyOf(t) === key)) return "watched";
  if (s.watchlist.some((t) => keyOf(t) === key)) return "watchlist";
  if (s.dismissed.includes(key)) return "dismissed";
  return null;
}

export const findTitle = (s: State, key: string): Title | undefined =>
  s.watched.find((t) => keyOf(t) === key) ?? s.watchlist.find((t) => keyOf(t) === key);

const without = (list: Title[], key: string) => list.filter((t) => keyOf(t) !== key);

// One run's fields never go into the library.
const clean = (t: Title): Title => {
  const { why: _w, match: _m, similarityScore: _s, ...rest } = t;
  return rest;
};

// Logs a title as watched (or updates it if it already is), and takes it off the watchlist and
// the Not interested list. A watched title keeps its place in the list.
export function markWatched(s: State, t: Title, today: string, reaction?: Reaction): State {
  const key = keyOf(t);
  const old = s.watched.find((x) => keyOf(x) === key);
  const listed = s.watchlist.find((x) => keyOf(x) === key);
  const base = clean({ ...listed, ...t, ...old });
  const next: Title = { ...base, watchedAt: old?.watchedAt ?? today, watchedSeasons: old?.watchedSeasons ?? t.watchedSeasons ?? [] };
  delete next.addedAt;
  if (reaction) next.reaction = reaction;
  return {
    ...s,
    watched: old ? s.watched.map((x) => (keyOf(x) === key ? next : x)) : [...s.watched, next],
    watchlist: without(s.watchlist, key),
    dismissed: s.dismissed.filter((k) => k !== key),
  };
}

const update = (s: State, key: string, change: (t: Title) => Title): State => ({
  ...s,
  watched: s.watched.map((t) => (keyOf(t) === key ? change(t) : t)),
});

export const setReaction = (s: State, key: string, reaction: Reaction | null): State =>
  update(s, key, (t) => {
    const { reaction: _r, ...rest } = t;
    return reaction ? { ...rest, reaction } : rest;
  });

export const setWatchedDate = (s: State, key: string, date: string | null): State =>
  update(s, key, (t) => {
    const { watchedAt: _d, ...rest } = t;
    return date ? { ...rest, watchedAt: date } : rest;
  });

// Season ticks for a series. Ticking a season of a show that isn't watched yet logs it.
export function setSeasons(s: State, t: Title, seasons: number[], today: string): State {
  const key = keyOf(t);
  const sorted = Array.from(new Set(seasons)).sort((a, b) => a - b);
  const logged = statusOf(s, key) === "watched" ? s : markWatched(s, t, today);
  return update(logged, key, (x) => ({ ...x, watchedSeasons: sorted }));
}

export const unwatch = (s: State, key: string): State => ({ ...s, watched: without(s.watched, key) });

export function addToWatchlist(s: State, t: Title, today: string): State {
  const key = keyOf(t);
  if (statusOf(s, key) === "watchlist" || statusOf(s, key) === "watched") return s;
  return {
    ...s,
    watchlist: [...s.watchlist, { ...clean(t), addedAt: today }],
    dismissed: s.dismissed.filter((k) => k !== key),
  };
}

export const removeFromWatchlist = (s: State, key: string): State => ({ ...s, watchlist: without(s.watchlist, key) });

export function dismiss(s: State, t: Title): State {
  const key = keyOf(t);
  return {
    ...s,
    watchlist: without(s.watchlist, key),
    dismissed: s.dismissed.includes(key) ? s.dismissed : [...s.dismissed, key],
  };
}

export const restore = (s: State, key: string): State => ({ ...s, dismissed: s.dismissed.filter((k) => k !== key) });
export const restoreAll = (s: State): State => ({ ...s, dismissed: [] });

// Saved titles still missing their TMDB details (genres, people, keywords, runtime).
export const needsDetails = (s: State): string[] =>
  [...s.watched, ...s.watchlist].filter((t) => !t.enrichedAt).map(keyOf);

// Copies fresh TMDB details into saved titles, keeping everything the owner chose. Keys in `done`
// that have no details (TMDB no longer knows them) are marked too, so they aren't asked again.
export function applyDetails(s: State, details: Title[], done: string[], today: string): State {
  const byKey = new Map(details.map((d) => [keyOf(d), d]));
  const marked = new Set(done);
  const fill = (t: Title): Title => {
    const key = keyOf(t);
    if (!marked.has(key)) return t;
    const d = byKey.get(key);
    if (!d) return { ...t, enrichedAt: today };
    const { trailerYoutubeId: _t, why: _w, ...fresh } = d;
    return {
      ...t,
      ...fresh,
      watchedSeasons: t.watchedSeasons,
      reaction: t.reaction,
      watchedAt: t.watchedAt,
      addedAt: t.addedAt,
      enrichedAt: today,
    };
  };
  const strip = (t: Title): Title => JSON.parse(JSON.stringify(t)); // drops undefined fields
  return { ...s, watched: s.watched.map((t) => strip(fill(t))), watchlist: s.watchlist.map((t) => strip(fill(t))) };
}
