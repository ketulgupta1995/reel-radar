"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadVoicePrefs } from "@/lib/books/books";
import { louder } from "@/lib/books/loudness";
import { Mark, ShelfBook, isOldMark, loadMarks, sayingsFor, loadShelf, syncBooks, useBooksSync } from "@/lib/books/booksDoc";
import { exportName, highlightsMarkdown } from "@/lib/books/bookMarks";
import { loadModelFiles, loadPhonon } from "@/lib/books/neuralVoices";
import { applySayings } from "@/lib/books/sayings";
import { agoLabel, pick } from "../[id]/ui";

const LABEL = "font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";
type Found = { book: ShelfBook; mark: Mark };

const PlayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4l13 8-13 8z" />
  </svg>
);

// Every highlight from every book, newest first, with a book filter. A highlight opens its book at that
// sentence (?at=chapter:sentence) and plays; Listen to all reads the ones shown, in order, with the
// voice; they can be saved as one Markdown file or copied.
export default function HighlightsPage() {
  const [all, setAll] = useState<Found[] | null>(null);
  const [book, setBook] = useState(""); // "" = all books
  const [listening, setListening] = useState<{ at: number; total: number } | null>(null);
  const [note, setNote] = useState("");
  const [now, setNow] = useState(0);
  const run = useRef(0);
  const audio = useRef<HTMLAudioElement | null>(null);

  const refresh = useCallback(() => {
    const { reading, finished } = loadShelf();
    const found = [...reading, ...finished].flatMap((b) => loadMarks(b.entry.id).filter((m) => m.kind === "highlight").map((mark) => ({ book: b, mark })));
    setAll(found.sort((a, b) => b.mark.at - a.mark.at));
    setNow(Date.now());
  }, []);
  // Read after mount, so the first render matches the prerendered page; then pick up other devices.
  useEffect(() => {
    refresh();
    void syncBooks().then(refresh);
  }, [refresh]);
  useBooksSync(refresh);

  const stop = useCallback(() => {
    run.current++;
    const a = audio.current;
    if (a) {
      a.pause();
      a.onended?.(new Event("ended"));
    }
    setListening(null);
  }, []);
  useEffect(() => () => stop(), [stop]);

  const books = [...new Map((all ?? []).map((f) => [f.book.entry.id, f.book.entry.title])).entries()];
  const shown = (all ?? []).filter((f) => !book || f.book.entry.id === book);

  async function listenAll() {
    const list = shown;
    if (!list.length) return;
    const mine = ++run.current;
    setNote("");
    setListening({ at: 0, total: list.length });
    try {
      const prefs = loadVoicePrefs();
      const files = prefs.model === "own" ? await loadModelFiles() : null;
      const speaker = await loadPhonon("cpu", prefs.voice, () => {}, files);
      const say = (f: Found) => speaker.make(applySayings(f.mark.text, sayingsFor(f.book.entry.id))).then((clip) => (prefs.loud ? louder(clip) : clip));
      const el = (audio.current ??= new Audio());
      let next = say(list[0]);
      for (let i = 0; i < list.length; i++) {
        const clip = await next;
        if (mine !== run.current) return;
        if (i + 1 < list.length) next = say(list[i + 1]); // made while this one plays
        setListening({ at: i, total: list.length });
        const url = URL.createObjectURL(clip);
        el.src = url;
        el.playbackRate = prefs.rate;
        await new Promise<void>((done) => {
          el.onended = () => done();
          el.onerror = () => done();
          el.play().catch(() => done());
        });
        URL.revokeObjectURL(url);
        if (mine !== run.current) return;
      }
      setListening(null);
    } catch (err) {
      if (mine !== run.current) return;
      setListening(null);
      setNote(`The voice couldn't start (${(err as Error).message}).`);
    }
  }

  const markdown = () => {
    const byBook = new Map<string, { title: string; author: string; marks: Mark[] }>();
    for (const f of [...shown].reverse()) {
      const b = byBook.get(f.book.entry.id) ?? { title: f.book.entry.title, author: f.book.entry.author, marks: [] };
      b.marks.push(f.mark);
      byBook.set(f.book.entry.id, b);
    }
    for (const b of byBook.values()) b.marks.sort((x, y) => x.chapter - y.chapter || x.sentence - y.sentence);
    return highlightsMarkdown([...byBook.values()]);
  };
  const save = () => {
    const url = URL.createObjectURL(new Blob([markdown()], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    const title = books.find(([id]) => id === book)?.[1];
    a.download = title ? exportName(title).replace(/-notes\.md$/, "-highlights.md") : "highlights.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNote("Saved.");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      setNote("Copied.");
    } catch {
      setNote("Couldn't copy here. Use Save all as one file.");
    }
  };

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
      <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Highlights</h1>
      {all && all.length === 0 && <p className="rounded-2xl bg-bf-s1 p-4 text-sm text-bf-ink/70">No highlights yet. Tap a sentence in a book, then Highlight.</p>}
      {all && all.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Book</span>
              <select
                value={book}
                onChange={(e) => {
                  stop();
                  setBook(e.target.value);
                }}
                className="h-11 w-full rounded-lg border border-bf-line/60 bg-bf-s1 px-3 text-sm font-semibold text-bf-ink outline-none focus:border-gold/50"
              >
                <option value="">All books · {all.length}</option>
                {books.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            {listening ? (
              <button onClick={stop} className={`${pick(true)} px-4`}>
                Stop · {listening.at + 1} of {listening.total}
              </button>
            ) : (
              <button onClick={() => void listenAll()} className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-gold px-4 text-sm font-black text-bf-ontag">
                <PlayIcon />
                Listen to all
              </button>
            )}
          </div>
          <ul aria-label="Your highlights" className="space-y-2">
            {shown.map((f, i) => (
              <li key={`${f.book.entry.id}:${f.mark.id}`}>
                {/* A plain link, so the book page loads fresh with its own headers. */}
                <a
                  href={`/books/${f.book.entry.id}?at=${f.mark.chapter}:${f.mark.sentence}${isOldMark(f.book.entry, f.mark) ? "&old=1" : ""}`}
                  aria-current={listening?.at === i ? "true" : undefined}
                  className={`block space-y-1.5 rounded-2xl bg-bf-s1 p-3.5 transition hover:text-gold ${listening?.at === i ? "ring-1 ring-gold/60" : ""}`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`${LABEL} min-w-0 flex-1 truncate`}>
                      {f.book.entry.title} · Ch. {f.mark.chapter + 1}
                    </span>
                    <span className="shrink-0 font-bfm text-[11px] text-bf-ink/55">{agoLabel(f.mark.at, now)}</span>
                  </span>
                  <span className="block font-serif text-[15px] leading-snug">{f.mark.text}</span>
                  {f.mark.note && <span className="block whitespace-pre-wrap border-l-2 border-bf-line pl-2.5 text-[13px] text-bf-ink/70">{f.mark.note}</span>}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-bf-line/60 pt-3">
            <button onClick={save} className="h-10 rounded-lg bg-bf-s2 px-3 text-sm font-extrabold">
              Save all as one file
            </button>
            <button onClick={() => void copy()} className="h-10 rounded-lg bg-bf-s2 px-3 text-sm font-extrabold">
              Copy
            </button>
          </div>
        </>
      )}
      {note && (
        <p role="status" className="text-sm text-bf-ink/70">
          {note}
        </p>
      )}
    </main>
  );
}
