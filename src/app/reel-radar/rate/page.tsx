"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { setReaction } from "@/lib/reel-radar/library";
import { genreName } from "@/lib/reel-radar/genres";
import { matchesRegion } from "@/lib/reel-radar/taste";
import { Reaction, Title, keyOf } from "@/types/title";
import { Icon } from "../Icon";
import { Poster } from "../Poster";
import { chipClass } from "../ui";
import { useMovies } from "../movies";

// Rate your history: a poster grid of watched titles. Each tap moves a title to the next
// reaction: loved, liked, didn't like, none. Blank counts as a mild like.

const NEXT: Record<Reaction | "none", Reaction | null> = { none: "love", love: "like", like: "dislike", dislike: null };
const LOOK: Record<Reaction, { ring: string; badge: string; name: string }> = {
  love: { ring: "ring-gold", badge: "bg-gold", name: "loved" },
  like: { ring: "ring-bf-water-ink", badge: "bg-bf-water-ink", name: "liked" },
  dislike: { ring: "ring-bf-late", badge: "bg-bf-late", name: "didn't like" },
};
const DECADES: [string, string][] = [["all", "Any year"], ["2020", "2020s"], ["2010", "2010s"], ["2000", "2000s"], ["old", "Earlier"]];
const PAGE = 60;

const inDecade = (t: Title, d: string) =>
  d === "all" || (d === "old" ? (t.year ?? 0) < 2000 : !!t.year && t.year >= Number(d) && t.year < Number(d) + 10);

export default function Rate() {
  const { state, change } = useMovies();
  const [unrated, setUnrated] = useState(false);
  const [decade, setDecade] = useState("all");
  const [genre, setGenre] = useState("");
  const [region, setRegion] = useState<"all" | "in" | "global">("all");
  const [shown, setShown] = useState(PAGE);
  // Titles tapped on this visit stay on screen even with "Unrated only" on.
  const [touched, setTouched] = useState<Set<string>>(new Set());

  const genres = useMemo(() => {
    const ids = new Set(state.watched.flatMap((t) => t.genres));
    return [...ids].map((id) => ({ id, name: genreName(id) })).filter((g): g is { id: number; name: string } => !!g.name).sort((a, b) => a.name.localeCompare(b.name));
  }, [state.watched]);

  const list = [...state.watched]
    .reverse()
    .filter(
      (t) =>
        (!unrated || !t.reaction || touched.has(keyOf(t))) &&
        inDecade(t, decade) &&
        (!genre || t.genres.includes(Number(genre))) &&
        matchesRegion(t, region)
    );
  const rated = state.watched.filter((t) => t.reaction).length;
  const total = state.watched.length;

  const cycle = (t: Title) => {
    const key = keyOf(t);
    setTouched((s) => new Set(s).add(key));
    change((s) => setReaction(s, key, NEXT[s.watched.find((x) => keyOf(x) === key)?.reaction ?? "none"]));
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-3 px-4 pt-3 lg:px-8 lg:pt-7">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[28px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-[40px]">Rate your history</h1>
          <span className="text-[13px] leading-snug text-bf-ink/80 lg:text-sm">
            Tap the ones you feel strongly about: loved, then liked, then didn&apos;t like, then clear. Blank counts as a mild like.
          </span>
        </div>
        <Link href="/reel-radar" className="hidden min-h-[48px] shrink-0 items-center rounded-xl bg-gold px-6 text-[15px] font-black text-bf-ontag lg:flex">
          Done for now
        </Link>
      </div>
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-bf-s2 lg:max-w-xs">
          <div className="h-full rounded-full bg-gold" style={{ width: `${total ? Math.round((rated / total) * 100) : 0}%` }} />
        </div>
        <span className="font-bfm text-[11px] font-bold text-gold">
          {rated} OF {total} RATED
        </span>
      </div>

      <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
        <button onClick={() => setUnrated((u) => !u)} aria-pressed={unrated} className={chipClass(unrated)}>
          Unrated only
        </button>
        {DECADES.map(([v, l]) => (
          <button key={v} onClick={() => setDecade(v)} aria-pressed={decade === v} className={chipClass(decade === v)}>
            {l}
          </button>
        ))}
        <select aria-label="Genre" value={genre} onChange={(e) => setGenre(e.target.value)} className="min-h-[36px] shrink-0 rounded-full border border-bf-line bg-bf-bg px-3 text-[13px] font-bold text-bf-ink">
          <option value="">Any genre</option>
          {genres.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        {([["in", "Indian"], ["global", "Global"]] as const).map(([v, l]) => (
          <button key={v} onClick={() => setRegion((r) => (r === v ? "all" : v))} aria-pressed={region === v} className={chipClass(region === v)}>
            {l}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-bf-muted">{total ? "Nothing matches these filters." : "Titles you've watched will show up here."}</p>
      ) : (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-9 lg:gap-3">
          {list.slice(0, shown).map((t) => {
            const look = t.reaction ? LOOK[t.reaction] : null;
            return (
              <li key={keyOf(t)}>
                <button
                  onClick={() => cycle(t)}
                  aria-label={`${t.title}, ${look ? look.name : "no reaction"}`}
                  className={`relative block w-full rounded-xl ${look ? `ring-[3px] ${look.ring}` : ""} ${t.reaction === "dislike" ? "opacity-60" : ""}`}
                >
                  <Poster t={t} sizes="(min-width: 1024px) 130px, 25vw" className="aspect-[2/3] w-full rounded-xl" />
                  {look && t.reaction && (
                    <span className={`absolute right-1.5 top-1.5 flex h-[26px] w-[26px] items-center justify-center rounded-full text-bf-ontag ${look.badge}`}>
                      <Icon name={t.reaction} size={15} filled={t.reaction === "love"} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > shown && (
        <button onClick={() => setShown((n) => n + PAGE)} className="min-h-[44px] rounded-xl bg-bf-s1 text-sm font-bold">
          Show more ({list.length - shown} left)
        </button>
      )}
      <Link href="/reel-radar" className="mt-2 flex min-h-[52px] items-center justify-center rounded-2xl bg-gold text-base font-black text-bf-ontag lg:hidden">
        Done for now
      </Link>
    </main>
  );
}
