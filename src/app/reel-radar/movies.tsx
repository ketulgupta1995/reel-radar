"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { State, empty, load, save, syncWithServer } from "@/lib/reel-radar/storage";
import { SYNC_EVENT, watchKeys } from "@/lib/sync";
import { applyDetails, needsDetails } from "@/lib/reel-radar/library";
import { Title } from "@/types/title";

// The movie app's shared state: the saved library (synced), today's date, the open title sheet.
// Everything that depends on the browser is read in effects, so the first render matches the
// prerendered page.

const DOCS = ["library", "history"];
export const DETAIL_BATCH = 40;
const MAX_BATCHES = 20; // 800 titles per visit at most

export const toDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

type Movies = {
  state: State;
  ready: boolean; // the first sync has finished (or failed)
  today: string;
  change: (fn: (s: State, today: string) => State) => void;
  selected: Title | null;
  open: (t: Title) => void;
  close: () => void;
};

const Ctx = createContext<Movies | null>(null);

export function useMovies(): Movies {
  const m = useContext(Ctx);
  if (!m) throw new Error("useMovies needs MoviesProvider");
  return m;
}

// Fills in TMDB details (genres, people, keywords, runtime) for saved titles that lack them, a
// batch at a time. Stops at the first failed request; the rest wait for the next visit.
export async function fillDetails(today: string, onState: (s: State) => void): Promise<void> {
  for (let i = 0; i < MAX_BATCHES; i++) {
    const keys = needsDetails(load()).slice(0, DETAIL_BATCH);
    if (!keys.length) return;
    let body: { titles: Title[]; missing: string[] };
    try {
      const r = await fetch("/api/titles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) });
      if (!r.ok) return;
      body = await r.json();
    } catch {
      return;
    }
    const next = applyDetails(load(), body.titles ?? [], keys, today);
    save(next);
    onState(next);
  }
}

export function MoviesProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(empty);
  const [ready, setReady] = useState(false);
  const [today, setToday] = useState("");
  const [selected, setSelected] = useState<Title | null>(null);
  const todayRef = useRef("");

  useEffect(() => {
    const t = toDay(new Date());
    todayRef.current = t;
    setToday(t);
    setState(load());
    const stop = watchKeys(DOCS);
    const onSync = (e: Event) => {
      if ((e as CustomEvent<{ keys: string[] }>).detail.keys.some((k) => DOCS.includes(k))) setState(load());
    };
    window.addEventListener(SYNC_EVENT, onSync);
    let live = true;
    syncWithServer().then((s) => {
      if (!live) return;
      setState(s);
      setReady(true);
      return fillDetails(t, (n) => live && setState(n));
    });
    return () => {
      live = false;
      stop();
      window.removeEventListener(SYNC_EVENT, onSync);
    };
  }, []);

  const change = useCallback((fn: (s: State, today: string) => State) => {
    const next = fn(load(), todayRef.current || toDay(new Date()));
    save(next);
    setState(next);
  }, []);
  const open = useCallback((t: Title) => setSelected(t), []);
  const close = useCallback(() => setSelected(null), []);

  const value = useMemo(() => ({ state, ready, today, change, selected, open, close }), [state, ready, today, change, selected, open, close]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Reads a media query after the first render (so the server and the browser agree).
export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [query]);
  return matches;
}

export const useLaptop = () => useMedia("(min-width: 1024px)");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const shortDate = (d?: string) => (d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : "Earlier");
export const monthOf = (d?: string) => (d ? MONTHS[Number(d.slice(5, 7)) - 1] : "");

export const runtimeLabel = (t: Title) => {
  if (t.mediaType === "tv") return t.numberOfSeasons ? `${t.numberOfSeasons} season${t.numberOfSeasons === 1 ? "" : "s"}` : "Series";
  if (!t.runtime) return "";
  const h = Math.floor(t.runtime / 60);
  const m = t.runtime % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
};
