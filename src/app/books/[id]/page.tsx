"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { RecordingPlayer } from "./RecordingPlayer";
import { BookFileError, loadPosition, openBook, savePosition } from "@/lib/books";
import { sendToPlanner } from "@/lib/booksPlanner";
import { RecordingChoice, commitPosition, loadRecording, pushPosition, setBookSizes, setFinished, setRecording, syncBooks, useBooksSync } from "@/lib/booksDoc";
import { Recording, formatDuration, searchRecordings } from "@/lib/librivox";
import type { ParsedBook } from "@/lib/epub";
import { usePlayer } from "@/lib/usePlayer";
import { BookView, DEFAULT_READING, ReadingPrefs, SPACINGS, Spacing, TEXT_SIZES, loadReadingPrefs, loadView, readingClass, saveReadingPrefs, saveView } from "@/lib/readingPrefs";

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40 ${on ? "border-gold/50 bg-gold/15 text-gold" : "border-bf-line/60 text-bf-ink/70 hover:border-bf-ink/25"}`;
const SETTLE_MS = 700; // how long scrolling must stop before the sentence on screen becomes your place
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
  // Listen (voice settings) or Read (a calmer page for reading along), per device; read after mount.
  const [view, setViewState] = useState<BookView>("listen");
  const [reading, setReading] = useState<ReadingPrefs>(DEFAULT_READING);
  const [doneNote, setDoneNote] = useState("");
  const textRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    setViewState(loadView());
    setReading(loadReadingPrefs());
  }, []);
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
      start.current = { index: 0, play: true };
      setChapter(chapter + 1);
    } else setFinished(id, true);
  }, [id, book, chapter, state.status, state.key]);
  // Listening again to a finished book puts it back among the books being read.
  useEffect(() => {
    if (state.status === "playing") setFinished(id, false);
  }, [id, state.status]);

  // Braces matter: some browsers return a Promise from scrollIntoView, and an effect must return nothing or a function.
  // In the reading view the page only follows the voice while it plays: there, your scrolling moves your place.
  useEffect(() => {
    if (view === "read" && state.status !== "playing") return;
    currentRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [state.index, state.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (view === "read") currentRef.current?.scrollIntoView?.({ block: "center" });
  }, [view, book]);

  // Reading view: when you stop scrolling, the first sentence in the middle band of the screen becomes
  // your place (saved and synced like any other), so Play starts where you are reading.
  useEffect(() => {
    const text = textRef.current;
    if (view !== "read" || !text || typeof IntersectionObserver === "undefined") return;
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const now = latest.current;
        if (now.status === "playing" || !visible.size) return;
        const top = Math.min(...visible);
        if (top !== now.index) player.jump(top);
      }, SETTLE_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [view, book, chapter, sentences.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const setView = (next: BookView) => {
    setViewState(next);
    saveView(next);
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

  return (
    <main>

      <div className="mx-auto max-w-3xl space-y-5 px-4 pb-44 pt-3 max-lg:pb-64lg:px-8 lg:pt-7">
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
            {mode === "speech" && (
              <div className="flex gap-2" role="group" aria-label="View">
                {(["listen", "read"] as const).map((v) => (
                  <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={chip(view === v)}>
                    {v === "listen" ? "Listen" : "Read"}
                  </button>
                ))}
              </div>
            )}
            {(mode === "recording" || view === "listen") && (
              <section aria-label="Recording" className="space-y-3 rounded-2xl bg-bf-s1 p-3">
                {recording ? (
                  <>
                    <p className="text-sm">
                      <span className="text-bf-ink/55">Recording: </span>
                      {recording.title}
                    </p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Listen with">
                      {(["speech", "recording"] as const).map((m) => (
                        <button
                          key={m}
                          onClick={() => switchTo(m)}
                          aria-pressed={mode === m}
                          className={`rounded-full border px-3 py-1.5 text-sm transition ${
                            mode === m ? "border-gold/50 bg-gold/15 text-gold" : "border-bf-line/60 text-bf-ink/70 hover:border-bf-ink/25"
                          }`}
                        >
                          {m === "speech" ? "Read aloud" : "The recording"}
                        </button>
                      ))}
                      <button onClick={find} className="rounded-full border border-bf-line/60 px-3 py-1.5 text-sm text-bf-ink/70 hover:border-bf-ink/25">
                        Change recording
                      </button>
                      <button onClick={clear} className="rounded-full border border-bf-line/60 px-3 py-1.5 text-sm text-bf-ink/70 hover:border-bf-ink/25">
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
            )}
            {mode === "recording" && recording && (
              <RecordingPlayer recordingId={recording.id} section={chapter} onSection={onSection} rate={player.prefs.rate} onRate={(rate) => player.choose({ rate })} />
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
                {view === "listen" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="voice-model" className="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">
                        Model
                      </label>
                      <select
                        id="voice-model"
                        value={player.model}
                        onChange={(e) => player.choose({ model: e.target.value === "own" ? "own" : "31m" })}
                        className="mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
                      >
                        <option value="31m">Phonon 31M</option>
                        <option value="own" disabled={!player.hasOwn}>
                          {player.hasOwn ? "Your model files" : "Your model files (add them in Voice test)"}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="voice" className="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">
                        Voice
                      </label>
                      <select
                        id="voice"
                        value={player.prefs.voice}
                        onChange={(e) => player.choose({ voice: e.target.value })}
                        className="mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
                      >
                        {player.voices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="dialogue-voice" className="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">
                        Dialogue voice
                      </label>
                      <select
                        id="dialogue-voice"
                        value={player.prefs.dialogue ?? ""}
                        onChange={(e) => player.choose({ dialogue: e.target.value || null })}
                        className="mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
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
                      <span className="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">Speed</span>
                      <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Speed">
                        {RATES.map((r) => (
                          <button
                            key={r}
                            onClick={() => player.choose({ rate: r })}
                            aria-pressed={player.prefs.rate === r}
                            className={`rounded-full border px-3 py-1.5 text-sm transition ${
                              player.prefs.rate === r ? "border-gold/50 bg-gold/15 text-gold" : "border-bf-line/60 text-bf-ink/70 hover:border-bf-ink/25"
                            }`}
                          >
                            {r}×
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
                {view === "listen" && (
                  // A plain link, so the voice test loads fresh with its own headers.
                  <a href="/books/voice-test" className="inline-block text-xs text-bf-ink/60 underline">
                    Add your model files or compare voices
                  </a>
                )}
                {view === "read" && (
                  <section aria-label="Reading settings" className="flex flex-wrap items-center gap-2 text-sm">
                    <button onClick={() => choose({ size: reading.size - 1 })} disabled={reading.size === 0} aria-label="Smaller text" className={chip(false)}>
                      A−
                    </button>
                    <button onClick={() => choose({ size: reading.size + 1 })} disabled={reading.size === TEXT_SIZES.length - 1} aria-label="Larger text" className={chip(false)}>
                      A+
                    </button>
                    <span className="mx-1 h-5 w-px bg-bf-line/60" aria-hidden />
                    {(Object.keys(SPACINGS) as Spacing[]).map((sp) => (
                      <button key={sp} onClick={() => choose({ spacing: sp })} aria-pressed={reading.spacing === sp} className={chip(reading.spacing === sp)}>
                        {sp === "compact" ? "Compact" : sp === "normal" ? "Normal" : "Airy"}
                      </button>
                    ))}
                    <span className="mx-1 h-5 w-px bg-bf-line/60" aria-hidden />
                    {(["serif", "sans"] as const).map((f) => (
                      <button key={f} onClick={() => choose({ font: f })} aria-pressed={reading.font === f} className={chip(reading.font === f)}>
                        {f === "serif" ? "Serif" : "Sans"}
                      </button>
                    ))}
                  </section>
                )}
                <label htmlFor="chapter" className="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">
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
                <p ref={textRef} className={`${view === "read" ? readingClass(reading) : "font-serif text-lg leading-relaxed"} text-bf-ink/90`} aria-label="Chapter text">
                  {sentences.map((s, i) => {
                    const current = i === state.index && state.key === String(chapter);
                    return (
                      <span key={i}>
                        <button
                          ref={current ? currentRef : undefined}
                          data-i={i}
                          onClick={() => player.jump(i)}
                          aria-current={current ? "true" : undefined}
                          className={`rounded px-0.5 text-left transition ${
                            !current ? "hover:bg-bf-ink/10" : view === "read" && !playing ? "bg-gold/15 underline decoration-gold/60 underline-offset-4" : "bg-gold text-bf-ontag"
                          }`}
                        >
                          {s}
                        </button>{" "}
                      </span>
                    );
                  })}
                </p>
                {view === "read" &&
                  (chapter + 1 < book.chapters.length ? (
                    <button
                      onClick={() => {
                        start.current = { index: 0, play: false };
                        setChapter(chapter + 1);
                        window.scrollTo?.({ top: 0 });
                      }}
                      className="w-full rounded-2xl bg-bf-s2 px-4 py-3 text-sm font-extrabold"
                    >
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
                  ))}
              </>
            )}
          </>
        )}
      </div>

      {book && mode === "speech" && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-bf-line/60 bg-bf-s1/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 max-lg:bottom-[70px] max-lg:pb-3 lg:left-[220px]">
          <div className="mx-auto grid max-w-3xl grid-cols-[1fr_2fr_1fr] gap-2">
            <button
              onClick={() => player.jump(state.index - 1)}
              aria-label="Previous sentence"
              className="rounded-xl border border-bf-line/60 py-3 text-sm font-semibold transition hover:border-gold/40"
            >
              Back
            </button>
            <button
              onClick={playing ? player.pause : player.play}
              className="rounded-xl bg-gold py-3 text-sm font-black text-bf-ontag transition hover:bg-amber-300"
            >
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
          <div className="mx-auto mt-2 grid max-w-3xl grid-cols-[1fr_auto_1fr] items-center gap-2">
            <button
              onClick={() => goToChapter(chapter - 1)}
              disabled={chapter === 0}
              aria-label="Previous chapter"
              className="rounded-lg bg-bf-s2 py-2 text-[13px] font-extrabold disabled:opacity-40"
            >
              Prev chapter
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
            <button
              onClick={() => goToChapter(chapter + 1)}
              disabled={chapter + 1 >= book.chapters.length}
              aria-label="Next chapter"
              className="rounded-lg bg-bf-s2 py-2 text-[13px] font-extrabold disabled:opacity-40"
            >
              Next chapter
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
