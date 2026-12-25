"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { exportData, importData, reset } from "@/lib/reel-radar/storage";
import { restore, restoreAll } from "@/lib/reel-radar/library";
import { genreName } from "@/lib/reel-radar/genres";
import { buildProfile, matchesFormat, matchesRegion, reasonFor, scoreTitle } from "@/lib/reel-radar/taste";
import { Title, keyOf } from "@/types/title";
import { Icon } from "../Icon";
import { Poster } from "../Poster";
import { chipClass } from "../ui";
import { monthOf, runtimeLabel, shortDate, useMovies } from "../movies";

// Library: the watchlist, what's been watched, and what was dismissed.

type Tab = "watchlist" | "watched" | "dismissed";
const SORTS: Record<Tab, [string, string][]> = {
  watchlist: [["best", "Best match"], ["recent", "Recently added"], ["short", "Shortest"]],
  watched: [["recent", "Recently watched"], ["loved", "Loved first"], ["az", "A–Z"]],
  dismissed: [["recent", "Recent"], ["az", "A–Z"]],
};
const REACTION_ORDER = { love: 0, like: 1, none: 2, dislike: 3 };
const TAGS = { love: ["LOVED", "text-gold"], like: ["LIKED", "text-bf-water-ink"], dislike: ["NOPE", "text-bf-late"], none: ["—", "text-bf-muted"] } as const;

// Total minutes to watch it: a film's runtime, a series' episodes times their length.
const length = (t: Title) => (t.mediaType === "tv" ? (t.runtime && t.episodes ? t.runtime * t.episodes : 0) : t.runtime ?? 0);
const az = (a: Title, b: Title) => a.title.localeCompare(b.title);
// Newest first by date; titles with no date keep their list order (newest first) after those with one.
const byDate = (list: Title[], field: "watchedAt" | "addedAt") =>
  list
    .map((t, i) => ({ t, i }))
    .sort((a, b) => (b.t[field] ?? "").localeCompare(a.t[field] ?? "") || b.i - a.i)
    .map((x) => x.t);

