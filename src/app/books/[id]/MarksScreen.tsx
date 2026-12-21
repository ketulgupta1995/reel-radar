import { useEffect, useState } from "react";
import type { Mark } from "@/lib/booksDoc";
import type { ParsedBook } from "@/lib/epub";
import { agoLabel, chip, label } from "./ui";

// From 1280 px the reader shows the marks beside the text (shown or hidden per device in PANEL_KEY).
export const PANEL_KEY = "books-marks-panel-v1";
export function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return wide;
}

// Sorting a pause mark plays from this many sentences before it, so you hear why you paused.
export const SORT_CONTEXT = 2;

type Tab = "bookmarks" | "highlights" | "sort";

const PlayIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4l13 8-13 8z" />
  </svg>
);
const BinIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </svg>
);
const playButton = "inline-flex h-9 items-center gap-1.5 rounded-lg bg-gold px-3 text-[13px] font-black text-bf-ontag";
const plain = "h-9 rounded-lg bg-bf-s2 px-3 text-[13px] font-extrabold";

/**
 * The Marks screen, over the reader: your place with Resume, then bookmarks, highlights (with notes) and
 * pause marks to sort, newest first. Play from here plays from a bookmark or highlight. Sorting a pause
 * mark plays it from two sentences before (the screen stays), with Keep as bookmark or highlight, Let it
 * go and Next mark.
 */
