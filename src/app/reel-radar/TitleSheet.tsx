"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  addToWatchlist,
  dismiss,
  findTitle,
  markWatched,
  removeFromWatchlist,
  restore,
  setReaction,
  setSeasons,
  setWatchedDate,
  statusOf,
  unwatch,
} from "@/lib/reel-radar/library";
import { genreName, languageName } from "@/lib/reel-radar/genres";
import { Reaction, Title, keyOf } from "@/types/title";
import { Icon } from "./Icon";
import { Poster } from "./Poster";
import { runtimeLabel, useMovies } from "./movies";


export const REACTIONS: { id: Reaction; label: string; on: string }[] = [
  { id: "dislike", label: "Didn't like", on: "bg-bf-late text-bf-ontag border-bf-late" },
  { id: "like", label: "Liked", on: "bg-bf-water-ink text-bf-ontag border-bf-water-ink" },
  { id: "love", label: "Loved", on: "bg-gold text-bf-ontag border-gold" },
];

function ReactionButtons({ value, onPick }: { value?: Reaction; onPick: (r: Reaction) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {REACTIONS.map((r) => (
        <button
          key={r.id}
          onClick={() => onPick(r.id)}
          aria-pressed={value === r.id}
          className={`flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-xl border text-[13px] font-extrabold ${
            value === r.id ? r.on : "border-bf-line bg-bf-s1 text-bf-ink"
          }`}
        >
          <Icon name={r.id} size={22} filled={r.id === "love" && value === r.id} />
          {r.label}
        </button>
      ))}
    </div>
  );
}

const chip = "inline-flex min-h-[32px] items-center rounded-full border border-bf-line px-3 text-xs font-bold text-bf-ink hover:border-gold";

