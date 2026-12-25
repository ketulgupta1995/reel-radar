"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { statusOf } from "@/lib/reel-radar/library";
import { Title, keyOf } from "@/types/title";
import { Icon } from "../Icon";
import { Poster } from "../Poster";
import { chipClass } from "../ui";
import { useMovies } from "../movies";

// Find: search (titles and people), else a browsable feed. Titles already watched or dismissed are
// hidden; tapping a poster opens its sheet.

type Feed = "popular" | "new" | "top";
type Person = { id: number; name: string; department: string };
type Genre = { id: number; name: string };

const FEEDS: [Feed, string][] = [["popular", "Popular"], ["new", "New releases"], ["top", "Top rated"]];

export default function Find() {
  const { state, open } = useMovies();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [feed, setFeed] = useState<Feed>("popular");
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [genre, setGenre] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Title[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [genres, setGenres] = useState<{ movie: Genre[]; tv: Genre[] }>({ movie: [], tv: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // ?q= opens a search (old /search links redirect here).
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("q");
    if (initial) {
      setQ(initial);
      setQuery(initial);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [q]);

  const type = on.movie === on.tv ? "all" : on.movie ? "movie" : "tv";
  const region = on.in === on.global ? "all" : on.in ? "in" : "global";

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(false);
    const url = query
      ? `/api/search?query=${encodeURIComponent(query)}&people=1`
      : `/api/discover?type=${type}&region=${region}&sort=${feed}&page=${page}${genre ? `&genre=${genre}` : ""}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (!live) return;
        const got: Title[] = d.results ?? [];
        setItems((prev) => {
          if (query || page === 1) return got;
          const have = new Set(prev.map(keyOf));
          return [...prev, ...got.filter((t) => !have.has(keyOf(t)))];
        });
        setPeople(query ? d.people ?? [] : []);
        if (d.genres) setGenres(d.genres);
      })
      .catch(() => live && setError(true))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [query, feed, type, region, genre, page]);

  const visible = items.filter((t) => {
    const s = statusOf(state, keyOf(t));
    return s !== "watched" && s !== "dismissed";
  });
  const hidden = state.watched.length + state.dismissed.length;
  const genreList = type === "tv" ? genres.tv : genres.movie;
  const toggle = (k: string) => {
    setOn((o) => ({ ...o, [k]: !o[k] }));
    setPage(1);
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-3 lg:px-8 lg:pt-7">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:gap-6">
        <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Find</h1>
        <label className="flex min-h-[48px] flex-1 items-center gap-2.5 rounded-xl border border-bf-line/60 bg-bf-s1 px-3.5 lg:max-w-lg">
          <Icon name="search" size={18} className="text-bf-muted" />
          <span className="sr-only">Search</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Titles, actors, directors"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-bf-ink outline-none placeholder:text-bf-muted"
          />
        </label>
      </div>

      {!query && (
        <>
          <div role="group" aria-label="Feed" className="flex rounded-xl bg-bf-s1 p-[3px] lg:self-start">
            {FEEDS.map(([v, l]) => (
              <button key={v} onClick={() => (setFeed(v), setPage(1))} aria-pressed={feed === v} className={`min-h-[40px] flex-1 whitespace-nowrap rounded-[9px] px-3 text-[13px] font-extrabold lg:px-4 ${feed === v ? "bg-gold text-bf-ontag" : "text-bf-ink/75"}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
            {[["movie", "Movies"], ["tv", "Series"], ["in", "Indian"], ["global", "Global"]].map(([k, l]) => (
              <button key={k} onClick={() => toggle(k)} aria-pressed={!!on[k]} className={chipClass(!!on[k])}>
                {l}
              </button>
            ))}
            <select
              aria-label="Genre"
              value={genre}
              onChange={(e) => (setGenre(e.target.value), setPage(1))}
              className="min-h-[36px] shrink-0 rounded-full border border-bf-line bg-bf-bg px-3 text-[13px] font-bold text-bf-ink"
            >
              <option value="">Any genre</option>
              {genreList.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          {hidden > 0 && <span className="font-bfm text-[11px] text-bf-muted">HIDING {hidden} YOU&apos;VE WATCHED OR DISMISSED</span>}
        </>
      )}

      {query && people.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-black">People</span>
          <div className="flex flex-wrap gap-1.5">
            {people.map((p) => (
              <Link key={p.id} href={`/reel-radar/person/${p.id}`} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-bf-line px-3 text-[13px] font-bold hover:border-gold">
                {p.name}
                {p.department && <span className="font-normal text-bf-muted">{p.department}</span>}
              </Link>
            ))}
          </div>
        </div>
      )}

      {error ? (
        <p className="py-10 text-center text-sm text-bf-muted">Couldn&apos;t load titles. Try again in a moment.</p>
      ) : !loading && visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-bf-muted">{query ? `Nothing found for “${query}”.` : "Nothing new here."}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-4 lg:gap-y-5">
          {visible.map((t) => {
            const listed = statusOf(state, keyOf(t)) === "watchlist";
            return (
              <li key={keyOf(t)}>
                <button onClick={() => open(t)} className="flex w-full flex-col gap-1 text-left">
                  <Poster t={t} sizes="(min-width: 1024px) 180px, 33vw" className={`aspect-[2/3] w-full rounded-xl ${listed ? "ring-2 ring-bf-water-ink" : ""}`} />
                  <span className="truncate text-xs font-bold lg:text-sm">{t.title}</span>
                  <span className="font-bfm text-[11px] text-bf-muted">
                    {[t.year, t.mediaType === "tv" ? "Series" : "Movie", listed ? "Watchlist" : null].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {loading && <p className="py-4 text-center text-sm text-bf-muted">Loading…</p>}
      {!query && !loading && !error && items.length > 0 && (
        <button onClick={() => setPage((p) => p + 1)} className="min-h-[44px] rounded-xl bg-bf-s1 text-sm font-bold">
          Load more
        </button>
      )}
    </main>
  );
}
