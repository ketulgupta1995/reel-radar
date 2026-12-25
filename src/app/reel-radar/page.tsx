"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { genreName } from "@/lib/reel-radar/genres";
import { statusOf } from "@/lib/reel-radar/library";
import { Filters, MOODS, MoodId, NO_FILTERS, buildProfile, passes, pickSeeds, reasonFor, scoreTitle, shuffled } from "@/lib/reel-radar/taste";
import { loadLastPicks, saveLastPicks } from "@/lib/reel-radar/storage";
import { Title, keyOf } from "@/types/title";
import { Icon } from "./Icon";
import { Poster } from "./Poster";
import { Segment, chipClass } from "./ui";
import { runtimeLabel, useMovies } from "./movies";

// Tonight: three picks at a time, from TMDB (seeded by what the owner loved) and the watchlist.

const PER_PAGE = 3;
const WATCHLIST_BOOST = 5; // match points: a title the owner chose to save gets a nudge

type Pick = Title & { onList?: boolean };

const FORMATS: [Filters["format"], string][] = [["both", "Both"], ["movie", "Movies"], ["tv", "Series"]];
const REGIONS: [Filters["region"], string][] = [["all", "All"], ["in", "Indian"], ["global", "Global"]];
const TIMES: [Filters["time"], string][] = [["any", "Any length"], ["short", "Under 2 h"], ["long", "Long film"], ["episodes", "Episodes"]];

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const dayLabel = (d: string) => {
  const date = new Date(d + "T00:00:00");
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
};