export function TitleSheet({ title, onClose }: { title: Title; onClose: () => void }) {
  const { state, change, today, open } = useMovies();
  const key = keyOf(title);
  const [details, setDetails] = useState<Title | null>(null);
  const [similar, setSimilar] = useState<Title[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [date, setDate] = useState("");
  const [trailer, setTrailer] = useState(false);

  useEffect(() => {
    setDetails(null);
    setSimilar(null);
    setAsking(false);
    setTrailer(false);
    let live = true;
    fetch(`/api/title?type=${title.mediaType}&id=${title.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && d?.id && setDetails(d))
      .catch(() => {});
    fetch(`/api/similar?type=${title.mediaType}&id=${title.id}&limit=8`)
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .then((d) => live && setSimilar(d.results ?? []))
      .catch(() => live && setSimilar([]));
    return () => {
      live = false;
    };
  }, [title.mediaType, title.id]);

  const saved = findTitle(state, key);
  const status = statusOf(state, key);
  const t: Title = { ...title, ...details, ...saved, match: title.match, why: title.why };
  const meta = [t.year, runtimeLabel(t), languageName(t.originalLanguage)].filter(Boolean).join(" · ");
  const genres = (t.genreNames?.length ? t.genreNames : t.genres.map(genreName).filter(Boolean)).join(" · ");
  const fresh = { ...title, ...details };

  const log = (r?: Reaction) => {
    change((s, day) => {
      let next = markWatched(s, fresh, day, r);
      if (date && date !== day) next = setWatchedDate(next, key, date);
      return next;
    });
    setAsking(false);
  };
  const react = (r: Reaction) => change((s) => setReaction(s, key, saved?.reaction === r ? null : r));
  const seasons = t.watchedSeasons ?? [];
  const toggleSeason = (n: number) =>
    change((s, day) => setSeasons(s, fresh, seasons.includes(n) ? seasons.filter((x) => x !== n) : [...seasons, n], day));

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <div className="flex gap-4">
        <Poster t={t} sizes="120px" className="aspect-[2/3] w-[104px] shrink-0 rounded-xl lg:w-[120px]" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-2xl font-black leading-tight">{t.title}</h2>
            <button onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-bf-muted hover:text-bf-ink">
              <Icon name="close" />
            </button>
          </div>
          {meta && <span className="font-bfm text-xs text-bf-muted">{meta}</span>}
          {genres && <span className="text-[13px] text-bf-ink/80">{genres}</span>}
          {!!t.creators?.length && (
            <span className="text-[13px] text-bf-ink/80">
              {t.mediaType === "movie" ? "Directed by " : "Created by "}
              {t.creators.slice(0, 2).map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  <Link href={`/reel-radar/person/${p.id}`} onClick={onClose} className="font-bold text-gold">
                    {p.name}
                  </Link>
                </span>
              ))}
            </span>
          )}
          {t.match !== undefined && (
            <span className="font-bfm text-[11px] font-bold uppercase text-gold">
              {t.match}% match{t.why ? ` · ${t.why}` : ""}
            </span>
          )}
        </div>
      </div>

      {status !== "watched" && (
        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => setTrailer((x) => !x)} disabled={!details?.trailerYoutubeId} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-bf-s2 text-[13px] font-extrabold disabled:opacity-40">
            <Icon name="play" size={14} filled /> Trailer
          </button>
          {status === "dismissed" ? (
            <button onClick={() => change((s) => restore(s, key))} className="col-span-2 min-h-[44px] rounded-lg bg-bf-s2 text-[13px] font-extrabold">
              Restore from Not interested
            </button>
          ) : (
            <>
              <button
                onClick={() => change((s, day) => (status === "watchlist" ? removeFromWatchlist(s, key) : addToWatchlist(s, fresh, day)))}
                aria-pressed={status === "watchlist"}
                className={`min-h-[44px] rounded-lg text-[13px] font-extrabold ${status === "watchlist" ? "bg-bf-water-ink text-bf-ontag" : "bg-bf-s2"}`}
              >
                {status === "watchlist" ? "On watchlist" : "+ Watchlist"}
              </button>
              <button onClick={() => change((s) => dismiss(s, fresh))} className="min-h-[44px] rounded-lg bg-bf-s2 text-[13px] font-bold text-bf-muted">
                Not interested
              </button>
            </>
          )}
        </div>
      )}
      {status === "watched" && details?.trailerYoutubeId && (
        <button onClick={() => setTrailer((x) => !x)} className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-bf-s2 text-[13px] font-extrabold">
          <Icon name="play" size={14} filled /> Trailer
        </button>
      )}
      {trailer && details?.trailerYoutubeId && (
        <div className="aspect-video overflow-hidden rounded-xl bg-black">
          <iframe
            className="h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${details.trailerYoutubeId}?autoplay=1`}
            title={`${t.title} trailer`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      <p className="text-sm leading-relaxed text-bf-ink/85">{t.overview}</p>

      {!!t.cast?.length && (
        <div className="flex flex-wrap gap-1.5">
          {t.cast.slice(0, 6).map((p) => (
            <Link key={p.id} href={`/reel-radar/person/${p.id}`} onClick={onClose} className={chip}>
              {p.name}
            </Link>
          ))}
        </div>
      )}

      {t.mediaType === "tv" && !!t.numberOfSeasons && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-black">Seasons watched</span>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: t.numberOfSeasons }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                onClick={() => toggleSeason(n)}
                aria-pressed={seasons.includes(n)}
                className={`min-h-[36px] min-w-[44px] rounded-full px-3 text-[13px] font-bold ${seasons.includes(n) ? "bg-gold text-bf-ontag" : "bg-bf-s2"}`}
              >
                S{n}
              </button>
            ))}
          </div>
        </div>
      )}

      {status === "watched" ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-bf-s2 p-4">
          <span className="text-base font-black">{saved?.reaction ? "Your reaction" : "How was it?"}</span>
          <ReactionButtons value={saved?.reaction} onPick={react} />
          <label className="flex items-center justify-between gap-3 font-bfm text-[11px] uppercase text-bf-muted">
            Watched on
            <input
              type="date"
              value={saved?.watchedAt ?? ""}
              max={today}
              onChange={(e) => change((s) => setWatchedDate(s, key, e.target.value || null))}
              className="rounded-lg border border-bf-line bg-bf-s1 px-2 py-1.5 text-[13px] text-bf-ink"
            />
          </label>
          <button onClick={() => change((s) => unwatch(s, key))} className="self-start text-xs font-bold text-bf-muted underline">
            Remove from watched
          </button>
        </div>
      ) : asking ? (
        <div className="flex flex-col gap-3 rounded-2xl bg-bf-s2 p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-base font-black">How was it?</span>
            <button onClick={() => log()} className="min-h-[32px] text-xs font-bold text-bf-muted">
              Skip
            </button>
          </div>
          <ReactionButtons onPick={(r) => log(r)} />
          <label className="flex items-center justify-between gap-3 font-bfm text-[11px] uppercase text-bf-muted">
            Watched on
            <input
              type="date"
              value={date || today}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg border border-bf-line bg-bf-s1 px-2 py-1.5 text-[13px] text-bf-ink"
            />
          </label>
        </div>
      ) : (
        <button onClick={() => setAsking(true)} className="min-h-[52px] rounded-2xl bg-gold text-base font-black text-bf-ontag">
          Watched
        </button>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-sm font-black">More like this</span>
        {similar === null ? (
          <span className="text-xs text-bf-muted">Loading…</span>
        ) : similar.length === 0 ? (
          <span className="text-xs text-bf-muted">Nothing similar found.</span>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {similar.slice(0, 8).map((s) => (
              <button key={keyOf(s)} onClick={() => open(s)} className="flex flex-col gap-1 text-left">
                <Poster t={s} sizes="90px" className="aspect-[2/3] w-full rounded-lg" />
                <span className="truncate text-[11px] font-bold">{s.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
