"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { RecordingPlayer } from "./RecordingPlayer";
import { BookFileError, loadPosition, openBook, placeNow, saveMode, savePosition, savedMode, updatePlaces } from "@/lib/books/books";
import { sendToPlanner } from "@/lib/books/booksPlanner";
import {
  Mark,
  MarkKind,
  RecordingChoice,
  commitPosition,
  dialogueOn,
  hasOldPlaces,
  setDialogue,
  keepPauseMark,
  loadMarks,
  loadPauseMarks,
  loadRecording,
  bookRate,
  loadSayings,
  removeSharedSaying,
  saveSharedSaying,
  sayingsFor,
  setBookRate,
  loadShelf,
  pushPosition,
  removeMark,
  removeSaying,
  saveMark,
  saveSaying,
  setBookSizes,
  setFinished,
  setRecording,
  syncBooks,
  useBooksSync,
} from "@/lib/books/booksDoc";
import { exportName, marksMarkdown } from "@/lib/books/bookMarks";
import { Recording, searchRecordings } from "@/lib/books/librivox";
import type { ParsedBook } from "@/lib/books/epub";
import { paragraphsOf, pausesOf } from "@/lib/books/paragraphs";
import { usePlayer } from "@/lib/books/usePlayer";
import { type Place, nextRate, skipPlace, stepRate } from "@/lib/books/player";
import { type RecentPlace, addRecent, isNear, loadRecent, saveRecent } from "@/lib/books/recentPlaces";
import { DEFAULT_TRACK, type TrackAction, type TrackButtons, loadTrackButtons, saveTrackButtons } from "@/lib/books/trackButtons";
import { articleQueue, nextInQueue } from "@/lib/books/articleQueue";
import { artworkOf, coverOf } from "@/lib/books/bookCovers";
import type { ScopedSaying } from "@/lib/books/sayings";
import { beep } from "@/lib/books/loudness";
import { bookTimeLeft, formatLeft } from "@/lib/books/timeLeft";
import { DEFAULT_READING, ReadingPrefs, loadReadingPrefs, pageClass, readingClass, saveReadingPrefs } from "@/lib/books/readingPrefs";
import { Plank } from "../Shelf";
import { useMinWidth } from "../useMinWidth";
import { ChapterRail } from "./ChapterRail";
import { MarginMarks } from "./MarginMarks";
import { MarksScreen, PANEL_KEY, SORT_CONTEXT, useWide } from "./MarksScreen";
import { MiniPlayer, useMiniPlayer } from "./MiniPlayer";
import { CarMode } from "./CarMode";
import { PictureScreen, PictureView, usePictures } from "./Pictures";
import { MoreControls, PlayerBar, sleepValue } from "./PlayerBar";
import { SentenceActions } from "./SentenceActions";
import { DisplaySettings, Finder, ListenMode, RecordingSection, SayItLike, VoiceSettings } from "./Settings";
import { ClutterSwitch, RecentPlaces, TrackButtonSettings } from "./ListenSettings";
import { SKIP_KEY, Sleep, loadSkipStep, row } from "./ui";

const SETTLE_MS = 700; // how long your scrolling must stop before "Play from here" is offered
const COMMIT_EVERY_MS = 3 * 60_000; // while playing, the place is queued for syncing this often
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]); // Space plays or pauses
// After a break this long, Play starts CONTEXT_BACK sentences before your place, so you pick the thread up.
export const BREAK_MS = 10 * 60_000;
export const CONTEXT_BACK = 3;
const JUMPS_TOGETHER_MS = 10_000; // jumps this close together are one: only the place before the first is kept
const CAR_SLEEPS = ["", "15", "30", "chapter"]; // what Car mode's sleep button goes through
const FADE_MS = 10_000; // the sleep timer fades the voice out over its last seconds
const HINT_KEY = "books-keys-hint-v1"; // "0" once the laptop's key hint is dismissed
import { useWakeLock } from "@/lib/useWakeLock";
import { useMediaControls } from "@/lib/books/useMediaControls";
import { FrameIconSvg } from "@/components/AppFrame";