export default function Tonight() {
  const { state, ready, today, open } = useMovies();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [round, setRound] = useState(1);
  const [page, setPage] = useState(0);
  const [server, setServer] = useState<Pick[] | null>(null);
  const [last, setLast] = useState<Pick[] | null>(null); // the last visit's picks, shown until this one's arrive
  const [error, setError] = useState(false);
  const seen = useRef(new Set<string>());

  const profile = useMemo(() => buildProfile(state.watched), [state.watched]);
  const set = (change: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...change }));
    setRound(1);
    setPage(0);
    seen.current = new Set();
  };

  useEffect(() => setLast(loadLastPicks()), []);
  const start = round === 1 && (Object.keys(NO_FILTERS) as (keyof Filters)[]).every((k) => filters[k] === NO_FILTERS[k]);
  const found = server ?? (start ? last : null);

  // TMDB picks: refetched when the filters change or Shuffle runs past the end of a list.
  useEffect(() => {
    if (!ready || filters.mood === "comfort") return;
    let live = true;
    setServer(null);
    setError(false);
    const s = state;
    const keep = start && !seen.current.size; // a full first list, not one with shuffled titles left out
    const exclude = [...s.watched.map(keyOf), ...s.watchlist.map(keyOf), ...s.dismissed, ...seen.current];
    fetch("/api/tonight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seeds: pickSeeds(s.watched, round, filters), profile, filters, exclude }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        if (!live) return;
        const picks: Pick[] = d.picks ?? [];
        setServer(picks);
        setPage(0); // titles shuffled past while waiting are left out of the new list
        if (!keep) return;
        setLast(picks);
        saveLastPicks(picks);
      })
      .catch(() => live && (setError(true), setServer(start && last ? last : [])));
    return () => {
      live = false;
    };
    // The library changes as titles are logged; that shouldn't refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, filters, round]);

  const picks: Pick[] = useMemo(() => {
    if (filters.mood === "comfort") {
      const loved = state.watched.filter((t) => t.reaction === "love" && passes(t, { ...filters, mood: "any" }));
      return shuffled(loved, round).map((t) => ({ ...t, why: "You loved it", match: undefined }));
    }
    const fromList: Pick[] = state.watchlist
      .filter((t) => passes(t, filters))
      .map((t) => {
        const sc = scoreTitle(t, profile);
        return { ...t, match: sc.match, why: reasonFor(sc, [], genreName), onList: true };
      });
    const all = [...(found ?? []).filter((t) => statusOf(state, keyOf(t)) !== "watchlist"), ...fromList].filter((t) => !seen.current.has(keyOf(t)));
    const rank = (t: Pick) => (t.match ?? 0) + (t.onList ? WATCHLIST_BOOST : 0);
    return all
      .sort((a, b) => rank(b) - rank(a))
      .filter((t) => {
        const st = statusOf(state, keyOf(t));
        return st !== "watched" && st !== "dismissed";
      });
  }, [filters, round, found, state, profile]);

  const shown = picks.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const loading = filters.mood !== "comfort" && found === null;

  const shuffle = () => {
    shown.forEach((t) => seen.current.add(keyOf(t)));
    if ((page + 1) * PER_PAGE < picks.length) setPage(page + 1);
    else {
      setPage(0);
      setRound((r) => r + 1);
    }
  };

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-3 px-4 pt-3 lg:px-8 lg:pt-7">
      <div className="flex flex-col gap-1">
        <span className="font-bfm text-[11px] font-bold tracking-[0.08em] text-bf-muted">{today ? dayLabel(today) : " "}</span>
        <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Tonight</h1>
      </div>

      <div className="flex flex-wrap gap-2">
        <Segment label="Format" options={FORMATS} value={filters.format} onPick={(format) => set({ format })} />
        <Segment label="Region" options={REGIONS} value={filters.region} onPick={(region) => set({ region })} />
      </div>
      <div role="group" aria-label="Mood" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
        {MOODS.map((m) => (
          <button key={m.id} onClick={() => set({ mood: m.id as MoodId })} aria-pressed={filters.mood === m.id} className={chipClass(filters.mood === m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Time I have" className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
        <Icon name="clock" size={15} className="text-bf-muted" />
        {TIMES.map(([v, l]) => (
          <button
            key={v}
            onClick={() => set({ time: v })}
            aria-pressed={filters.time === v}
            className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-bold ${filters.time === v ? "border-gold bg-bf-s2 text-bf-ink" : "border-bf-line text-bf-ink/75"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-bf-muted">Finding picks…</p>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-bf-muted">
          {error ? "Couldn't reach TMDB. Try again in a moment." : filters.mood === "comfort" ? "Love a few titles first, and they'll show up here." : "No picks match these filters."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5 lg:grid lg:grid-cols-3 lg:gap-5">
          {shown.map((t) => (
            <li key={keyOf(t)}>
              <button onClick={() => open(t)} className="flex w-full gap-3 rounded-2xl bg-bf-s1 p-2.5 text-left lg:flex-col lg:bg-transparent lg:p-0">
                <Poster t={t} sizes="(min-width: 1024px) 260px, 84px" className="aspect-[2/3] w-[84px] shrink-0 rounded-xl lg:w-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
                  <div className="flex items-center justify-between gap-2">
                    {t.match !== undefined && <span className="font-bfm text-[11px] font-bold text-gold">{t.match}% MATCH</span>}
                    {t.onList && <span className="rounded-md bg-bf-water-ink px-1.5 py-0.5 text-[11px] font-extrabold text-bf-ontag">WATCHLIST</span>}
                  </div>
                  <span className="text-lg font-extrabold leading-tight lg:text-xl">{t.title}</span>
                  <span className="font-bfm text-[11px] text-bf-muted">
                    {[t.mediaType === "tv" ? "Series" : null, t.year, runtimeLabel(t), t.genreNames?.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
                  </span>
                  {t.why && (
                    <span className="mt-0.5 flex items-start gap-1.5 text-[13px] leading-snug text-bf-ink/85">
                      <Icon name="love" size={14} filled className="mt-0.5 text-gold" />
                      {t.why}
                    </span>
                  )}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        onClick={shuffle}
        disabled={loading}
        className="mt-1 flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-gold text-base font-black text-bf-ontag disabled:opacity-50 lg:self-start lg:px-6"
      >
        <Icon name="shuffle" size={18} /> Shuffle 3 more
      </button>
    </main>
  );
}
