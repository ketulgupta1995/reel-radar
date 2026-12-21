"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { RecordingPlayer } from "./RecordingPlayer";
import { BookFileError, loadPosition, openBook, savePosition } from "@/lib/books";
import { sendToPlanner } from "@/lib/booksPlanner";
import {
  Mark,
  MarkKind,
  RecordingChoice,
  commitPosition,
  loadMarks,
  loadRecording,
  pushPosition,
  removeMark,
  saveMark,
  setBookSizes,
  setFinished,
  setRecording,
  syncBooks,
  useBooksSync,
} from "@/lib/booksDoc";
import { exportName, marksMarkdown } from "@/lib/bookMarks";
import { Definition, lookUpWord, wordsOf } from "@/lib/dictionary";
import { Recording, formatDuration, searchRecordings } from "@/lib/librivox";
import type { ParsedBook } from "@/lib/epub";
import { usePlayer } from "@/lib/usePlayer";
import { DEFAULT_READING, ReadingPrefs, SPACINGS, Spacing, TEXT_SIZES, THEMES, Theme, WIDTHS, Width, loadReadingPrefs, pageClass, readingClass, saveReadingPrefs } from "@/lib/readingPrefs";

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40 ${on ? "border-gold/50 bg-gold/15 text-gold" : "border-bf-line/60 text-bf-ink/70 hover:border-bf-ink/25"}`;
const SETTLE_MS = 700; // how long your scrolling must stop before "Play from here" is offered
const COMMIT_EVERY_MS = 3 * 60_000; // while playing, the place is queued for syncing this often
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
const label = "block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";
const select = "mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50";
const summary = "cursor-pointer select-none rounded-xl bg-bf-s1 px-3 py-2 text-sm font-semibold";
const WIDTH_NAMES: Record<Width, string> = { narrow: "Narrow", medium: "Medium", wide: "Wide" };
const THEME_NAMES: Record<Theme, string> = { app: "Default", sepia: "Sepia", paper: "Paper", night: "Night" };
const SLEEP_MINUTES = [5, 15, 30, 45, 60];
type Sleep = { until: number; minutes: number } | { chapterEnd: true } | null;
import { useWakeLock } from "@/lib/useWakeLock";
import { RATES } from "@/lib/player";
import { BackLink } from "@/components/AppFrame";

const MODE_KEY = "books-mode-v1";
const savedMode = (id: string) => {
  try {
    return JSON.parse(localStorage.getItem(MODE_KEY) || "{}")[id] as string | undefined;
  } catch {
    return undefined;
  }
};
const saveMode = (id: string, mode: string) => {
  try {
    localStorage.setItem(MODE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(MODE_KEY) || "{}"), [id]: mode }));
  } catch {
    // Not kept; the book opens read aloud next time.
  }
};

export default function BookPage() {
  const { id } = useParams<{ id: string }>();
  const [book, setBook] = useState<ParsedBook | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "missing" | "ready">("loading");
  const [fetching, setFetching] = useState<{ done: number; total: number } | null>(null); // the file coming from online storage
  const [openError, setOpenError] = useState("");
  const [chapter, setChapter] = useState(0);
  const sentences = book?.chapters[chapter]?.sentences ?? [];
  const player = usePlayer(sentences);
  const { state } = player;
  // Where to start the chapter that is about to load, and whether to start speaking at once.
  const start = useRef({ index: 0, play: false });
  const currentRef = useRef<HTMLButtonElement>(null);
  const savedChapter = useRef<number | null>(null);
  // Which way the book is listened to on this device: read aloud by the Phonon voice, or a LibriVox recording.
  const [recording, setChosen] = useState<RecordingChoice | null>(null);
  const [mode, setMode] = useState<"speech" | "recording">("speech");
  const [finder, setFinder] = useState<{ state: "loading" | "ready"; found: Recording[]; error: string } | null>(null);
  // How the text looks, per device; read after mount. Reading and listening share one page.
  const [reading, setReading] = useState<ReadingPrefs>(DEFAULT_READING);
  const [doneNote, setDoneNote] = useState("");
  const textRef = useRef<HTMLParagraphElement>(null);
  // Highlights, notes and bookmarks (synced), and the sentence tapped last, whose actions show above the player.
  const [marks, setMarks] = useState<Mark[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ open: boolean; word?: string; state?: "loading" | "ready"; found?: Definition | null; error?: string }>({ open: false });
  const [exported, setExported] = useState("");
  const [sleep, setSleep] = useState<Sleep>(null);
  const sleepRef = useRef<Sleep>(null);
  sleepRef.current = sleep;
  const [, setClock] = useState(0); // re-renders the sleep countdown
  // After you scroll away from your place, the sentence you stopped at is offered ("Play from here"); your
  // place itself stays. While it is offered the page stops following the voice, so it doesn't pull you back.
  const [offer, setOffer] = useState<number | null>(null);
  const offerRef = useRef<number | null>(null);
  offerRef.current = offer;
  useEffect(() => {
    setReading(loadReadingPrefs());
    setMarks(loadMarks(id));
  }, [id]);
  const latest = useRef({ chapter, status: player.state.status, index: player.state.index });
  latest.current = { chapter, status: player.state.status, index: player.state.index };

  useEffect(() => {
    const onFetch = (done: number, total: number) => setFetching({ done, total });
    // Not on this device and not known online yet: the library may not have synced here, so sync and look again.
    const open = async () => (await openBook(id, onFetch)) ?? (await syncBooks().catch(() => undefined), openBook(id, onFetch));
    open().then(
      (b) => {
        setFetching(null);
        const saved = loadPosition(id);
        const at = b && saved && saved.chapter < b.chapters.length ? saved : undefined;
        start.current = { index: at?.sentence ?? 0, play: false };
        setChapter(at?.chapter ?? 0);
        setBook(b);
        setLoadState(b ? "ready" : "missing");
        if (b) setBookSizes(id, b.chapters.map((c) => c.sentences.length));
        const chosen = loadRecording(id);
        setChosen(chosen);
        setMode(chosen && savedMode(id) === "recording" ? "recording" : "speech");
        void syncBooks();
      },
      (err) => {
        setFetching(null);
        setOpenError(err instanceof BookFileError ? err.message : "");
        setLoadState("missing");
      }
    );
  }, [id]);

  // Load each chapter into the player, at the saved sentence the first time.
  useEffect(() => {
    if (!book) return;
    player.load(String(chapter), start.current.index, start.current.play);
    start.current = { index: 0, play: false };
  }, [book, chapter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save the position after every sentence, once the player holds this chapter. It is queued for
  // syncing when the chapter changes, when playback stops, and when the page is left or hidden.
  useEffect(() => {
    if (!book || state.key !== String(chapter)) return;
    savePosition(id, chapter, state.index);
    if (savedChapter.current !== null && savedChapter.current !== chapter) commitPosition();
    savedChapter.current = chapter;
  }, [id, book, chapter, state.key, state.index]);
  // While the voice reads, the place is also queued every few minutes: a long listen with the phone locked
  // can end without a pause or a page exit this page ever hears about (the browser closing the tab).
  useEffect(() => {
    if (state.status !== "playing") return;
    const every = setInterval(commitPosition, COMMIT_EVERY_MS);
    return () => clearInterval(every);
  }, [state.status]);
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (state.status !== "playing") commitPosition();
    // When listening stops, today's minutes go to the Planner (only if linked on this device).
    if (wasPlaying.current && state.status !== "playing") void sendToPlanner();
    wasPlaying.current = state.status === "playing";
  }, [state.status]);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") pushPosition();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", pushPosition);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", pushPosition);
      pushPosition();
    };
  }, []);

  // Another device moved on: follow it, unless this one is playing.
  useBooksSync(() => {
    setMarks(loadMarks(id));
    const chosen = loadRecording(id);
    setChosen(chosen);
    if (!chosen) setMode("speech");
    const saved = loadPosition(id);
    const now = latest.current;
    if (!saved || now.status === "playing" || (saved.chapter === now.chapter && saved.sentence === now.index)) return;
    if (saved.chapter === now.chapter) player.jump(saved.sentence);
    else {
      start.current = { index: saved.sentence, play: false };
      setChapter(saved.chapter);
    }
  });

  // At the end of a chapter, carry on into the next one; at the end of the last, the book is finished.
  useEffect(() => {
    if (!book || state.status !== "finished" || state.key !== String(chapter)) return;
    if (chapter + 1 < book.chapters.length) {
      // A sleep timer set to the end of the chapter stops here.
      const stop = !!sleepRef.current && "chapterEnd" in sleepRef.current;
      if (stop) setSleep(null);
      start.current = { index: 0, play: !stop };
      setChapter(chapter + 1);
    } else setFinished(id, true);
  }, [id, book, chapter, state.status, state.key]);
  // Listening again to a finished book puts it back among the books being read.
  useEffect(() => {
    if (state.status === "playing") setFinished(id, false);
  }, [id, state.status]);

  // Braces matter: some browsers return a Promise from scrollIntoView, and an effect must return nothing or a function.
  // The page follows the voice, and your place when you move it with a button or a tap, but not while
  // "Play from here" is offered (that would pull the page back under your finger).
  useEffect(() => {
    if (offerRef.current !== null) return;
    currentRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [state.index, state.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: "center" });
  }, [book]);
  // A new chapter closes the sentence actions.
  useEffect(() => {
    setPicked(null);
    setNoteDraft(null);
    setLookup({ open: false });
  }, [chapter]);

  // Sleep timer: pause when the time is up (and show the minutes left meanwhile).
  useEffect(() => {
    if (!sleep || !("until" in sleep)) return;
    const tick = setInterval(() => setClock((n) => n + 1), 30_000);
    const stop = setTimeout(() => {
      player.pause();
      setSleep(null);
    }, Math.max(0, sleep.until - Date.now()));
    return () => {
      clearInterval(tick);
      clearTimeout(stop);
    };
  }, [sleep]); // eslint-disable-line react-hooks/exhaustive-deps

  // When you stop scrolling, the first sentence in the middle band of the screen is offered as "Play from
  // here", unless your place is already in that band. Only your own scrolling counts (a wheel, a finger,
  // a scrolling key), never the page scrolling itself to the voice or to your place as it opens.
  useEffect(() => {
    setOffer(null);
    const text = textRef.current;
    if (!text || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = Number((e.target as HTMLElement).dataset.i);
          if (e.isIntersecting) visible.add(i);
          else visible.delete(i);
        }
      },
      { rootMargin: "-40% 0px -45% 0px" }
    );
    text.querySelectorAll("[data-i]").forEach((el) => io.observe(el));
    let yours = false; // the scrolling under way was started by you
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onInput = (e: Event) => {
      if (e.type !== "keydown" || SCROLL_KEYS.has((e as KeyboardEvent).key)) yours = true;
    };
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!yours) return;
        yours = false;
        const now = latest.current;
        if (!visible.size) return;
        setOffer(visible.has(now.index) ? null : Math.min(...visible));
      }, SETTLE_MS);
    };
    const inputs = ["wheel", "touchmove", "keydown"];
    inputs.forEach((t) => window.addEventListener(t, onInput, { passive: true }));
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      clearTimeout(timer);
      inputs.forEach((t) => window.removeEventListener(t, onInput));
      window.removeEventListener("scroll", onScroll);
    };
  }, [book, chapter, sentences.length, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Your place moved (a tap, a button, the voice reaching it): an offer for that sentence is done with.
  useEffect(() => {
    if (offerRef.current === state.index) setOffer(null);
  }, [state.index]);
  const playFromOffer = () => {
    if (offer === null) return;
    setOffer(null);
    player.jump(offer);
    player.play();
  };
  const backToPlace = () => {
    setOffer(null);
    currentRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };

  const choose = (change: Partial<ReadingPrefs>) => {
    const next = { ...reading, ...change };
    setReading(next);
    saveReadingPrefs(next);
  };

  const playing = state.status === "playing";
  useWakeLock(playing);

  const switchTo = (next: "speech" | "recording") => {
    if (next === mode || !book) return;
    player.pause();
    if (next === "speech") {
      start.current = { index: 0, play: false };
      setChapter(Math.min(chapter, book.chapters.length - 1)); // a recording can have more sections than the book has chapters
    }
    setMode(next);
    saveMode(id, next);
  };
  // The recording's sections stand in for chapters, so changing section keeps the position in step.
  const onSection = useCallback((index: number) => {
    start.current = { index: 0, play: false };
    setChapter(index);
  }, []);
  const goToChapter = (next: number) => {
    if (!book || next < 0 || next >= book.chapters.length) return;
    start.current = { index: 0, play: false };
    setChapter(next);
    window.scrollTo?.({ top: 0 });
  };
  const find = async () => {
    if (!book) return;
    setFinder({ state: "loading", found: [], error: "" });
    try {
      setFinder({ state: "ready", found: await searchRecordings(book.title, book.author), error: "" });
    } catch (err) {
      setFinder({ state: "ready", found: [], error: (err as Error).message });
    }
  };
  const pick = (r: Recording) => {
    const choice = { id: r.id, title: r.title };
    setRecording(id, choice);
    setChosen(choice);
    setFinder(null);
    switchTo("recording");
  };
  const clear = () => {
    setRecording(id, null);
    setChosen(null);
    switchTo("speech");
  };

  // ---- Sentence actions: highlight, note, bookmark, look a word up ----
  const markAt = (kind: MarkKind, i: number) => marks.find((m) => m.kind === kind && m.chapter === chapter && m.sentence === i);
  const pickSentence = (i: number) => {
    player.jump(i);
    if (picked !== i) {
      setNoteDraft(null);
      setLookup({ open: false });
    }
    setPicked(i);
  };
  const toggleMark = (kind: MarkKind, i: number) => {
    if (markAt(kind, i)) removeMark(id, kind, chapter, i);
    else saveMark(id, { kind, chapter, sentence: i, text: sentences[i] });
    setMarks(loadMarks(id));
  };
  const saveNote = (i: number) => {
    saveMark(id, { kind: "highlight", chapter, sentence: i, text: sentences[i], note: noteDraft ?? "" });
    setMarks(loadMarks(id));
    setNoteDraft(null);
  };
  const define = async (word: string) => {
    setLookup({ open: true, word, state: "loading" });
    try {
      const found = await lookUpWord(word);
      setLookup((l) => (l.word === word ? { open: true, word, state: "ready", found } : l));
    } catch (err) {
      setLookup((l) => (l.word === word ? { open: true, word, state: "ready", error: (err as Error).message } : l));
    }
  };
  const goToMark = (m: Mark) => {
    if (!book || m.chapter >= book.chapters.length) return;
    if (m.chapter === chapter) player.jump(m.sentence);
    else {
      start.current = { index: m.sentence, play: false };
      setChapter(m.chapter);
    }
  };
  const forget = (m: Mark) => {
    removeMark(id, m.kind, m.chapter, m.sentence);
    setMarks(loadMarks(id));
  };
  const saveExport = () => {
    if (!book) return;
    const url = URL.createObjectURL(new Blob([marksMarkdown(book, marks)], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = exportName(book.title);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExported("Saved.");
  };
  const copyExport = async () => {
    if (!book) return;
    try {
      await navigator.clipboard.writeText(marksMarkdown(book, marks));
      setExported("Copied.");
    } catch {
      setExported("Couldn't copy here. Use Save as a file.");
    }
  };
  const chooseSleep = (value: string) => {
    setSleep(value === "" ? null : value === "chapter" ? { chapterEnd: true } : { until: Date.now() + Number(value) * 60_000, minutes: Number(value) });
  };
  const sleepLeft = sleep && "until" in sleep ? Math.max(1, Math.ceil((sleep.until - Date.now()) / 60_000)) : 0;

  const recordingSection = (
    <section aria-label="Recording" className="space-y-3 rounded-2xl bg-bf-s1 p-3">
      {recording ? (
        <>
          <p className="text-sm">
            <span className="text-bf-ink/55">Recording: </span>
            {recording.title}
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Listen with">
            {(["speech", "recording"] as const).map((m) => (
              <button key={m} onClick={() => switchTo(m)} aria-pressed={mode === m} className={chip(mode === m)}>
                {m === "speech" ? "Read aloud" : "The recording"}
              </button>
            ))}
            <button onClick={find} className={chip(false)}>
              Change recording
            </button>
            <button onClick={clear} className={chip(false)}>
              Remove recording
            </button>
          </div>
        </>
      ) : (
        <button onClick={find} className="rounded-full border border-bf-line px-4 py-1.5 text-sm font-semibold transition hover:border-gold/40">
          Find a recording
        </button>
      )}
      {finder && (
        <div className="space-y-2" aria-label="Recordings found">
          {finder.state === "loading" && <p className="text-sm text-bf-ink/60">Looking for recordings…</p>}
          {finder.error && <p className="text-sm text-bf-ink/80">{finder.error}</p>}
          {finder.state === "ready" && !finder.error && !finder.found.length && (
            <p className="text-sm text-bf-ink/65">No recordings found for this book. LibriVox only records public-domain books.</p>
          )}
          {finder.found.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-bf-line/60 px-3 py-2">
              <div className="min-w-0 text-sm">
                <span className="block font-semibold">{r.title}</span>
                <span className="block text-bf-ink/60">
                  {r.readers.join(", ") || "Volunteer readers"} · {formatDuration(r.seconds)} · {r.sectionCount} sections
                </span>
              </div>
              <button
                onClick={() => pick(r)}
                aria-label={`Choose ${r.title}, read by ${r.readers.join(", ") || "volunteers"}`}
                className="shrink-0 rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag hover:bg-amber-300"
              >
                Choose
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  const chapterMarks = marks.filter((m) => m.chapter === chapter);
  const lit = new Map(chapterMarks.filter((m) => m.kind === "highlight").map((m) => [m.sentence, m]));
  const flagged = new Set(chapterMarks.filter((m) => m.kind === "bookmark").map((m) => m.sentence));
  const pickedText = picked !== null ? sentences[picked] : undefined;
  const pickedNote = picked !== null ? markAt("highlight", picked) : undefined;

  return (
    <main>
      <div className="mx-auto max-w-3xl space-y-5 px-4 pb-44 pt-3 max-lg:pb-64 lg:px-8 lg:pt-7">
        <BackLink href="/books">Library</BackLink>
        {loadState === "loading" && (
          <p className="text-sm text-bf-ink/60" aria-live="polite">
            {fetching ? `Downloading the book: ${Math.round((fetching.done / fetching.total) * 100)}%` : "Opening…"}
          </p>
        )}
        {loadState === "missing" && (
          <p className="text-sm text-bf-ink/80">
            {openError || "This book isn't on this device or stored online. Go back to the library and upload the file again."}
          </p>
        )}
        {book && (
          <>
            <div>
              <h1 className="text-[28px] font-black leading-tight tracking-tight [font-stretch:112%] lg:text-4xl">{book.title}</h1>
              <p className="text-sm text-bf-ink/60">{book.author}</p>
              {book.warning && (
                <p role="note" className="mt-2 text-sm text-amber-200/90">
                  {book.warning}
                </p>
              )}
            </div>
            {mode === "recording" && (
              <>
                {recordingSection}
                {recording && (
                  <RecordingPlayer recordingId={recording.id} section={chapter} onSection={onSection} rate={player.prefs.rate} onRate={(rate) => player.choose({ rate })} />
                )}
              </>
            )}
            {mode === "speech" && (
              <>
                {!player.supported && (
                  <p role="alert" className="rounded-xl border border-gold/40 px-3 py-2 text-sm">
                    This browser can&apos;t run the reading voice. Open Books in Chrome.
                  </p>
                )}
                {player.error && (
                  <p role="alert" className="rounded-xl border border-gold/40 px-3 py-2 text-sm">
                    {player.error}
                  </p>
                )}
                {player.waiting && (
                  <div className="space-y-1" aria-live="polite">
                    <p className="text-sm text-bf-ink/70">
                      {player.loading?.total
                        ? `Downloading the voice: ${Math.round(player.loading.loaded / 1e6)} of ${Math.round(player.loading.total / 1e6)} MB`
                        : "Getting the voice ready…"}
                    </p>
                    {player.loading && player.loading.total > 0 && (
                      <progress aria-label="Downloading the voice" className="h-2 w-full accent-gold" value={player.loading.loaded} max={player.loading.total} />
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <details className="group">
                    <summary className={summary}>Display</summary>
                    <section aria-label="Reading settings" className="mt-2 space-y-2 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={() => choose({ size: reading.size - 1 })} disabled={reading.size === 0} aria-label="Smaller text" className={chip(false)}>
                          A−
                        </button>
                        <button onClick={() => choose({ size: reading.size + 1 })} disabled={reading.size === TEXT_SIZES.length - 1} aria-label="Larger text" className={chip(false)}>
                          A+
                        </button>
                        <span className="mx-1 h-5 w-px bg-bf-line/60" aria-hidden />
                        {(["serif", "sans"] as const).map((f) => (
                          <button key={f} onClick={() => choose({ font: f })} aria-pressed={reading.font === f} className={chip(reading.font === f)}>
                            {f === "serif" ? "Serif" : "Sans"}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Line spacing">
                        {(Object.keys(SPACINGS) as Spacing[]).map((sp) => (
                          <button key={sp} onClick={() => choose({ spacing: sp })} aria-pressed={reading.spacing === sp} className={chip(reading.spacing === sp)}>
                            {sp === "compact" ? "Compact" : sp === "normal" ? "Normal" : "Airy"}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Margins">
                        {(Object.keys(WIDTHS) as Width[]).map((w) => (
                          <button key={w} onClick={() => choose({ width: w })} aria-pressed={reading.width === w} className={chip(reading.width === w)}>
                            {WIDTH_NAMES[w]}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2" role="group" aria-label="Page colour">
                        {(Object.keys(THEMES) as Theme[]).map((t) => (
                          <button key={t} onClick={() => choose({ theme: t })} aria-pressed={reading.theme === t} className={chip(reading.theme === t)}>
                            {THEME_NAMES[t]}
                          </button>
                        ))}
                      </div>
                    </section>
                  </details>

                  <details className="group">
                    <summary className={summary}>Voice &amp; recording</summary>
                    <div className="mt-2 space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="voice-model" className={label}>
                            Model
                          </label>
                          <select
                            id="voice-model"
                            value={player.model}
                            onChange={(e) => player.choose({ model: e.target.value === "own" ? "own" : "31m" })}
                            className={select}
                          >
                            <option value="31m">Phonon 31M</option>
                            <option value="own" disabled={!player.hasOwn}>
                              {player.hasOwn ? "Your model files" : "Your model files (add them in Voice test)"}
                            </option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="voice" className={label}>
                            Voice
                          </label>
                          <select id="voice" value={player.prefs.voice} onChange={(e) => player.choose({ voice: e.target.value })} className={select}>
                            {player.voices.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="dialogue-voice" className={label}>
                            Dialogue voice
                          </label>
                          <select
                            id="dialogue-voice"
                            value={player.prefs.dialogue ?? ""}
                            onChange={(e) => player.choose({ dialogue: e.target.value || null })}
                            className={select}
                          >
                            <option value="">Same as the narrator</option>
                            {player.voices.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <span className={label}>Speed</span>
                          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Speed">
                            {RATES.map((r) => (
                              <button key={r} onClick={() => player.choose({ rate: r })} aria-pressed={player.prefs.rate === r} className={chip(player.prefs.rate === r)}>
                                {r}×
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      {/* A plain link, so the voice test loads fresh with its own headers. */}
                      <a href="/books/voice-test" className="inline-block text-xs text-bf-ink/60 underline">
                        Add your model files or compare voices
                      </a>
                      {recordingSection}
                    </div>
                  </details>

                  <details className="group">
                    <summary className={summary}>Notes &amp; bookmarks{marks.length ? ` (${marks.length})` : ""}</summary>
                    <section aria-label="Notes and bookmarks" className="mt-2 space-y-2">
                      {!marks.length && <p className="text-sm text-bf-ink/60">Tap a sentence to highlight it, add a note or bookmark it.</p>}
                      {marks.map((m) => (
                        <div key={m.id} className="rounded-xl border border-bf-line/60 px-3 py-2 text-sm">
                          <span className="block font-bfm text-[11px] uppercase tracking-[0.08em] text-bf-ink/45">
                            {m.kind === "bookmark" ? "Bookmark" : m.note ? "Note" : "Highlight"} · {book.chapters[m.chapter]?.title ?? `Chapter ${m.chapter + 1}`}
                          </span>
                          <span className="line-clamp-3 block">{m.text}</span>
                          {m.note && <span className="mt-1 block whitespace-pre-wrap text-bf-ink/70">{m.note}</span>}
                          <div className="mt-2 flex gap-2">
                            <button onClick={() => goToMark(m)} aria-label={`Go to: ${m.text}`} className={chip(false)}>
                              Go
                            </button>
                            <button onClick={() => forget(m)} aria-label={`Remove ${m.kind}: ${m.text}`} className={chip(false)}>
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                      {marks.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button onClick={saveExport} className={chip(false)}>
                            Save as a file
                          </button>
                          <button onClick={copyExport} className={chip(false)}>
                            Copy
                          </button>
                          {exported && (
                            <span className="text-sm text-bf-ink/60" aria-live="polite">
                              {exported}
                            </span>
                          )}
                        </div>
                      )}
                    </section>
                  </details>
                </div>

                <label htmlFor="chapter" className={label}>
                  Chapter
                </label>
                <select
                  id="chapter"
                  value={chapter}
                  onChange={(e) => {
                    start.current = { index: 0, play: false };
                    setChapter(Number(e.target.value));
                  }}
                  className="w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
                >
                  {book.chapters.map((c, i) => (
                    <option key={i} value={i}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <div className={`mx-auto rounded-2xl px-4 py-5 sm:px-6 ${pageClass(reading)}`}>
                  <p ref={textRef} className={readingClass(reading)} aria-label="Chapter text">
                    {sentences.map((s, i) => {
                      const current = i === state.index && state.key === String(chapter);
                      const mark = lit.get(i);
                      return (
                        <span key={i}>
                          {flagged.has(i) && (
                            <span aria-hidden className="mr-0.5 text-gold">
                              ▍
                            </span>
                          )}
                          <button
                            ref={current ? currentRef : undefined}
                            data-i={i}
                            onClick={() => pickSentence(i)}
                            aria-current={current ? "true" : undefined}
                            className={`rounded px-0.5 text-left transition ${
                              current
                                ? playing
                                  ? "bg-gold text-bf-ontag"
                                  : `${mark ? "bg-gold/30" : "bg-gold/15"} underline decoration-gold/60 underline-offset-4`
                                : mark
                                  ? `bg-gold/30 ${mark.note ? "underline decoration-gold decoration-dotted underline-offset-4" : ""}`
                                  : "hover:bg-gold/10"
                            }`}
                          >
                            {s}
                          </button>{" "}
                        </span>
                      );
                    })}
                  </p>
                </div>
                {chapter + 1 < book.chapters.length ? (
                  <button onClick={() => goToChapter(chapter + 1)} className="w-full rounded-2xl bg-bf-s2 px-4 py-3 text-sm font-extrabold">
                    Next chapter: {book.chapters[chapter + 1].title}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <button
                      onClick={() => {
                        setFinished(id, true);
                        setDoneNote("Marked as finished. Well done!");
                      }}
                      className="w-full rounded-2xl bg-gold px-4 py-3 text-sm font-black text-bf-ontag"
                    >
                      Mark as finished
                    </button>
                    {doneNote && (
                      <p className="text-sm" aria-live="polite">
                        {doneNote}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {book && mode === "speech" && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-bf-line/60 bg-bf-s1 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 max-lg:bottom-[70px] max-lg:pb-3 lg:left-[220px]">
          {picked !== null && pickedText !== undefined && (
            <section aria-label="Sentence actions" className="mx-auto mb-3 max-w-3xl space-y-2 border-b border-bf-line/60 pb-3">
              <p className="line-clamp-2 text-xs text-bf-ink/60">{pickedText}</p>
              <div className="flex flex-wrap gap-1.5">
                <button onClick={() => toggleMark("highlight", picked)} aria-pressed={!!pickedNote} className={chip(!!pickedNote)}>
                  {pickedNote ? "Remove highlight" : "Highlight"}
                </button>
                <button onClick={() => setNoteDraft(noteDraft === null ? (pickedNote?.note ?? "") : null)} aria-pressed={noteDraft !== null} className={chip(noteDraft !== null)}>
                  {pickedNote?.note ? "Edit note" : "Add note"}
                </button>
                <button onClick={() => toggleMark("bookmark", picked)} aria-pressed={!!markAt("bookmark", picked)} className={chip(!!markAt("bookmark", picked))}>
                  {markAt("bookmark", picked) ? "Remove bookmark" : "Bookmark"}
                </button>
                <button onClick={() => setLookup(lookup.open ? { open: false } : { open: true })} aria-pressed={lookup.open} className={chip(lookup.open)}>
                  Define
                </button>
                <button onClick={() => setPicked(null)} aria-label="Close sentence actions" className={chip(false)}>
                  ✕
                </button>
              </div>
              {noteDraft !== null && (
                <div className="space-y-1.5">
                  <textarea
                    aria-label="Note"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    rows={2}
                    className="w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
                  />
                  <div className="flex gap-2">
                    <button onClick={() => saveNote(picked)} className="rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag">
                      Save note
                    </button>
                    <button onClick={() => setNoteDraft(null)} className={chip(false)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {lookup.open && (
                <div className="space-y-2">
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Words">
                    {wordsOf(pickedText).map((w) => (
                      <button key={w} onClick={() => define(w)} aria-pressed={lookup.word === w} className={chip(lookup.word === w)}>
                        {w}
                      </button>
                    ))}
                  </div>
                  {lookup.word && (
                    <div aria-label="Meaning" aria-live="polite" className="max-h-40 overflow-y-auto text-sm">
                      {lookup.state === "loading" && <p className="text-bf-ink/60">Looking up “{lookup.word}”…</p>}
                      {lookup.error && <p>{lookup.error}</p>}
                      {lookup.state === "ready" && !lookup.error && !lookup.found && <p className="text-bf-ink/70">No meaning found for “{lookup.word}”.</p>}
                      {lookup.found && (
                        <>
                          <p className="font-semibold">
                            {lookup.found.word} {lookup.found.phonetic && <span className="font-normal text-bf-ink/55">{lookup.found.phonetic}</span>}
                          </p>
                          <ol className="list-decimal space-y-0.5 pl-5">
                            {lookup.found.senses.map((sense, n) => (
                              <li key={n}>
                                {sense.part && <span className="italic text-bf-ink/55">{sense.part} </span>}
                                {sense.meaning}
                              </li>
                            ))}
                          </ol>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
          {offer !== null && sentences[offer] !== undefined && (
            <section aria-label="Scrolled away from your place" className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-2 border-b border-bf-line/60 pb-3">
              <p className="min-w-0 flex-1 truncate text-xs text-bf-ink/60">{sentences[offer]}</p>
              <button onClick={playFromOffer} className="rounded-lg bg-gold px-3 py-2 text-sm font-black text-bf-ontag transition hover:bg-amber-300">
                Play from here
              </button>
              <button onClick={backToPlace} className="rounded-lg bg-bf-s2 px-3 py-2 text-sm font-extrabold">
                Back to my place
              </button>
            </section>
          )}
          <div className="mx-auto grid max-w-3xl grid-cols-[1fr_2fr_1fr] gap-2">
            <button
              onClick={() => player.jump(state.index - 1)}
              aria-label="Previous sentence"
              className="rounded-xl border border-bf-line/60 py-3 text-sm font-semibold transition hover:border-gold/40"
            >
              Back
            </button>
            <button onClick={playing ? player.pause : player.play} className="rounded-xl bg-gold py-3 text-sm font-black text-bf-ontag transition hover:bg-amber-300">
              {playing ? "Pause" : "Play"}
            </button>
            <button
              onClick={() => player.jump(state.index + 1)}
              aria-label="Next sentence"
              className="rounded-xl border border-bf-line/60 py-3 text-sm font-semibold transition hover:border-gold/40"
            >
              Next
            </button>
          </div>
          <div className="mx-auto mt-2 grid max-w-3xl grid-cols-[1fr_auto_auto_1fr] items-center gap-2">
            <button
              onClick={() => goToChapter(chapter - 1)}
              disabled={chapter === 0}
              aria-label="Previous chapter"
              className="whitespace-nowrap rounded-lg bg-bf-s2 py-2 text-[13px] font-extrabold disabled:opacity-40"
            >
              ‹ Chapter
            </button>
            <select
              value={player.prefs.rate}
              onChange={(e) => player.choose({ rate: Number(e.target.value) })}
              aria-label="Playback speed"
              className="rounded-lg border border-bf-line/60 bg-bf-s1 px-2 py-2 text-[13px] text-bf-ink outline-none focus:border-gold/50"
            >
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
            <select
              value={!sleep ? "" : "chapterEnd" in sleep ? "chapter" : String(sleep.minutes)}
              onChange={(e) => chooseSleep(e.target.value)}
              aria-label="Sleep timer"
              className={`rounded-lg border bg-bf-s1 px-2 py-2 text-[13px] outline-none focus:border-gold/50 ${sleep ? "border-gold/50 text-gold" : "border-bf-line/60 text-bf-ink"}`}
            >
              <option value="">Sleep</option>
              {SLEEP_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {sleep && "until" in sleep && sleep.minutes === m ? `${sleepLeft} min left` : `${m} min`}
                </option>
              ))}
              <option value="chapter">Chapter end</option>
            </select>
            <button
              onClick={() => goToChapter(chapter + 1)}
              disabled={chapter + 1 >= book.chapters.length}
              aria-label="Next chapter"
              className="whitespace-nowrap rounded-lg bg-bf-s2 py-2 text-[13px] font-extrabold disabled:opacity-40"
            >
              Chapter ›
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