export default function Library() {
  const { state, change, open } = useMovies();
  const [tab, setTab] = useState<Tab>("watchlist");
  const [sort, setSort] = useState<Record<Tab, string>>({ watchlist: "best", watched: "recent", dismissed: "recent" });
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState("");
  const [dismissedTitles, setDismissedTitles] = useState<Record<string, Title>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  // ?tab=watched|dismissed (old /watched and /dismissed links redirect here).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "watched" || t === "dismissed") setTab(t);
  }, []);

  // Dismissed titles are stored as keys only; load their details when the tab opens.
  const missing = state.dismissed.filter((k) => !dismissedTitles[k]);
  const missingKey = missing.join(",");
  useEffect(() => {
    if (tab !== "dismissed" || !missingKey) return;
    let live = true;
    const keys = missingKey.split(",");
    const batches = Array.from({ length: Math.ceil(keys.length / 40) }, (_, i) => keys.slice(i * 40, i * 40 + 40));
    Promise.all(
      batches.map((b) =>
        fetch("/api/titles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: b }) })
          .then((r) => (r.ok ? r.json() : { titles: [] }))
          .catch(() => ({ titles: [] }))
      )
    ).then((res) => {
      if (!live) return;
      const got: Record<string, Title> = {};
      res.forEach((r) => (r.titles ?? []).forEach((t: Title) => (got[keyOf(t)] = t)));
      keys.forEach((k) => (got[k] ??= { id: Number(k.split(":")[1]), mediaType: k.startsWith("tv") ? "tv" : "movie", title: k, year: null, posterPath: null, overview: "", genres: [], rating: 0, popularity: 0 }));
      setDismissedTitles((d) => ({ ...d, ...got }));
    });
    return () => {
      live = false;
    };
  }, [tab, missingKey]);

  const profile = useMemo(() => buildProfile(state.watched), [state.watched]);
  const format = on.movie === on.tv ? "both" : on.movie ? "movie" : "tv";
  const region = on.in === on.global ? "all" : on.in ? "in" : "global";
  const fits = (t: Title) => matchesFormat(t, format) && matchesRegion(t, region);

  const rows = useMemo(() => {
    const s = sort[tab];
    if (tab === "watchlist") {
      const list = state.watchlist.filter(fits).map((t) => {
        const sc = scoreTitle(t, profile);
        return { ...t, match: sc.match, why: reasonFor(sc, [], genreName) };
      });
      if (s === "recent") return byDate(list, "addedAt");
      if (s === "short") return [...list].sort((a, b) => (length(a) || Infinity) - (length(b) || Infinity) || az(a, b));
      return [...list].sort((a, b) => b.match - a.match || az(a, b));
    }
    if (tab === "watched") {
      const list = state.watched.filter(fits);
      if (s === "az") return [...list].sort(az);
      const recent = byDate(list, "watchedAt");
      if (s === "loved") return recent.map((t, i) => ({ t, i })).sort((a, b) => REACTION_ORDER[a.t.reaction ?? "none"] - REACTION_ORDER[b.t.reaction ?? "none"] || a.i - b.i).map((x) => x.t);
      return recent;
    }
    const list = [...state.dismissed].reverse().map((k) => dismissedTitles[k]).filter((t): t is Title => !!t && fits(t));
    return s === "az" ? [...list].sort(az) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, sort, state, profile, dismissedTitles, format, region]);

  const counts = { watchlist: state.watchlist.length, watched: state.watched.length, dismissed: state.dismissed.length };
  const toggle = (k: string) => setOn((o) => ({ ...o, [k]: !o[k] }));
  const reload = () => change((s) => s);

  return (
    <main className="relative mx-auto flex max-w-5xl flex-col gap-3 px-4 pt-3 lg:px-8 lg:pt-7">
      <div className="flex items-end justify-between">
        <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Library</h1>
        <button onClick={() => setMenu((m) => !m)} aria-label="Backup and reset" aria-expanded={menu} className="flex h-11 w-11 items-center justify-center rounded-xl bg-bf-s1">
          <Icon name="more" />
        </button>
      </div>
      {menu && (
        <div role="menu" className="absolute right-4 top-[72px] z-30 flex w-56 flex-col rounded-2xl border border-bf-line bg-bf-s2 p-1.5 shadow-2xl lg:right-8 lg:top-24">
          <button role="menuitem" onClick={() => (exportData(), setMenu(false))} className="min-h-[44px] rounded-xl px-3 text-left text-sm font-bold hover:bg-bf-s1">
            Export backup
          </button>
          <button role="menuitem" onClick={() => fileRef.current?.click()} className="min-h-[44px] rounded-xl px-3 text-left text-sm font-bold hover:bg-bf-s1">
            Import backup
          </button>
          <Link role="menuitem" href="/reel-radar/rate" className="flex min-h-[44px] items-center rounded-xl px-3 text-sm font-bold hover:bg-bf-s1">
            Rate your history
          </Link>
          <div className="my-1 h-px bg-bf-line" />
          <button role="menuitem" onClick={() => (setConfirmReset(true), setMenu(false))} className="min-h-[44px] rounded-xl px-3 text-left text-sm font-extrabold text-bf-late hover:bg-bf-s1">
            Reset all…
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        aria-label="Backup file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setMenu(false);
          importData(
            f,
            (s) => {
              reload();
              setMessage(`Imported. ${s.watched.length} watched, ${s.watchlist.length} on the watchlist.`);
            },
            (msg) => setMessage(msg)
          );
          e.target.value = "";
        }}
      />
      {confirmReset && (
        <div role="alertdialog" aria-label="Reset all" className="flex flex-col gap-3 rounded-2xl border border-bf-late/60 bg-bf-s1 p-4">
          <span className="text-sm">Clear your watched titles, watchlist and Not interested list on every device? This can&apos;t be undone.</span>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                setConfirmReset(false);
                await reset();
                reload();
                setMessage("Everything was cleared.");
              }}
              className="min-h-[44px] flex-1 rounded-xl bg-bf-late text-sm font-extrabold text-bf-ontag"
            >
              Reset all
            </button>
            <button onClick={() => setConfirmReset(false)} className="min-h-[44px] flex-1 rounded-xl bg-bf-s2 text-sm font-bold">
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className="rounded-xl bg-bf-s1 px-3 py-2 text-[13px]">
          {message}
        </p>
      )}

      <div role="group" aria-label="List" className="flex rounded-xl bg-bf-s1 p-[3px] lg:self-start">
        {([["watchlist", "Watchlist"], ["watched", "Watched"], ["dismissed", "Not interested"]] as [Tab, string][]).map(([v, l]) => (
          <button key={v} onClick={() => setTab(v)} aria-pressed={tab === v} className={`min-h-[40px] flex-1 whitespace-nowrap rounded-[9px] px-2 text-[13px] font-extrabold lg:px-4 ${tab === v ? "bg-gold text-bf-ontag" : "text-bf-ink/75"}`}>
            {l} <span className="font-bfm text-[11px] opacity-75">{counts[v]}</span>
          </button>
        ))}
      </div>

      <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
        <span className="shrink-0 font-bfm text-[11px] text-bf-muted">SORT</span>
        {SORTS[tab].map(([v, l]) => (
          <button key={v} onClick={() => setSort((s) => ({ ...s, [tab]: v }))} aria-pressed={sort[tab] === v} className={chipClass(sort[tab] === v)}>
            {l}
          </button>
        ))}
        <span className="mx-1 h-5 w-px shrink-0 bg-bf-line" />
        {[["movie", "Movies"], ["tv", "Series"], ["in", "Indian"], ["global", "Global"]].map(([k, l]) => (
          <button key={k} onClick={() => toggle(k)} aria-pressed={!!on[k]} className={chipClass(!!on[k])}>
            {l}
          </button>
        ))}
      </div>

      {tab === "dismissed" && state.dismissed.length > 0 && (
        <button onClick={() => change((s) => restoreAll(s))} className="self-start text-[13px] font-bold text-gold">
          Restore all
        </button>
      )}

      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-bf-muted">
          {tab === "dismissed" && missing.length ? "Loading…" : tab === "watchlist" ? "Nothing on your watchlist here." : tab === "watched" ? "Nothing watched here yet." : "Nothing here."}
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-4 lg:gap-y-5">
          {rows.map((t) => {
            const tag = tab === "watched" ? TAGS[t.reaction ?? "none"] : null;
            const meta =
              tab === "watchlist"
                ? [t.mediaType === "tv" ? "Series" : t.year, runtimeLabel(t), t.addedAt ? `added ${monthOf(t.addedAt)}` : null]
                : tab === "watched"
                ? [t.mediaType === "tv" ? `Series${t.watchedSeasons?.length ? ` · S${t.watchedSeasons.join(", S")}` : ""}` : t.year, shortDate(t.watchedAt)]
                : [t.year, t.mediaType === "tv" ? "Series" : "Movie"];
            return (
              <li key={keyOf(t)} className="flex flex-col gap-1">
                <button onClick={() => open(t)} className="flex w-full flex-col gap-1 text-left">
                  <span className="relative block">
                    <Poster t={t} sizes="(min-width: 1024px) 180px, 33vw" className={`aspect-[2/3] w-full rounded-xl ${tab === "dismissed" ? "opacity-60" : ""}`} />
                    {tab === "watchlist" && t.match != null && (
                      <span className="absolute right-1.5 top-1.5 rounded-lg bg-bf-bg/85 px-1.5 py-0.5 font-bfm text-[11px] font-bold text-gold">{t.match}%</span>
                    )}
                    {tag && <span className={`absolute right-1.5 top-1.5 rounded-lg bg-bf-bg/85 px-1.5 py-0.5 font-bfm text-[11px] font-bold ${tag[1]}`}>{tag[0]}</span>}
                  </span>
                  <span className="truncate text-xs font-bold lg:text-sm">{t.title}</span>
                  <span className="line-clamp-2 font-bfm text-[11px] text-bf-muted">{meta.filter(Boolean).join(" · ")}</span>
                </button>
                {tab === "dismissed" && (
                  <button onClick={() => change((s) => restore(s, keyOf(t)))} className="min-h-[36px] rounded-lg bg-bf-s2 px-2.5 font-bfm text-[11px] font-bold">
                    RESTORE
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