// "2 days ago", "an hour ago", "25 minutes ago".
function agoText(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} minutes ago`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? "an hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

export default function BookPage() {
  const params = useParams<{ id: string }>();
  // The book shown: the address's, until the article queue moves on to the next one in this page.
  const [id, setId] = useState(params.id);
  useEffect(() => setId(params.id), [params.id]);
  const [book, setBook] = useState<ParsedBook | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "missing" | "ready">("loading");
  const [fetching, setFetching] = useState<{ done: number; total: number } | null>(null); // the file coming from online storage
  const [openError, setOpenError] = useState("");
  const [chapter, setChapter] = useState(0);
  const sentences = book?.chapters[chapter]?.sentences ?? [];
  // A pause from outside the app leaves a pause mark on the sentence being read.
  const markPause = useRef(() => {});
  const [dialogue, setDialogueState] = useState(true); // this book's dialogue-voice switch (read in an effect)
  const [sayings, setSayings] = useState<ScopedSaying[]>([]); // the "say it like" words that count here (read in an effect)
  const [ownRate, setOwnRate] = useState<number | undefined>(undefined); // this book's speed (read in an effect)
  const notes = book?.chapters[chapter]?.notes; // the author's notes, shown when their sentence is tapped
  const paragraphs = useMemo(() => paragraphsOf(book?.chapters[chapter]), [book, chapter]);
  const { pictures, enlarged, enlarge, closePicture } = usePictures(id, book, chapter);
  const pausesAfter = useMemo(() => pausesOf(book?.chapters[chapter]), [book, chapter]);
  const player = usePlayer(sentences, () => markPause.current(), dialogue, sayings, pausesAfter, ownRate);
  const { state } = player;
  // Where to start the chapter that is about to load, and whether to start speaking at once.
  const start = useRef({ index: 0, play: false });
  const currentRef = useRef<HTMLSpanElement>(null);
  const savedChapter = useRef<number | null>(null);
  // Which way the book is listened to on this device: read aloud by the Phonon voice, or a LibriVox recording.
  const [recording, setChosen] = useState<RecordingChoice | null>(null);
  const [mode, setMode] = useState<ListenMode>("speech");
  const [finder, setFinder] = useState<Finder | null>(null);
  // How the text looks, per device; read after mount. Reading and listening share one page.
  const [reading, setReading] = useState<ReadingPrefs>(DEFAULT_READING);
  const [doneNote, setDoneNote] = useState("");
  const textRef = useRef<HTMLDivElement>(null);
  // Highlights, notes and bookmarks (synced), and the sentence tapped last, whose actions show above the player.
  const [marks, setMarks] = useState<Mark[]>([]);
  const [pauses, setPauses] = useState<Mark[]>([]); // pause marks to sort
  const [marksOpen, setMarksOpen] = useState(false); // the Marks screen over the reader
  const wide = useWide();
  const laptop = useMinWidth(1024);
  const [panelShown, setPanelShown] = useState(false); // the wide screen's marks panel (per device, read in an effect); closed, marks sit in the margin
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
  const [voiceOpen, setVoiceOpen] = useState(false); // its Voice & recording fold
  const [sayDraft, setSayDraft] = useState(""); // a word sent to Say it like from a word chip
  const [sorting, setSorting] = useState<Mark | null>(null); // the pause mark being heard on the Marks screen
  // Listening picked up after a break: from where, and how long ago you stopped ("Started 3 sentences back").
  const [rewound, setRewound] = useState<{ from: number; chapter: number; ago: number } | null>(null);
  const lastHeard = useRef<number | null>(null); // when you last stopped listening (on open: when the place was saved)
  const [queueMode, setQueueMode] = useState(false); // opened by the library's Play all: articles follow one another
  const queuePlay = useRef(false); // the next book opened by the queue starts playing
  const openAt = useRef<{ chapter: number; sentence: number; old: boolean } | null>(null); // ?at=c:s (from Highlights; &old=1: in the old numbering)
  const [hint, setHint] = useState(false); // the laptop's key hint (per device, read in an effect)
  const [artwork, setArtwork] = useState<{ src: string; type: string } | undefined>(undefined);
  const [step, setStep] = useState(3); // the skip step, per device (read in an effect)
  const [done, setDone] = useState<{ said: string; undo?: () => void; undoName?: string } | null>(null); // "Bookmarked · Undo", "Moved · Go back"
  const [recent, setRecent] = useState<RecentPlace[]>([]); // where you were before your last jumps (per device, read in an effect)
  const lastJump = useRef(0);
  const [track, setTrack] = useState<TrackButtons>(DEFAULT_TRACK); // what Previous and Next do (per device, read in an effect)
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
    setTrack(loadTrackButtons());
    setRecent(loadRecent(id));
    lastJump.current = 0;
    setDone(null);
    setDialogueState(dialogueOn(id));
    setSayings(sayingsFor(id));
    setOwnRate(bookRate(id));
    setPanelShown(localStorage.getItem(PANEL_KEY) === "1");
    setHint(localStorage.getItem(HINT_KEY) !== "0");
    setMarks(loadMarks(id));
    setPauses(loadPauseMarks(id));
    setSorting(null);
    setRewound(null);
    // From the library: ?listen=1 (Continue's Play from my place) starts listening, ?marks=1 opens Marks,
    // ?queue=1 (Play all) plays the article queue, ?at=c:s (Highlights) opens at a sentence and plays.
    const ask = new URLSearchParams(window.location.search);
    if (ask.has("listen")) setListenAsk(true);
    if (ask.has("queue")) setQueueMode(true);
    const at = ask.get("at")?.match(/^(\d+):(\d+)$/);
    if (at) {
      openAt.current = { chapter: Number(at[1]), sentence: Number(at[2]), old: ask.has("old") };
      setListenAsk(true);
    }
    if (ask.has("marks")) {
      setMarksOpen(true);
      setPanelShown(true);
    }
    if (ask.has("listen") || ask.has("marks") || ask.has("at")) window.history.replaceState(window.history.state, "", window.location.pathname + (ask.has("queue") ? "?queue=1" : ""));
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
    const opened = async () => {
      const b = await open();
      const asked = openAt.current;
      if (b && asked?.old) openAt.current = { ...(await placeNow(id, b, asked)), old: false };
      return b;
    };
    opened().then(
      (b) => {
        setFetching(null);
        // Opening may have moved them to the new numbering.
        setMarks(loadMarks(id));
        setPauses(loadPauseMarks(id));
        const saved = loadPosition(id);
        const asked = openAt.current;
        openAt.current = null;
        const chosen = loadRecording(id);
        const recorded = !!chosen && savedMode(id) === "recording"; // its sections can outnumber the chapters
        const at = b && asked && asked.chapter < b.chapters.length ? asked : b && saved && (recorded || saved.chapter < b.chapters.length) ? saved : undefined;
        // A place saved a while ago is a break: the first Play picks the thread up a few sentences back.
        lastHeard.current = saved && !asked ? saved.updatedAt : null;
        start.current = { index: at?.sentence ?? 0, play: queuePlay.current };
        queuePlay.current = false;
        setChapter(at?.chapter ?? (recorded ? 0 : (b?.start ?? 0)));
        setBook(b);
        setLoadState(b ? "ready" : "missing");
        if (b) setBookSizes(id, b.chapters.map((c) => c.sentences.length));
        setChosen(chosen);
        setMode(recorded ? "recording" : "speech");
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
    if (wasPlaying.current && state.status !== "playing") lastHeard.current = Date.now();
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
  const followSync = () => {
    setMarks(loadMarks(id));
    setPauses(loadPauseMarks(id));
    setDialogueState(dialogueOn(id));
    setSayings(sayingsFor(id));
    setOwnRate(bookRate(id));
    const chosen = loadRecording(id);
    setChosen(chosen);
    if (!chosen) setMode("speech");
    const saved = loadPosition(id);
    const now = latest.current;
    if (!saved || now.status === "playing" || (saved.chapter === now.chapter && saved.sentence === now.index)) return;
    keepPlace(saved, false);
    if (saved.chapter === now.chapter) player.jump(saved.sentence);
    else {
      start.current = { index: saved.sentence, play: false };
      setChapter(saved.chapter);
    }
  };
  const follow = useRef(followSync);
  follow.current = followSync;
  const openId = useRef(id);
  openId.current = id;
  useBooksSync(() => {
    // A device that hasn't been reloaded yet still sends the old numbering: move it before following it.
    if (!book || !hasOldPlaces(id)) return followSync();
    void updatePlaces(id, book).then(() => openId.current === id && follow.current());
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
    } else {
      setFinished(id, true);
      if (queueMode) playNext();
    }
  }, [id, book, chapter, state.status, state.key]); // eslint-disable-line react-hooks/exhaustive-deps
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
  // Pictures arriving above your place push it down, so go back to it (at a chapter's start, stay at the top).
  useEffect(() => {
    if (pictures && latest.current.index > 0 && offerRef.current === null) currentRef.current?.scrollIntoView?.({ block: "center" });
  }, [pictures]);
  // A new chapter closes the sentence actions.
  useEffect(() => {
    setPicked(null);
  }, [chapter]);

  // Sleep timer: pause when the time is up (and show the minutes left meanwhile).
  // Over its last FADE_MS the voice fades out, and the countdown shows seconds.
  useEffect(() => {
    if (!sleep || !("until" in sleep)) return;
    const tick = setInterval(() => setClock((n) => n + 1), 30_000);
    let fading: ReturnType<typeof setInterval> | undefined;
    const fade = setTimeout(() => {
      fading = setInterval(() => {
        setClock((n) => n + 1);
        player.setVolume((sleep.until - Date.now()) / FADE_MS);
      }, 250);
    }, Math.max(0, sleep.until - FADE_MS - Date.now()));
    const stop = setTimeout(() => {
      player.pause();
      player.setVolume(1);
      setSleep(null);
    }, Math.max(0, sleep.until - Date.now()));
    return () => {
      clearInterval(tick);
      clearTimeout(fade);
      clearInterval(fading);
      clearTimeout(stop);
      player.setVolume(1);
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
    keepPlace({ chapter, sentence: offer });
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
  // Play, from wherever it is pressed (the bar, Space, the lock screen, Car mode, Resume): after a break of
  // BREAK_MS it starts CONTEXT_BACK sentences before your place and says so, with "My exact place".
  // Jumps to a chosen sentence (a mark, "Play from here") don't come through here.
  const startPlaying = () => {
    const now = latest.current;
    const since = lastHeard.current;
    lastHeard.current = null;
    if (since !== null && Date.now() - since >= BREAK_MS && now.index > 0 && now.status !== "playing") {
      player.jump(Math.max(0, now.index - CONTEXT_BACK));
      setRewound({ from: now.index, chapter: now.chapter, ago: Date.now() - since });
    }
    player.play();
  };
  // The notice goes once your exact place is reached, or after a while.
  useEffect(() => {
    if (!rewound) return;
    if (rewound.chapter !== chapter || state.index >= rewound.from) return setRewound(null);
    const t = setTimeout(() => setRewound(null), 20_000);
    return () => clearTimeout(t);
  }, [rewound, chapter, state.index]);
  useEffect(() => {
    if (!listenAsk || triedListen.current || !book || state.key !== String(chapter)) return;
    triedListen.current = true;
    listenFrom.current = state.index;
    startPlaying();
  }, [listenAsk, book, state.key, chapter]); // eslint-disable-line react-hooks/exhaustive-deps
  // A sentence read to its end means sound is allowed: the big Play is done with.
  const listenFrom = useRef<number | null>(null);
  useEffect(() => {
    if (listenFrom.current !== null && state.index !== listenFrom.current) setListenAsk(false);
  }, [state.index]);
  useWakeLock(playing || carOpen); // Car mode keeps the screen on while open
  // The cover (or the drawn tile) for the lock screen and the car display.
  useEffect(() => {
    if (!book) return;
    let url = "";
    let live = true;
    void artworkOf(id, book.title).then((blob) => {
      if (!blob || !live) return;
      url = URL.createObjectURL(blob);
      setArtwork({ src: url, type: blob.type || "image/png" });
    });
    return () => {
      live = false;
      setArtwork(undefined);
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, book]);
  // The book's own cover for the player (without one, a tile is drawn).
  const [cover, setCover] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!book) return;
    let url = "";
    let live = true;
    void coverOf(id).then((blob) => {
      if (!blob || !live) return;
      url = URL.createObjectURL(blob);
      setCover(url);
    });
    return () => {
      live = false;
      setCover(undefined);
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, book]);
  // The lock screen, car and media keys control the voice (a recording's own player has its own).
  const nowPlaying = book && mode === "speech" ? { title: book.title, artist: book.author, album: book.chapters[chapter]?.title ?? "", artwork } : null;
  useMediaControls(nowPlaying, playing, { play: startPlaying, pause: () => (markPause.current(), player.pause()), back: () => skip(-step), forward: () => skip(step), previous: () => pressTrack(track.previous, -1), next: () => pressTrack(track.next, 1) });

  // The article queue (Play all): the next unfinished article opens in this page and plays, so listening
  // carries on with the screen locked.
  const nextArticle = queueMode ? nextInQueue(articleQueue([...loadShelf().reading, ...loadShelf().finished]), id) : null;
  const playNext = () => {
    const next = nextInQueue(articleQueue([...loadShelf().reading, ...loadShelf().finished]), id);
    if (!next) return setQueueMode(false);
    queuePlay.current = true;
    savedChapter.current = null;
    setBook(null);
    setLoadState("loading");
    setChapter(0);
    window.history.replaceState(null, "", `/books/${next.entry.id}?queue=1`);
    setId(next.entry.id);
  };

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
  // Goes to a place, in this chapter or another. `play`: start (or carry on) speaking there.
  const moveTo = (to: Place, play: boolean) => {
    if (to.chapter === latest.current.chapter) {
      player.jump(to.sentence);
      if (play) player.play();
    } else {
      start.current = { index: to.sentence, play };
      setChapter(to.chapter);
    }
  };
  // Called before every jump to `to`: keeps the place being left in Recent places and, for a far jump,
  // offers the way back at once.
  const keepPlace = (to: Place, offerBack = true) => {
    const now = latest.current;
    const from = { chapter: now.chapter, sentence: now.index };
    if (!book || mode !== "speech" || (from.chapter === to.chapter && from.sentence === to.sentence)) return;
    const at = Date.now();
    const again = at - lastJump.current < JUMPS_TOGETHER_MS;
    lastJump.current = at;
    const list = loadRecent(id);
    const next = again && list.length ? list : addRecent(list, { ...from, at });
    if (next !== list) saveRecent(id, next);
    setRecent(next);
    const wasPlaying = now.status === "playing";
    if (offerBack && !isNear(next[0], to)) setDone({ said: "Moved", undoName: "Go back", undo: () => goBack(next[0], wasPlaying) });
  };
  // Back to a recent place; the place being left takes its spot in the list.
  const goBack = (place: RecentPlace, play: boolean) => {
    const now = latest.current;
    const others = loadRecent(id).filter((p) => p.chapter !== place.chapter || p.sentence !== place.sentence);
    const next = addRecent(others, { chapter: now.chapter, sentence: now.index, at: Date.now() });
    saveRecent(id, next);
    setRecent(next);
    lastJump.current = 0;
    setDone(null);
    moveTo(place, play || now.status === "playing");
  };
  // Previous or Next pressed on a car, a headset or the lock screen.
  const pressTrack = (action: TrackAction, by: -1 | 1) => {
    if (action === "skip") return skip(by * step);
    if (action === "mark") return markWithBeep();
    const to = { chapter: chapter + by, sentence: 0 };
    if (!book?.chapters[to.chapter]) return;
    keepPlace(to);
    moveTo(to, latest.current.status === "playing");
  };
  const chooseTrack = (change: Partial<TrackButtons>) => {
    const next = { ...track, ...change };
    setTrack(next);
    saveTrackButtons(next);
  };
  // Moves the place `step` sentences, into the previous or next chapter when it runs past this one;
  // playing carries on from there.
  const skip = (step: number) => {
    if (!book) return;
    const now = latest.current;
    const to = skipPlace({ chapter: now.chapter, sentence: now.index }, step, book.chapters.map((c) => c.sentences.length));
    keepPlace(to, false);
    if (to.chapter === now.chapter) return player.jump(to.sentence);
    moveTo(to, now.status === "playing");
  };
  // On a laptop: Space plays or pauses, ← and → move one skip step. Not while typing in a field, not
  // with a modifier (the browser's shortcuts), and Space on a button or link still presses it.
  // M leaves a pause mark without pausing, [ and ] change speed, P pops out the mini player.
  const chooseRate = (rate: number) => {
    setBookRate(id, rate);
    setOwnRate(rate);
  };
  const makeUsual = () => player.choose({ rate: player.rate });
  const nudgeRate = (by: -1 | 1) => chooseRate(nextRate(player.rate, by));
  const markLater = () => {
    markPause.current();
    setDone({ said: "Marked for later" });
  };
  // Marked without looking (a car or headset button, Car mode): a beep says it worked.
  const markWithBeep = () => {
    markLater();
    beep();
  };
  const keys = useRef({ playing: false, play: startPlaying, pause: player.pause, skip, step, markNow: (_kind: "bookmark" | "highlight") => {}, markLater, nudgeRate, popOut: () => {} });
  keys.current = {
    playing: state.status === "playing",
    play: startPlaying,
    pause: player.pause,
    skip,
    step,
    markNow: (kind) => markNow(kind),
    markLater,
    nudgeRate,
    popOut: () => void mini.open(),
  };
  const onKey = useCallback((e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || el?.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const k = keys.current;
    if (e.key === " ") {
      if (el?.closest?.("button, a, summary, [role='button']")) return;
      e.preventDefault();
      if (k.playing) k.pause();
      else k.play();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      k.skip(e.key === "ArrowLeft" ? -k.step : k.step);
    } else if (e.key === "b" || e.key === "h") {
      e.preventDefault();
      k.markNow(e.key === "b" ? "bookmark" : "highlight");
    } else if (e.key === "m") {
      e.preventDefault();
      k.markLater();
    } else if (e.key === "[" || e.key === "]") {
      e.preventDefault();
      k.nudgeRate(e.key === "[" ? -1 : 1);
    } else if (e.key === "p") {
      e.preventDefault();
      k.popOut();
    }
  }, []);
  const mini = useMiniPlayer(onKey);
  useEffect(() => {
    if (!book || mode !== "speech") return;
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book, mode, onKey]);
  const goToChapter = (next: number) => {
    if (!book || next < 0 || next >= book.chapters.length) return;
    keepPlace({ chapter: next, sentence: 0 });
    start.current = { index: 0, play: false };
    setChapter(next);
    window.scrollTo?.({ top: 0 });
  };
  // Car mode's chapter buttons: playing carries on in the new chapter.
  const carChapter = (next: number) => {
    const to = { chapter: next, sentence: 0 };
    keepPlace(to);
    moveTo(to, latest.current.status === "playing");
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

  const picturesAt = (at: number) =>
    book?.chapters[chapter]?.pictures?.map((p, n) => p.before === at && pictures && <PictureView key={`picture-${n}`} picture={p} shown={pictures.get(p.path)} onEnlarge={enlarge} />);

  // ---- Sentence actions: highlight, note, bookmark, look a word up ----
  const markAt = (kind: MarkKind, i: number) => marks.find((m) => m.kind === kind && m.chapter === chapter && m.sentence === i);
  const pickSentence = (i: number) => {
    keepPlace({ chapter, sentence: i });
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
    keepPlace(m);
    moveTo(m, play);
  };
  // Hearing a pause mark to sort it: from SORT_CONTEXT sentences before, with the Marks screen kept open.
  const hearPause = (m: Mark) => {
    setSorting(m);
    goToMark({ ...m, sentence: Math.max(0, m.sentence - SORT_CONTEXT) }, true);
  };
  const keepPause = (m: Mark, kind: "bookmark" | "highlight") => {
    keepPauseMark(id, m, kind);
    setMarks(loadMarks(id));
    setPauses(loadPauseMarks(id));
    if (sorting?.id === m.id) setSorting(null);
  };
  const dropPause = (m: Mark) => {
    removeMark(id, "pause", m.chapter, m.sentence);
    setPauses(loadPauseMarks(id));
    if (sorting?.id === m.id) setSorting(null);
  };
  // Say it like: add, remove and hear a word said your way.
  const addSaying = (word: string, say: string, all: boolean) => {
    const ok = all ? saveSharedSaying(word, say) : saveSaying(id, word, say);
    if (ok) {
      // This book's own saying for the word would hide the one for all books.
      if (all && loadSayings(id).some((s) => s.word.toLowerCase() === word.trim().toLowerCase())) removeSaying(id, word);
      setSayings(sayingsFor(id));
      setSayDraft("");
    }
    return ok;
  };
  const dropSaying = ({ word, all }: ScopedSaying) => {
    if (all) removeSharedSaying(word);
    else removeSaying(id, word);
    setSayings(sayingsFor(id));
  };
  const hear = (text: string) => void player.preview(text).catch(() => {});
  const sayDifferently = (word: string) => {
    setSayDraft(word);
    setMoreOpen(true);
    setVoiceOpen(true);
    setPicked(null);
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
  const sleepMs = sleep && "until" in sleep ? Math.max(0, sleep.until - Date.now()) : 0;
  const sleepLabel = !sleep
    ? null
    : "chapterEnd" in sleep
      ? "Chapter end"
      : sleepMs <= FADE_MS
        ? `0:${String(Math.ceil(sleepMs / 1000)).padStart(2, "0")} · fading`
        : `${sleepLeft} min`;
  // Time left at your speed, and how far through the chapter your place is.
  const left = book ? bookTimeLeft(book.chapters, { chapter, sentence: state.index }, player.rate) : null;
  const percent = sentences.length ? Math.round((state.index / sentences.length) * 100) : 0;
  const rail = useMemo(() => book?.chapters.map((c) => ({ title: c.title, size: c.sentences.length })) ?? [], [book]);
  const where = book ? `Chapter ${chapter + 1} of ${book.chapters.length}` : "";
  const panel = wide && panelShown;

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
      <div className="mx-auto max-w-[1280px] px-4 pb-52 lg:px-8">
        <header className={`sticky top-0 z-20 -mx-4 flex min-h-14 items-center gap-2 bg-bf-bg px-4 py-1.5 lg:-mx-8 lg:px-8 ${panel ? "xl:mr-[328px]" : ""}`}>
          <a href="/books" aria-label="Library" className="flex h-11 shrink-0 items-center gap-1 pr-2 text-[15px] font-extrabold transition hover:text-gold">
            <FrameIconSvg name="back" />
            <span className="hidden lg:inline">Library</span>
          </a>
          {book && (
            // On a laptop the title stands beside the book in the player.
            <div className={`min-w-0 flex-1 ${laptop && mode === "speech" ? "sr-only" : ""}`}>
              <h1 className="truncate text-base font-extrabold leading-tight">{book.title}</h1>
              <p className="truncate text-[13px] leading-tight text-bf-ink/65">{mode === "speech" ? where : book.author}</p>
            </div>
          )}
          <span className="ml-auto" />
          {book && mode === "speech" && (
            <button onClick={() => setCarOpen(true)} aria-label="Car mode" title="Car mode" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-bf-s2">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v2.5M18 16v2.5" />
              </svg>
            </button>
          )}
          {book && (
            <button
              onClick={() => (wide ? showPanel(!panelShown) : setMarksOpen(true))}
              aria-expanded={wide ? panelShown : undefined}
              aria-label={pauses.length ? `Marks, ${pauses.length} to sort` : "Marks"}
              className="h-11 shrink-0 rounded-xl bg-bf-s2 px-3 text-sm font-extrabold"
            >
              Marks
              {pauses.length > 0 && <span className="ml-1.5 rounded-full bg-gold px-1.5 text-xs font-black text-bf-ontag">{pauses.length}</span>}
            </button>
          )}
        </header>
        {book && listenAsk && !playing && mode === "speech" && (
          <button
            onClick={() => {
              setListenAsk(false);
              startPlaying();
            }}
            aria-label="Start listening"
            className="fixed inset-x-6 top-1/3 z-30 rounded-3xl bg-gold py-8 text-3xl font-black text-bf-ontag shadow-lg ">
            Play
          </button>
        )}
        {book && carOpen && (
          <CarMode
            chapter={book.chapters[chapter]?.title ?? ""}
            timeLeft={left ? formatLeft(left.chapter) : ""}
            sentence={sentences[state.index] ?? ""}
            playing={playing}
            step={step}
            rate={player.rate}
            sleep={sleepLabel ?? "Off"}
            loud={player.prefs.loud}
            onPlay={startPlaying}
            onPause={player.pause}
            onBack={() => skip(-step)}
            onForward={() => skip(step)}
            onRate={(by) => chooseRate(stepRate(player.rate, by))}
            onMark={markWithBeep}
            onPrevious={chapter > 0 ? () => carChapter(chapter - 1) : undefined}
            onNext={chapter < book.chapters.length - 1 ? () => carChapter(chapter + 1) : undefined}
            onSleep={() => chooseSleep(CAR_SLEEPS[(CAR_SLEEPS.indexOf(sleepValue(sleep)) + 1) % CAR_SLEEPS.length])}
            onLoud={() => player.choose({ loud: !player.prefs.loud })}
            onReturn={done?.undoName === "Go back" ? done.undo : undefined}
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
            playing={playing}
            sorting={sorting}
            onBack={() => {
              setSorting(null);
              if (wide) showPanel(false);
              else setMarksOpen(false);
            }}
            onResume={() => {
              setMarksOpen(false);
              setSorting(null);
              startPlaying();
            }}
            onPlay={(m) => {
              setMarksOpen(false);
              setSorting(null);
              goToMark(m, true);
            }}
            onHear={hearPause}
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
            {book.warning && (
              <p role="note" className="mx-auto max-w-3xl py-2 text-sm text-amber-200/90">
                {book.warning}
              </p>
            )}
            {mode === "recording" && (
              <div className="mx-auto max-w-3xl space-y-5 pt-3">
                {recordingSection}
                {recording && (
                  <RecordingPlayer recordingId={recording.id} section={chapter} onSection={onSection} rate={player.rate} onRate={chooseRate} usualRate={player.prefs.rate} onUsualRate={makeUsual} />
                )}
              </div>
            )}
            {mode === "speech" && (
              // The chapter strip, the text and, on a wide screen, this chapter's marks beside their sentences.
              <div
                className={`grid grid-cols-[14px_minmax(0,1fr)] gap-x-4 pt-2 lg:justify-center lg:gap-x-10 lg:pt-4 xl:gap-x-12 ${
                  panel ? "lg:grid-cols-[200px_minmax(0,680px)] xl:mr-[328px]" : "lg:grid-cols-[220px_minmax(0,680px)] xl:grid-cols-[248px_minmax(0,680px)_minmax(0,216px)]"
                }`}
              >
                <div className="sticky top-16 h-[calc(100dvh-13.5rem)] self-start lg:top-[72px] lg:h-[calc(100dvh-15.5rem)]">
                  <ChapterRail chapters={rail} chapter={chapter} done={percent} named={laptop} onChapter={goToChapter} />
                </div>
                <div className="min-w-0 space-y-5">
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
                <div className={`mx-auto ${reading.theme === "app" ? "" : "rounded-2xl px-4 py-5 sm:px-6"} ${pageClass(reading)}`}>
                  <div ref={textRef} className={`space-y-[0.8em] ${readingClass(reading)}`} role="group" aria-label="Chapter text">
                    {paragraphs.map(({ from, to, heading }, at) => {
                      const Tag = heading ? "h2" : "p";
                      return (
                        <Fragment key={from}>
                          {picturesAt(at)}
                          <Tag className={heading ? "pt-[0.3em] text-[1.6em] font-semibold leading-tight" : undefined}>
                            {sentences.slice(from, to).map((s, n) => {
                              const i = from + n;
                              const current = i === state.index && state.key === String(chapter);
                              const mark = lit.get(i);
                              return (
                                <span key={i}>
                                  {/* Not a <button>: a browser never wraps one into the line, so each sentence would start its own. */}
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (e.key !== "Enter" && e.key !== " ") return;
                                      e.preventDefault();
                                      pickSentence(i);
                                    }}
                                    ref={current ? currentRef : undefined}
                                    data-i={i}
                                    onClick={() => pickSentence(i)}
                                    aria-current={current ? "true" : undefined}
                                    className={`cursor-pointer select-none rounded box-decoration-clone px-0.5 transition ${
                                      current
                                        ? playing
                                          ? "bg-gold text-bf-ontag"
                                          : `${mark ? "bg-gold/30" : "bg-gold/15"} underline decoration-gold/60 underline-offset-4`
                                        : mark
                                          ? `bg-gold/30 ${mark.note ? "underline decoration-gold decoration-dotted underline-offset-4" : ""}`
                                          : "hover:bg-gold/10"
                                    } ${flagged.has(i) ? "underline decoration-sky-400 decoration-2 underline-offset-4" : ""}`}
                                  >
                                    {s}
                                  </span>
                                  {notes?.[i] && (
                                    <sup aria-hidden className="font-bold opacity-70">
                                      *
                                    </sup>
                                  )}{" "}
                                </span>
                              );
                            })}
                          </Tag>
                        </Fragment>
                      );
                    })}
                    {picturesAt(paragraphs.length)}
                  </div>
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
                </div>
                {wide && !panel && <MarginMarks marks={chapterMarks} text={textRef} onPick={(m) => pickSentence(m.sentence)} />}
              </div>
            )}
          </>
        )}
      </div>

      {enlarged && <PictureScreen {...enlarged} onClose={closePicture} />}
      {book && mode === "speech" && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-bf-line/60 bg-bf-s1 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 lg:px-8 lg:pb-0">
          <section aria-label="More" className={`mx-auto mb-3 max-h-[64vh] max-w-3xl space-y-3.5 overflow-y-auto border-b border-bf-line/60 pb-3 ${moreOpen ? "" : "hidden"}`}>
            <MoreControls
              rate={player.rate}
              onRate={chooseRate}
              usualRate={player.prefs.rate}
              onUsualRate={makeUsual}
              loud={player.prefs.loud}
              onLoud={(loud) => player.choose({ loud })}
              step={step}
              onStep={chooseStep}
              dialogue={dialogue}
              onDialogue={(on) => {
                setDialogue(id, on);
                setDialogueState(on);
              }}
              sleep={sleep}
              sleepLeft={sleepLeft}
              onSleep={chooseSleep}
              chapters={book.chapters.map((c) => c.title)}
              chapter={chapter}
              onChapter={goToChapter}
            />
            <div className="overflow-hidden rounded-2xl bg-bf-s2">
              <button
                onClick={() => {
                  setMoreOpen(false);
                  if (wide) showPanel(true);
                  else setMarksOpen(true);
                }}
                aria-label={pauses.length ? `Open Marks, ${pauses.length} to sort` : "Open Marks"}
                className={`${row} border-b border-bf-line/60`}
              >
                <span className="flex-1">Marks</span>
                {pauses.length > 0 && <span className="text-[13px] font-bold text-gold">{pauses.length} to sort</span>}
                <span aria-hidden className="text-bf-ink/55">
                  ›
                </span>
              </button>
              <details className="group border-b border-bf-line/60">
                <summary className={`${row} cursor-pointer list-none`}>Recent places</summary>
                <div className="px-3.5 pb-3">
                  <RecentPlaces book={book} places={recent} onGo={(p) => goBack(p, false)} />
                </div>
              </details>
              <details className="group border-b border-bf-line/60">
                <summary className={`${row} cursor-pointer list-none`}>Car &amp; headphone buttons</summary>
                <div className="px-3.5 pb-3">
                  <TrackButtonSettings buttons={track} step={step} onChange={chooseTrack} />
                </div>
              </details>
              <details className="group border-b border-bf-line/60">
                <summary className={`${row} cursor-pointer list-none`}>Display</summary>
                <div className="px-3.5 pb-3">
                  <DisplaySettings reading={reading} choose={choose} />
                </div>
              </details>
              <details open={voiceOpen} onToggle={(e) => setVoiceOpen((e.currentTarget as HTMLDetailsElement).open)} className={`group ${mini.supported ? "border-b border-bf-line/60" : ""}`}>
                <summary className={`${row} cursor-pointer list-none`}>Voice &amp; recording</summary>
                <div className="px-3.5 pb-3">
                  <VoiceSettings player={player}>
                    <ClutterSwitch on={player.prefs.skipClutter} onChange={(skipClutter) => player.choose({ skipClutter })} />
                    <SayItLike title={book.title} sayings={sayings} draft={sayDraft} onAdd={addSaying} onRemove={dropSaying} onHear={hear} />
                    {recordingSection}
                  </VoiceSettings>
                </div>
              </details>
              {mini.supported && (
                <button onClick={() => void mini.open()} className={row}>
                  <span className="flex-1">Pop out player</span>
                  <span className="text-[13px] font-semibold text-bf-ink/60">{mini.win ? "Open" : "Small window on top"}</span>
                </button>
              )}
            </div>
          </section>
          {done && (
            <p role="status" className="mx-auto mb-2 flex max-w-3xl items-center gap-3 text-sm">
              {done.said}
              {done.undo && (
                <button onClick={done.undo} className="font-bold text-gold">
                  {done.undoName ?? "Undo"}
                </button>
              )}
            </p>
          )}
          {picked !== null && pickedText !== undefined && (
            <SentenceActions
              key={`${chapter}:${picked}`}
              text={pickedText}
              notes={notes?.[picked]}
              highlight={pickedNote}
              bookmarked={!!markAt("bookmark", picked)}
              onHighlight={() => toggleMark("highlight", picked)}
              onBookmark={() => toggleMark("bookmark", picked)}
              onSaveNote={(note) => saveNote(picked, note)}
              onSay={sayDifferently}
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
          {rewound && (
            <section role="status" aria-label="Picked up after a break" className="mx-auto mb-3 flex max-w-3xl items-center gap-3 rounded-2xl bg-bf-s2 px-3.5 py-3">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-gold" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7" />
                <path d="M3 4v5h5" />
              </svg>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold">Started {CONTEXT_BACK} sentences back</p>
                <p className="text-[13px] text-bf-ink/65">You stopped here {agoText(rewound.ago)}</p>
              </div>
              <button
                onClick={() => {
                  player.jump(rewound.from);
                  setRewound(null);
                }}
                className="h-10 shrink-0 rounded-lg px-2 text-[13px] font-extrabold text-gold"
              >
                My exact place
              </button>
            </section>
          )}
          {queueMode && nextArticle && (
            <p className="mx-auto mb-2 max-w-3xl truncate text-xs text-bf-ink/60">Up next in your articles: {nextArticle.entry.title}</p>
          )}
          <PlayerBar
            title={book.title}
            author={book.author}
            where={where}
            cover={cover}
            laptop={laptop}
            playing={playing}
            onPlay={startPlaying}
            onPause={player.pause}
            step={step}
            onBack={() => skip(-step)}
            onForward={() => skip(step)}
            onBookmark={() => markNow("bookmark")}
            moreOpen={moreOpen}
            onMore={() => setMoreOpen((o) => !o)}
            left={left ? { chapter: formatLeft(left.chapter), book: formatLeft(left.book) } : null}
            percent={percent}
            rate={player.rate}
            sleep={sleepLabel}
          />
          {hint && (
            <div aria-label="Keyboard shortcuts" className="mx-auto mt-2.5 hidden max-w-4xl flex-wrap items-center gap-x-4 gap-y-1.5 pb-2 text-[13px] text-bf-ink/65 lg:flex">
              {[
                [["Space"], "play / pause"],
                [["←", "→"], `back / forward ${step}`],
                [["B"], "bookmark"],
                [["H"], "highlight"],
                [["M"], "mark for later"],
                [["[", "]"], "slower / faster"],
                ...(mini.supported ? [[["P"], "mini player"] as [string[], string]] : []),
              ].map(([ks, what]) => (
                <span key={what as string} className="flex items-center gap-1.5">
                  {(ks as string[]).map((k) => (
                    <kbd key={k} className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-[5px] border border-b-2 border-bf-line px-1.5 font-bfm text-[11px] font-bold text-bf-ink">
                      {k}
                    </kbd>
                  ))}
                  {what as string}
                </span>
              ))}
              <button
                onClick={() => {
                  setHint(false);
                  localStorage.setItem(HINT_KEY, "0");
                }}
                className="ml-auto h-8 rounded-lg px-2.5 text-[13px] font-bold"
              >
                Got it
              </button>
            </div>
          )}
          {laptop && (
            <div className="-mx-8">
              <Plank />
            </div>
          )}
          {mini.win && (
            <MiniPlayer
              win={mini.win}
              title={book.title}
              detail={`${book.chapters[chapter]?.title ?? ""}${left ? ` · ${formatLeft(left.chapter)} left` : ""} · ${player.rate}×`}
              sentence={sentences[state.index] ?? ""}
              playing={playing}
              step={step}
              onPlay={startPlaying}
              onPause={player.pause}
              onBack={() => skip(-step)}
              onForward={() => skip(step)}
              onBookmark={() => markNow("bookmark")}
              onMark={markLater}
              onClose={mini.close}
            />
          )}
        </div>
      )}
    </main>
  );
}
