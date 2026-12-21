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
  dialogueOn,
  setDialogue,
  keepPauseMark,
  loadMarks,
  loadPauseMarks,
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
import { Recording, searchRecordings } from "@/lib/librivox";
import type { ParsedBook } from "@/lib/epub";
import { usePlayer } from "@/lib/usePlayer";
import { skipPlace } from "@/lib/player";
import { DEFAULT_READING, ReadingPrefs, loadReadingPrefs, pageClass, readingClass, saveReadingPrefs } from "@/lib/readingPrefs";
import { MarksList } from "./MarksList";
import { MarksScreen, PANEL_KEY, useWide } from "./MarksScreen";
import { CarMode } from "./CarMode";
import { MoreControls, PlayerBar } from "./PlayerBar";
import { SentenceActions } from "./SentenceActions";
import { DisplaySettings, Finder, ListenMode, RecordingSection, VoiceSettings } from "./Settings";
import { SKIP_KEY, Sleep, loadSkipStep, summary } from "./ui";

const SETTLE_MS = 700; // how long your scrolling must stop before "Play from here" is offered
const COMMIT_EVERY_MS = 3 * 60_000; // while playing, the place is queued for syncing this often
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]); // Space plays or pauses
import { useWakeLock } from "@/lib/useWakeLock";
import { useMediaControls } from "@/lib/useMediaControls";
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
  // A pause from outside the app leaves a pause mark on the sentence being read.
  const markPause = useRef(() => {});
  const [dialogue, setDialogueState] = useState(true); // this book's dialogue-voice switch (read in an effect)
  const player = usePlayer(sentences, () => markPause.current(), dialogue);
  const { state } = player;
  // Where to start the chapter that is about to load, and whether to start speaking at once.
  const start = useRef({ index: 0, play: false });
  const currentRef = useRef<HTMLButtonElement>(null);
  const savedChapter = useRef<number | null>(null);
  // Which way the book is listened to on this device: read aloud by the Phonon voice, or a LibriVox recording.
  const [recording, setChosen] = useState<RecordingChoice | null>(null);
  const [mode, setMode] = useState<ListenMode>("speech");
  const [finder, setFinder] = useState<Finder | null>(null);
  // How the text looks, per device; read after mount. Reading and listening share one page.
  const [reading, setReading] = useState<ReadingPrefs>(DEFAULT_READING);
  const [doneNote, setDoneNote] = useState("");
  const textRef = useRef<HTMLParagraphElement>(null);
  // Highlights, notes and bookmarks (synced), and the sentence tapped last, whose actions show above the player.
  const [marks, setMarks] = useState<Mark[]>([]);
  const [pauses, setPauses] = useState<Mark[]>([]); // pause marks to sort
  const [marksOpen, setMarksOpen] = useState(false); // the Marks screen over the reader
  const wide = useWide();
  const [panelShown, setPanelShown] = useState(true); // the wide screen's marks panel (per device, read in an effect)
  const showPanel = (on: boolean) => {
    setPanelShown(on);
    localStorage.setItem(PANEL_KEY, on ? "1" : "0");
  };
  const [carOpen, setCarOpen] = useState(false);
  // Listen from the library: play once the chapter is loaded; the big Play stays until playing starts
  // (a browser that blocks sound without a tap needs it).
  const [listenAsk, setListenAsk] = useState(false);
  const triedListen = useRef(false); // Car mode, full screen
  const [moreOpen, setMoreOpen] = useState(false); // the ⋯ panel above the player bar
  const [step, setStep] = useState(3); // the skip step, per device (read in an effect)
  const [done, setDone] = useState<{ said: string; undo?: () => void } | null>(null); // "Bookmarked · Undo"
  const [picked, setPicked] = useState<number | null>(null);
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
    setStep(loadSkipStep());
    setDialogueState(dialogueOn(id));
    setPanelShown(localStorage.getItem(PANEL_KEY) !== "0");
    setMarks(loadMarks(id));
    setPauses(loadPauseMarks(id));
    // From the library: ?listen=1 (Continue's Listen) starts listening, ?marks=1 opens Marks.
    const ask = new URLSearchParams(window.location.search);
    if (ask.has("listen")) setListenAsk(true);
    if (ask.has("marks")) {
      setMarksOpen(true);
      setPanelShown(true);
    }
    if (ask.has("listen") || ask.has("marks")) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [id]);
  const latest = useRef({ chapter, status: player.state.status, index: player.state.index });
  latest.current = { chapter, status: player.state.status, index: player.state.index };
  markPause.current = () => {
    const { chapter: c, index } = latest.current;
    const text = book?.chapters[c]?.sentences[index];
    if (text === undefined) return;
    saveMark(id, { kind: "pause", chapter: c, sentence: index, text });
    setPauses(loadPauseMarks(id));
  };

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
    setPauses(loadPauseMarks(id));
    setDialogueState(dialogueOn(id));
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
  useEffect(() => {
    if (!listenAsk || triedListen.current || !book || state.key !== String(chapter)) return;
    triedListen.current = true;
    listenFrom.current = state.index;
    player.play();
  }, [listenAsk, book, state.key, chapter]); // eslint-disable-line react-hooks/exhaustive-deps
  // A sentence read to its end means sound is allowed: the big Play is done with.
  const listenFrom = useRef<number | null>(null);
  useEffect(() => {
    if (listenFrom.current !== null && state.index !== listenFrom.current) setListenAsk(false);
  }, [state.index]);
  useWakeLock(playing || carOpen); // Car mode keeps the screen on while open
  // The lock screen, car and media keys control the voice (a recording's own player has its own).
  const nowPlaying = book && mode === "speech" ? { title: book.title, artist: book.author, album: book.chapters[chapter]?.title ?? "" } : null;
  useMediaControls(nowPlaying, playing, { play: player.play, pause: () => (markPause.current(), player.pause()), back: () => skip(-step), next: () => skip(step) });

  const switchTo = (next: ListenMode) => {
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
  // Moves the place `step` sentences, into the previous or next chapter when it runs past this one;
  // playing carries on from there.
  const skip = (step: number) => {
    if (!book) return;
    const now = latest.current;
    const to = skipPlace({ chapter: now.chapter, sentence: now.index }, step, book.chapters.map((c) => c.sentences.length));
    if (to.chapter === now.chapter) return player.jump(to.sentence);
    start.current = { index: to.sentence, play: now.status === "playing" };
    setChapter(to.chapter);
  };
  // On a laptop: Space plays or pauses, ← and → move one skip step. Not while typing in a field, not
  // with a modifier (the browser's shortcuts), and Space on a button or link still presses it.
  const keys = useRef({ playing: false, play: player.play, pause: player.pause, skip, step, markNow: (_kind: "bookmark" | "highlight") => {} });
  keys.current = { playing: state.status === "playing", play: player.play, pause: player.pause, skip, step, markNow: (kind) => markNow(kind) };
  useEffect(() => {
    if (!book || mode !== "speech") return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || el?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      const k = keys.current;
      if (e.key === " ") {
        if (el?.closest?.("button, a, summary")) return;
        e.preventDefault();
        if (k.playing) k.pause();
        else k.play();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        k.skip(e.key === "ArrowLeft" ? -k.step : k.step);
      } else if (e.key === "b" || e.key === "h") {
        e.preventDefault();
        k.markNow(e.key === "b" ? "bookmark" : "highlight");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book, mode]);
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
    setPicked(i);
  };
  const toggleMark = (kind: MarkKind, i: number) => {
    if (markAt(kind, i)) removeMark(id, kind, chapter, i);
    else saveMark(id, { kind, chapter, sentence: i, text: sentences[i] });
    setMarks(loadMarks(id));
  };
  // One tap (🔖, or B / H on a laptop): mark the sentence being read, with Undo.
  const markNow = (kind: "bookmark" | "highlight") => {
    const i = state.index;
    if (sentences[i] === undefined) return;
    const name = kind === "bookmark" ? "Bookmarked" : "Highlighted";
    if (markAt(kind, i)) return setDone({ said: `Already ${name.toLowerCase()}` });
    saveMark(id, { kind, chapter, sentence: i, text: sentences[i] });
    setMarks(loadMarks(id));
    const at = chapter;
    setDone({
      said: name,
      undo: () => {
        removeMark(id, kind, at, i);
        setMarks(loadMarks(id));
        setDone(null);
      },
    });
  };
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 5000);
    return () => clearTimeout(t);
  }, [done]);
  const chooseStep = (n: number) => {
    setStep(n);
    localStorage.setItem(SKIP_KEY, String(n));
  };
  const saveNote = (i: number, note: string) => {
    saveMark(id, { kind: "highlight", chapter, sentence: i, text: sentences[i], note });
    setMarks(loadMarks(id));
  };
  // play: start listening there at once (the Marks screen); otherwise only move the place.
  const goToMark = (m: Mark, play = false) => {
    if (!book || m.chapter >= book.chapters.length) return;
    if (m.chapter === chapter) {
      player.jump(m.sentence);
      if (play) player.play();
    } else {
      start.current = { index: m.sentence, play };
      setChapter(m.chapter);
    }
  };
  const keepPause = (m: Mark, kind: "bookmark" | "highlight") => {
    keepPauseMark(id, m, kind);
    setMarks(loadMarks(id));
    setPauses(loadPauseMarks(id));
  };
  const dropPause = (m: Mark) => {
    removeMark(id, "pause", m.chapter, m.sentence);
    setPauses(loadPauseMarks(id));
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
    <RecordingSection recording={recording} mode={mode} finder={finder} onSwitch={switchTo} onFind={find} onClear={clear} onPick={pick} />
  );

  const chapterMarks = marks.filter((m) => m.chapter === chapter);
  const lit = new Map(chapterMarks.filter((m) => m.kind === "highlight").map((m) => [m.sentence, m]));
  const flagged = new Set(chapterMarks.filter((m) => m.kind === "bookmark").map((m) => m.sentence));
  const pickedText = picked !== null ? sentences[picked] : undefined;
  const pickedNote = picked !== null ? markAt("highlight", picked) : undefined;

  return (
    <main>
      <div className={`mx-auto max-w-3xl space-y-5 px-4 pb-44 pt-3 lg:px-8 lg:pt-7 ${wide && panelShown ? "xl:mr-[360px]" : ""}`}>
        <div className="flex items-center justify-between">
          <BackLink href="/books">Library</BackLink>
          {book && mode === "speech" && (
            <button onClick={() => setCarOpen(true)} className="ml-auto mr-2 rounded-lg bg-bf-s2 px-3 py-1.5 text-sm font-extrabold">
              Car mode
            </button>
          )}
          {book && (
            <button
              onClick={() => (wide ? showPanel(!panelShown) : setMarksOpen(true))}
              aria-expanded={wide ? panelShown : undefined}
              aria-label={pauses.length ? `Marks, ${pauses.length} to sort` : "Marks"}
              className="rounded-lg bg-bf-s2 px-3 py-1.5 text-sm font-extrabold"
            >
              Marks
              {pauses.length > 0 && <span className="ml-1.5 rounded-full bg-gold px-1.5 text-[11px] font-black text-bf-ontag">{pauses.length}</span>}
            </button>
          )}
        </div>
        {book && listenAsk && !playing && mode === "speech" && (
          <button
            onClick={() => {
              setListenAsk(false);
              player.play();
            }}
            aria-label="Start listening"
            className="fixed inset-x-6 top-1/3 z-30 rounded-3xl bg-gold py-8 text-3xl font-black text-bf-ontag shadow-lg lg:left-[260px]">
            Play
          </button>
        )}
        {book && carOpen && (
          <CarMode
            title={book.title}
            sentence={sentences[state.index] ?? ""}
            playing={playing}
            step={step}
            onPlay={player.play}
            onPause={player.pause}
            onBack={() => skip(-step)}
            onForward={() => skip(step)}
            onMark={() => markPause.current()}
            onExit={() => setCarOpen(false)}
          />
        )}
        {book && (wide ? panelShown : marksOpen) && (
          <MarksScreen
            panel={wide}
            book={book}
            place={{ chapter, text: sentences[state.index] ?? "" }}
            marks={marks}
            pauses={pauses}
            exported={exported}
            onBack={() => (wide ? showPanel(false) : setMarksOpen(false))}
            onResume={() => {
              setMarksOpen(false);
              player.play();
            }}
            onPlay={(m) => {
              setMarksOpen(false);
              goToMark(m, true);
            }}
            onKeep={keepPause}
            onDrop={dropPause}
            onRemove={forget}
            onSave={saveExport}
            onCopy={copyExport}
          />
        )}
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
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-bf-line/60 bg-bf-s1 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:left-[220px]">
          <section aria-label="More" className={`mx-auto mb-3 max-h-[60vh] max-w-3xl space-y-3 overflow-y-auto border-b border-bf-line/60 pb-3 ${moreOpen ? "" : "hidden"}`}>
            <MoreControls
              chapters={book.chapters.map((c) => c.title)}
              chapter={chapter}
              onChapter={goToChapter}
              sleep={sleep}
              sleepLeft={sleepLeft}
              onSleep={chooseSleep}
              step={step}
              onStep={chooseStep}
              dialogue={dialogue}
              onDialogue={(on) => {
                setDialogue(id, on);
                setDialogueState(on);
              }}
            />

                <div className="space-y-2">
                  <details className="group">
                    <summary className={summary}>Display</summary>
                    <DisplaySettings reading={reading} choose={choose} />
                  </details>

                  <details className="group">
                    <summary className={summary}>Voice &amp; recording</summary>
                    <VoiceSettings player={player}>{recordingSection}</VoiceSettings>
                  </details>

                  <details className="group">
                    <summary className={summary}>Notes &amp; bookmarks{marks.length ? ` (${marks.length})` : ""}{pauses.length ? ` · ${pauses.length} to sort` : ""}</summary>
                    <MarksList book={book} marks={marks} pauses={pauses} onKeep={keepPause} onDrop={dropPause} exported={exported} onGo={goToMark} onRemove={forget} onSave={saveExport} onCopy={copyExport} />
                  </details>
                </div>
          </section>
          {done && (
            <p role="status" className="mx-auto mb-2 flex max-w-3xl items-center gap-3 text-sm">
              {done.said}
              {done.undo && (
                <button onClick={done.undo} className="font-bold text-gold">
                  Undo
                </button>
              )}
            </p>
          )}
          {picked !== null && pickedText !== undefined && (
            <SentenceActions
              key={`${chapter}:${picked}`}
              text={pickedText}
              highlight={pickedNote}
              bookmarked={!!markAt("bookmark", picked)}
              onHighlight={() => toggleMark("highlight", picked)}
              onBookmark={() => toggleMark("bookmark", picked)}
              onSaveNote={(note) => saveNote(picked, note)}
              onClose={() => setPicked(null)}
            />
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
          <PlayerBar
            playing={playing}
            onPlay={player.play}
            onPause={player.pause}
            step={step}
            onBack={() => skip(-step)}
            onForward={() => skip(step)}
            rate={player.prefs.rate}
            onRate={(rate) => player.choose({ rate })}
            onBookmark={() => markNow("bookmark")}
            moreOpen={moreOpen}
            onMore={() => setMoreOpen((o) => !o)}
          />
        </div>
      )}
    </main>
  );
}
