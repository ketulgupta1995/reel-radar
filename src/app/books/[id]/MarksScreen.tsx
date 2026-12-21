import { useEffect, useState } from "react";
import type { Mark } from "@/lib/booksDoc";
import type { ParsedBook } from "@/lib/epub";
import { chip, label } from "./ui";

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

type Tab = "sort" | "bookmarks" | "highlights";
const TABS: [Tab, string][] = [
  ["sort", "To sort"],
  ["bookmarks", "Bookmarks"],
  ["highlights", "Highlights"],
];

/**
 * The Marks screen, over the reader: your place with Resume, then pause marks to sort, bookmarks and
 * highlights (with notes), newest first. Tapping a bookmark or highlight (or Play here) plays from it.
 */
export function MarksScreen(props: {
  book: ParsedBook;
  place: { chapter: number; text: string };
  marks: Mark[];
  pauses: Mark[];
  exported: string;
  onBack: () => void;
  onResume: () => void;
  onPlay: (m: Mark) => void;
  onKeep: (m: Mark, kind: "bookmark" | "highlight") => void;
  onDrop: (m: Mark) => void;
  onRemove: (m: Mark) => void;
  onSave: () => void;
  onCopy: () => void;
  panel?: boolean; // beside the text on a wide screen, instead of over the reader
}) {
  const { book, place, marks, pauses, exported, onBack, onResume, onPlay, onKeep, onDrop, onRemove, onSave, onCopy } = props;
  const [tab, setTab] = useState<Tab>(pauses.length ? "sort" : "bookmarks");
  // A new pause mark (the panel stays open while you listen) brings To sort forward.
  const waiting = pauses.length > 0;
  useEffect(() => {
    if (waiting) setTab("sort");
  }, [waiting]);
  const where = (chapter: number) => book.chapters[chapter]?.title ?? `Chapter ${chapter + 1}`;
  const newest = (kind: Mark["kind"]) => marks.filter((m) => m.kind === kind).sort((a, b) => b.at - a.at);
  const shown = tab === "sort" ? pauses : newest(tab === "bookmarks" ? "bookmark" : "highlight");
  const empty = { sort: "Nothing to sort. A pause from the lock screen, car or headphones leaves a mark here.", bookmarks: "No bookmarks yet.", highlights: "No highlights yet." }[tab];

  return (
    <section
      role={props.panel ? "complementary" : "dialog"}
      aria-label={props.panel ? "Marks beside the text" : "Marks"}
      className={props.panel ? "fixed bottom-0 right-0 top-0 z-30 w-[360px] overflow-y-auto border-l border-bf-line/60 bg-bf-bg" : "fixed inset-0 z-40 overflow-y-auto bg-bf-bg lg:left-[220px]"}
    >
      <div className={props.panel ? "space-y-4 px-4 pb-56 pt-7" : "mx-auto max-w-3xl space-y-4 px-4 pb-24 pt-3 lg:px-8 lg:pt-7"}>
        <button onClick={onBack} className="text-sm font-bold text-gold">
          {props.panel ? "Hide marks ›" : "‹ Back to the book"}
        </button>
        <h2 className="text-[28px] font-black leading-none tracking-tight [font-stretch:112%]">Marks</h2>
        <div className="rounded-2xl bg-bf-s1 p-3">
          <span className={label}>Your place · {where(place.chapter)}</span>
          <p className="mt-1 line-clamp-2 text-sm">{place.text}</p>
          <button onClick={onResume} className="mt-2 rounded-2xl bg-gold px-4 py-2 text-sm font-black text-bf-ontag">
            Resume
          </button>
        </div>
        <div role="tablist" aria-label="Kinds of marks" className="flex gap-2">
          {TABS.map(([t, name]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={chip(tab === t)}>
              {name}
              {t === "sort" && pauses.length ? ` (${pauses.length})` : ""}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={TABS.find(([t]) => t === tab)?.[1]} className="space-y-2">
          {!shown.length && <p className="text-sm text-bf-ink/60">{empty}</p>}
          {shown.map((m) => (
            <div key={m.id} className="rounded-xl bg-bf-s2 px-3 py-2 text-sm">
              <span className={label}>{where(m.chapter)}</span>
              {tab === "sort" ? (
                <span className="line-clamp-3 block">{m.text}</span>
              ) : (
                <button onClick={() => onPlay(m)} aria-label={`Play from: ${m.text}`} className="line-clamp-3 block text-left">
                  {m.text}
                </button>
              )}
              {m.note && <span className="mt-1 block whitespace-pre-wrap text-bf-ink/70">{m.note}</span>}
              <div className="mt-2 flex flex-wrap gap-2">
                {tab === "sort" ? (
                  <>
                    <button onClick={() => onPlay(m)} aria-label={`Play here: ${m.text}`} className={chip(false)}>
                      Play here
                    </button>
                    <button onClick={() => onKeep(m, "bookmark")} aria-label={`Keep as bookmark: ${m.text}`} className={chip(false)}>
                      Bookmark
                    </button>
                    <button onClick={() => onKeep(m, "highlight")} aria-label={`Keep as highlight: ${m.text}`} className={chip(false)}>
                      Highlight
                    </button>
                    <button onClick={() => onDrop(m)} aria-label={`Delete pause mark: ${m.text}`} className={chip(false)}>
                      Delete
                    </button>
                  </>
                ) : (
                  <button onClick={() => onRemove(m)} aria-label={`Remove ${m.kind}: ${m.text}`} className={chip(false)}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {marks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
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
