"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { findTitle, statusOf } from "@/lib/reel-radar/library";
import { Title, keyOf } from "@/types/title";
import { Icon } from "../../Icon";
import { Poster } from "../../Poster";
import { useMovies } from "../../movies";

// An actor's or director's titles, most popular first, marked with what the owner has done.
export default function Person() {
  const { id } = useParams<{ id: string }>();
  const { state, open } = useMovies();
  const [data, setData] = useState<{ name: string; titles: Title[] } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/person/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => live && setData({ name: d.name, titles: d.titles ?? [] }))
      .catch(() => live && setError(true));
    return () => {
      live = false;
    };
  }, [id]);

  const seen = data ? data.titles.filter((t) => statusOf(state, keyOf(t)) === "watched").length : 0;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-3 lg:px-8 lg:pt-7">
      <Link href="/reel-radar/find" className="flex min-h-[36px] items-center gap-1 self-start text-sm font-bold text-gold">
        <Icon name="back" size={16} /> Find
      </Link>
      {error ? (
        <p className="py-10 text-center text-sm text-bf-muted">Couldn&apos;t load this person. Try again in a moment.</p>
      ) : !data ? (
        <p className="py-10 text-center text-sm text-bf-muted">Loading…</p>
      ) : (
        <>
          <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">{data.name}</h1>
          <span className="font-bfm text-[11px] text-bf-muted">
            {data.titles.length} TITLES · YOU&apos;VE SEEN {seen}
          </span>
          <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-4 lg:gap-y-5">
            {data.titles.map((t) => {
              const status = statusOf(state, keyOf(t));
              const reaction = findTitle(state, keyOf(t))?.reaction;
              const label =
                status === "watched" ? (reaction === "love" ? "Loved" : reaction === "like" ? "Liked" : reaction === "dislike" ? "Didn't like" : "Watched") : status === "watchlist" ? "Watchlist" : status === "dismissed" ? "Not interested" : null;
              return (
                <li key={keyOf(t)}>
                  <button onClick={() => open(t)} className="flex w-full flex-col gap-1 text-left">
                    <Poster t={t} sizes="(min-width: 1024px) 180px, 33vw" className={`aspect-[2/3] w-full rounded-xl ${status === "watched" || status === "dismissed" ? "opacity-60" : ""}`} />
                    <span className="truncate text-xs font-bold lg:text-sm">{t.title}</span>
                    <span className="font-bfm text-[11px] text-bf-muted">{[t.year, label].filter(Boolean).join(" · ")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}