export function MarksScreen(props: {
  book: ParsedBook;
  place: { chapter: number; text: string };
  marks: Mark[];
  pauses: Mark[];
  exported: string;
  playing: boolean;
  sorting: Mark | null; // the pause mark being heard
  onBack: () => void;
  onResume: () => void;
  onPlay: (m: Mark) => void;
  onHear: (m: Mark) => void; // plays a pause mark from a little before it, keeping this screen
  onKeep: (m: Mark, kind: "bookmark" | "highlight") => void;
  onDrop: (m: Mark) => void;
  onRemove: (m: Mark) => void;
  onSave: () => void;
  onCopy: () => void;
  panel?: boolean; // beside the text on a wide screen, instead of over the reader
}) {
  const { book, place, marks, pauses, exported, sorting, onBack, onResume, onPlay, onHear, onKeep, onDrop, onRemove, onSave, onCopy } = props;
  const [tab, setTab] = useState<Tab>(pauses.length ? "sort" : "bookmarks");
  // A new pause mark (the panel stays open while you listen) brings To sort forward.
  const waiting = pauses.length > 0;
  useEffect(() => {
    if (waiting) setTab("sort");
  }, [waiting]);
  const where = (chapter: number) => book.chapters[chapter]?.title ?? `Chapter ${chapter + 1}`;
  const newest = (kind: Mark["kind"]) => marks.filter((m) => m.kind === kind).sort((a, b) => b.at - a.at);
  const lists: Record<Tab, Mark[]> = { bookmarks: newest("bookmark"), highlights: newest("highlight"), sort: pauses };
  const names: Record<Tab, string> = { bookmarks: "Bookmarks", highlights: "Highlights", sort: "To sort" };
  const shown = lists[tab];
  const empty = { sort: "Nothing to sort. A pause from the lock screen, car or headphones leaves a mark here.", bookmarks: "No bookmarks yet.", highlights: "No highlights yet." }[tab];
  const next = (m: Mark) => pauses[(pauses.findIndex((p) => p.id === m.id) + 1) % pauses.length];
  const now = Date.now();

  return (
    <section
      role={props.panel ? "complementary" : "dialog"}
      aria-label={props.panel ? "Marks beside the text" : "Marks"}
      className={props.panel ? "fixed bottom-0 right-0 top-0 z-30 w-[360px] overflow-y-auto border-l border-bf-line/60 bg-bf-bg" : "fixed inset-0 z-40 overflow-y-auto bg-bf-bg lg:left-[220px]"}
    >
      <div className={props.panel ? "space-y-4 px-4 pb-56 pt-7" : "mx-auto max-w-3xl space-y-4 px-4 pb-24 pt-3 lg:px-8 lg:pt-7"}>
        <button onClick={onBack} className="py-2 text-[15px] font-extrabold text-gold">
          {props.panel ? "Hide marks ›" : "‹ Back to the book"}
        </button>
        <h2 className="text-[28px] font-black leading-none tracking-tight [font-stretch:112%]">Marks</h2>
        <div className="flex items-center gap-3 rounded-2xl bg-bf-s1 p-3">
          <div className="min-w-0 flex-1">
            <span className={label}>Your place · {where(place.chapter)}</span>
            <p className="mt-1 line-clamp-2 text-sm">{place.text}</p>
          </div>
          <button onClick={onResume} className="h-11 shrink-0 rounded-2xl bg-gold px-4 text-sm font-black text-bf-ontag">
            Resume
          </button>
        </div>
        <div role="tablist" aria-label="Kinds of marks" className="grid grid-cols-3 gap-1.5">
          {(["bookmarks", "highlights", "sort"] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`h-11 whitespace-nowrap rounded-lg border text-[13px] font-extrabold ${tab === t ? "border-bf-ink bg-bf-ink text-bf-bg" : "border-bf-line/60"}`}
            >
              {names[t]}
              {lists[t].length ? ` · ${lists[t].length}` : ""}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={names[tab]} className="space-y-2">
          {!shown.length && <p className="text-sm text-bf-ink/60">{empty}</p>}
          {shown.map((m) => {
            const heard = tab === "sort" && sorting?.id === m.id;
            const before = heard ? (book.chapters[m.chapter]?.sentences ?? []).slice(Math.max(0, m.sentence - SORT_CONTEXT), m.sentence) : [];
            return (
              <article key={m.id} aria-label={heard ? `Hearing: ${m.text}` : undefined} className={`space-y-2 rounded-2xl bg-bf-s1 p-3.5 ${heard ? "ring-1 ring-gold/60" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className={`${label} min-w-0 flex-1 truncate`}>{where(m.chapter)}</span>
                  {heard && props.playing ? (
                    <span className="flex items-center gap-1.5 text-xs font-extrabold text-gold">
                      <span className="h-1.5 w-1.5 rounded-full bg-gold" aria-hidden />
                      Playing
                    </span>
                  ) : (
                    <span className="shrink-0 font-bfm text-[11px] text-bf-ink/55">{agoLabel(m.at, now)}</span>
                  )}
                </div>
                {before.map((s, i) => (
                  <p key={i} className="font-serif text-[15px] leading-snug text-bf-ink/55">
                    {s}
                  </p>
                ))}
                <p className={`font-serif text-[15px] leading-snug ${heard ? "rounded-md bg-gold/15 px-2 py-1" : "line-clamp-3"}`}>{m.text}</p>
                {m.note && <p className="whitespace-pre-wrap border-l-2 border-bf-line pl-2.5 text-[13px] text-bf-ink/70">{m.note}</p>}
                {heard && <p className="text-xs text-bf-ink/60">Playing from {SORT_CONTEXT} sentences before your mark</p>}
                {tab === "sort" ? (
                  heard ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => onKeep(m, "bookmark")} aria-label={`Keep as bookmark: ${m.text}`} className="h-12 rounded-xl bg-gold text-sm font-black text-bf-ontag">
                        Keep as bookmark
                      </button>
                      <button onClick={() => onKeep(m, "highlight")} aria-label={`Keep as highlight: ${m.text}`} className="h-12 rounded-xl bg-bf-s2 text-sm font-extrabold">
                        Keep as highlight
                      </button>
                      <button onClick={() => onDrop(m)} aria-label={`Let go of pause mark: ${m.text}`} className="h-11 rounded-xl text-sm font-bold text-bf-ink/70">
                        Let it go
                      </button>
                      <button onClick={() => onHear(next(m))} disabled={pauses.length < 2} className="h-11 rounded-xl text-sm font-bold text-bf-ink/70 disabled:opacity-40">
                        Next mark ›
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      <button onClick={() => onHear(m)} aria-label={`Play here: ${m.text}`} className={playButton}>
                        <PlayIcon />
                        Play here
                      </button>
                      <button onClick={() => onKeep(m, "bookmark")} aria-label={`Keep as bookmark: ${m.text}`} className={plain}>
                        Bookmark
                      </button>
                      <button onClick={() => onKeep(m, "highlight")} aria-label={`Keep as highlight: ${m.text}`} className={plain}>
                        Highlight
                      </button>
                      <button onClick={() => onDrop(m)} aria-label={`Let go of pause mark: ${m.text}`} className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-bf-ink/65">
                        <BinIcon />
                      </button>
                    </div>
                  )
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => onPlay(m)} aria-label={`Play from: ${m.text}`} className={playButton}>
                      <PlayIcon />
                      Play from here
                    </button>
                    <button onClick={() => onRemove(m)} aria-label={`Remove ${m.kind}: ${m.text}`} className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-bf-ink/65">
                      <BinIcon />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
        {marks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-bf-line/60 pt-3">
            <button onClick={onSave} className={chip(false)}>
              Save notes as a file
            </button>
            <button onClick={onCopy} className={chip(false)}>
              Copy notes
            </button>
            {exported && (
              <span className="text-sm text-bf-ink/60" aria-live="polite">
                {exported}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
