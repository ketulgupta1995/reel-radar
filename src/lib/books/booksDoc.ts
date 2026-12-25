"use client";

// The synced part of Books: your library and where you stopped in each book, as one doc ("books").
// The files are not in it: each device keeps its own copy (lib/books/books.ts), and a copy is stored online
// in pieces (`fileParts` of them, api/books/files) so other devices can fetch it.
//
// A removed book stays in the doc as a marker, so other devices can delete their copy of the file, and
// so an older position from another device can't bring the book back.
import { useEffect, useRef } from "react";
import { SYNC_EVENT, flush, markDirty, registerDocs, syncKeys, watchKeys } from "@/lib/sync";
import { merge3 } from "@/lib/syncDocs";
import { MAX_SAYINGS, Saying, ScopedSaying, cleanSaying } from "./sayings";

export type BookSource = "upload" | "standard-ebooks" | "gutenberg" | "article"; // article: a web page, sourceId "article:<address>", or pasted text, without a sourceId
export type BookEntry = {
  id: string;
  title: string;
  author: string;
  source: BookSource;
  sourceId?: string; // the catalogue's own id for a downloaded book, e.g. "standard-ebooks:jane-austen/emma"
  hash: string;
  addedAt: number;
  format?: "pdf"; // absent for an EPUB, so entries made before PDFs were supported are still right
  fileParts?: number; // the file is stored online in this many pieces; absent until it has been uploaded
  sizes?: number[]; // sentences in each chapter, for the library's progress; absent until a device has read the file
};
export type Position = { chapter: number; sentence: number; updatedAt: number };

export type RecordingChoice = { id: string; title: string }; // the LibriVox recording chosen for a book
// A highlight (with an optional note) or a bookmark on one sentence. The id is made from the kind and the
// place, so marking the same sentence on two devices is one mark. Removing one keeps a marker
// (`deleted`, no text), so an older copy from another device can't bring it back; the later `at` wins.
// A pause mark ("pause") is left where a pause from outside the app happened (lock screen, car, headset),
// one per sentence, to be kept as a bookmark or highlight or deleted; unsorted ones go after PAUSE_KEEP_MS.
export type MarkKind = "highlight" | "bookmark" | "pause";
export type Mark = { id: string; kind: MarkKind; chapter: number; sentence: number; text: string; note?: string; at: number; deleted?: true };
export const markId = (kind: MarkKind, chapter: number, sentence: number) => `${kind}:${chapter}:${sentence}`;
// EPUB sentences were numbered anew on 2026-12-22 (lib/books/epub.ts). What was saved in the new numbering says
// so: `v: 2` on a place, "@2" at the end of a mark's id. Without it a place or mark is in the old numbering
// (also when an old open tab saves one today) and is moved when the book is opened (books.ts updatePlaces).
// PDFs kept their numbering and carry neither.
const NEW_ID = "@2";
export const isOldMark = (entry: BookEntry, mark: Mark) => entry.format !== "pdf" && !mark.id.endsWith(NEW_ID);
const newMarkId = (entry: BookEntry, kind: MarkKind, chapter: number, sentence: number) => markId(kind, chapter, sentence) + (entry.format === "pdf" ? "" : NEW_ID);
const newPlace = (entry: BookEntry, chapter: number, sentence: number): Place => ({ chapter, sentence, ...(entry.format !== "pdf" && { v: 2 as const }) });
type Place = { chapter: number; sentence: number; v?: 2 };
// `recordingAt` is when the recording was chosen (or cleared, when `recording` is null). It is kept apart
// from `updatedAt`, so choosing a recording on one device and moving your place on another keeps both.
type Item = {
  entry: BookEntry;
  removed?: true;
  position?: Place;
  recording?: RecordingChoice | null;
  recordingAt?: number;
  // Whether the book was read to the end, and when that last changed (decided apart from `updatedAt`, so
  // finishing on one device and an older place saved on another keep the finish).
  finished?: { done: boolean; at: number };
  // Whether quoted speech is read in the dialogue voice for this book, and when that was chosen (the later
  // choice wins, apart from `updatedAt`). Absent: on for books, off for articles (dialogueOn).
  dialogue?: { on: boolean; at: number };
  // The speed this book is heard at, and when it was chosen (the later choice wins). Absent: the usual speed.
  rate?: { value: number; at: number };
  marks?: Mark[]; // merged mark by mark, apart from `updatedAt`
  // "Say it like" words for this book, merged word by word (lower case) like marks: the later `at` wins,
  // and a removal is a `deleted` marker.
  sayings?: StoredSaying[];
  updatedAt: number;
};
export type StoredSaying = Saying & { at: number; deleted?: true };
// Seconds listened per local day ("YYYY-MM-DD"), per device: each device only adds to its own count,
// so a merge takes the larger of each and two devices listening on one day add up.
export type Listening = Record<string, Record<string, number>>;
// A site you follow (lib/books/feeds.ts): its feed's address and name. `gone` holds short keys of posts already added
// or let go. Unfollowing keeps a marker (`deleted`), and the later `at` wins a merge.
export type Feed = { url: string; title: string; at: number; gone: string[]; deleted?: true };
// `sayings` on the doc itself are for all books; a book's own saying for a word comes before them.
export type BooksDoc = { items: Item[]; listening?: Listening; feeds?: Feed[]; sayings?: StoredSaying[] };

export const BOOKS_DOC = "books";
const STORAGE_KEY = "reel-radar-books";
const LEGACY_LIBRARY = "books-library-v1";
const LEGACY_POSITIONS = "books-position-v1";

const emptyDoc = (): BooksDoc => ({ items: [] });

const parse = <T>(raw: string | null, fallback: T): T => {
  try {
    return JSON.parse(raw || "null") ?? fallback;
  } catch {
    return fallback;
  }
};

// Before the library synced, it lived in two other keys. Copy it over once, then drop them.
function migrateLegacy(): BooksDoc | null {
  const library = parse<BookEntry[]>(localStorage.getItem(LEGACY_LIBRARY), []);
  const positions = parse<Record<string, Position>>(localStorage.getItem(LEGACY_POSITIONS), {});
  if (!Array.isArray(library) || !library.length) {
    localStorage.removeItem(LEGACY_LIBRARY);
    localStorage.removeItem(LEGACY_POSITIONS);
    return null;
  }
  const items = library.map((entry) => {
    const p = positions[entry.id];
    return { entry, ...(p && { position: { chapter: p.chapter, sentence: p.sentence } }), updatedAt: p?.updatedAt ?? entry.addedAt };
  });
  localStorage.removeItem(LEGACY_LIBRARY);
  localStorage.removeItem(LEGACY_POSITIONS);
  return { items };
}

function readDoc(): BooksDoc {
  if (typeof window === "undefined") return emptyDoc();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) {
    const migrated = migrateLegacy();
    if (!migrated) return emptyDoc();
    writeDoc(migrated);
    markDirty(BOOKS_DOC);
    return migrated;
  }
  const doc = parse<Partial<BooksDoc>>(raw, {});
  const listening = doc.listening && typeof doc.listening === "object" ? doc.listening : undefined;
  return { items: Array.isArray(doc.items) ? doc.items : [], ...(listening && { listening }), ...(Array.isArray(doc.feeds) && { feeds: doc.feeds }), ...(Array.isArray(doc.sayings) && { sayings: doc.sayings }) };
}

const writeDoc = (doc: BooksDoc) => localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));

// The newest change wins, but a removal is final: it can't be undone by an older or newer copy of the book.
// The chosen recording is decided separately, by when it was chosen.
const withRecording = (item: Item, from: Item): Item => {
  const { recording: _recording, recordingAt: _at, ...rest } = item;
  return from.recordingAt === undefined ? rest : { ...rest, recording: from.recording, recordingAt: from.recordingAt };
};

// What one device learned about the file (stored online, chapter sizes) is kept whichever copy of the
// entry wins, and the later finished/unfinished change wins.
const withParts = (item: Item, other: Item): Item => {
  const parts = Math.max(item.entry.fileParts ?? 0, other.entry.fileParts ?? 0);
  const sizes = item.entry.sizes ?? other.entry.sizes;
  const entry = parts && parts !== item.entry.fileParts ? { ...item.entry, fileParts: parts } : item.entry;
  const withSizes = sizes && !entry.sizes ? { ...entry, sizes } : entry;
  const finished = (other.finished?.at ?? 0) > (item.finished?.at ?? 0) ? other.finished : item.finished;
  const out = withSizes === item.entry ? item : { ...item, entry: withSizes };
  const withFinish = finished === item.finished ? out : { ...out, finished };
  const dialogue = (other.dialogue?.at ?? 0) > (item.dialogue?.at ?? 0) ? other.dialogue : item.dialogue;
  const withDialogue = dialogue === item.dialogue ? withFinish : { ...withFinish, dialogue };
  const rate = (other.rate?.at ?? 0) > (item.rate?.at ?? 0) ? other.rate : item.rate;
  return rate === item.rate ? withDialogue : { ...withDialogue, rate };
};

export const PAUSE_KEEP_MS = 7 * 24 * 3600_000;
const stale = (m: Mark, now = Date.now()) => m.kind === "pause" && m.at < now - PAUSE_KEEP_MS;

/** Both copies' marks, the later change of each one winning. Pause marks older than 7 days are dropped. */
export function mergeMarks(a: Mark[] = [], b: Mark[] = []): Mark[] {
  const out = new Map<string, Mark>();
  for (const m of [...a, ...b]) {
    if (stale(m)) continue;
    const had = out.get(m.id);
    if (!had || m.at > had.at) out.set(m.id, m);
  }
  return [...out.values()];
}

/** Both copies' sayings, word by word (any case), the later change winning. */
export function mergeSayings(a: StoredSaying[] = [], b: StoredSaying[] = []): StoredSaying[] {
  const out = new Map<string, StoredSaying>();
  for (const s of [...a, ...b]) {
    const key = s.word.toLowerCase();
    const had = out.get(key);
    if (!had || s.at > had.at) out.set(key, s);
  }
  return [...out.values()];
}

const withMarks = (item: Item, local: Item, server: Item): Item => {
  const { marks: _marks, sayings: _sayings, ...rest } = item;
  const marks = mergeMarks(local.marks, server.marks);
  const sayings = mergeSayings(local.sayings, server.sayings);
  return { ...rest, ...(marks.length ? { marks } : {}), ...(sayings.length ? { sayings } : {}) };
};

const both = (local: Item, server: Item): Item => {
  // Moving a place to the new numbering keeps its `updatedAt`, so at a tie the moved one wins.
  const serverWins = server.updatedAt > local.updatedAt || (server.updatedAt === local.updatedAt && !!server.position?.v && !local.position?.v);
  const winner = withParts(serverWins ? server : local, serverWins ? local : server);
  if (local.removed || server.removed) return { entry: winner.entry, removed: true, updatedAt: winner.updatedAt };
  return withMarks(withRecording(winner, (server.recordingAt ?? 0) > (local.recordingAt ?? 0) ? server : local), local, server);
};

export function mergeListening(a: Listening = {}, b: Listening = {}): Listening {
  const out: Listening = {};
  for (const day of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const devices: Record<string, number> = {};
    for (const [device, s] of [...Object.entries(a[day] ?? {}), ...Object.entries(b[day] ?? {})]) {
      if (typeof s === "number" && Number.isFinite(s) && s > 0) devices[device] = Math.max(devices[device] ?? 0, s);
    }
    if (Object.keys(devices).length) out[day] = devices;
  }
  return out;
}

/** Both copies' followed sites: the later follow or unfollow wins, and posts dealt with on either stay so. */
export function mergeFeeds(a: Feed[] = [], b: Feed[] = []): Feed[] {
  const out = new Map<string, Feed>();
  for (const f of [...a, ...b]) {
    const had = out.get(f.url);
    if (!had) {
      out.set(f.url, f);
      continue;
    }
    const winner = f.at > had.at ? f : had;
    out.set(f.url, winner.deleted ? winner : { ...winner, gone: [...new Set([...had.gone, ...f.gone])] });
  }
  return [...out.values()];
}

export const mergeBooks = (local: BooksDoc, server: BooksDoc, base?: BooksDoc): BooksDoc => {
  const items = merge3(local.items || [], server.items || [], base?.items, (i) => i.entry.id, both);
  const listening = mergeListening(local.listening, server.listening);
  const feeds = mergeFeeds(local.feeds, server.feeds);
  const sayings = mergeSayings(local.sayings, server.sayings);
  return { items, ...(Object.keys(listening).length && { listening }), ...(feeds.length && { feeds }), ...(sayings.length && { sayings }) };
};

registerDocs((key) => (key === BOOKS_DOC ? { read: readDoc, write: writeDoc, merge: mergeBooks, empty: emptyDoc, flushDelay: 5000 } : undefined));

// ---------------- Listening time ----------------

const DEVICE_KEY = "books-device-v1";
function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) localStorage.setItem(DEVICE_KEY, (id = Math.random().toString(36).slice(2, 10)));
  return id;
}

const p2 = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** Count seconds of listening today on this device. Saved here at once; it is queued for syncing with the
 * next commitPosition(), so time never causes a push of its own. */
export function addListening(seconds: number): void {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return;
  const doc = readDoc();
  const day = dayKey(new Date());
  const device = deviceId();
  const listening = { ...doc.listening, [day]: { ...doc.listening?.[day], [device]: (doc.listening?.[day]?.[device] ?? 0) + seconds } };
  writeDoc({ ...doc, listening });
}

/** Seconds listened per day, all devices together. */
export const loadListening = (): Record<string, number> =>
  Object.fromEntries(Object.entries(readDoc().listening ?? {}).map(([day, devices]) => [day, Object.values(devices).reduce((a, b) => a + b, 0)]));

// ---------------- Sites you follow ----------------

export const MAX_FEEDS = 20;

/** The sites you follow, in the order you followed them. */
export const loadFeeds = (): Feed[] => (readDoc().feeds ?? []).filter((f) => !f.deleted).sort((a, b) => a.at - b.at);

const putFeed = (feed: Feed): void => {
  const doc = readDoc();
  writeDoc({ ...doc, feeds: [...(doc.feeds ?? []).filter((f) => f.url !== feed.url), feed] });
  markDirty(BOOKS_DOC);
};

export const followFeed = (url: string, title: string, gone: string[]): void => putFeed({ url, title, at: Date.now(), gone });

export function unfollowFeed(url: string): void {
  const feed = loadFeeds().find((f) => f.url === url);
  if (feed) putFeed({ ...feed, at: Date.now(), gone: [], deleted: true });
}

/** Note posts as dealt with. `current` is every post in the feed now: keys of older ones are dropped, so the list stays short. */
export function dropPosts(url: string, keys: string[], current: string[]): void {
  const feed = loadFeeds().find((f) => f.url === url);
  if (feed) putFeed({ ...feed, gone: [...new Set([...feed.gone.filter((k) => current.includes(k)), ...keys])] });
}

/** Your library, newest first. */
export const loadLibrary = (): BookEntry[] =>
  readDoc()
    .items.filter((i) => !i.removed)
    .map((i) => i.entry)
    .sort((a, b) => b.addedAt - a.addedAt);

/** Books removed on some device, whose files can now be deleted here. */
export const removedIds = (): string[] => readDoc().items.filter((i) => i.removed).map((i) => i.entry.id);

export function addEntry(entry: BookEntry): void {
  const doc = readDoc();
  writeDoc({ ...doc, items: [{ entry, updatedAt: Date.now() }, ...doc.items.filter((i) => i.entry.id !== entry.id)] });
  markDirty(BOOKS_DOC);
}

/** Note that a book's file is now stored online, in `parts` pieces. */
export function setFileParts(id: string, parts: number): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.entry.fileParts === parts) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, entry: { ...i.entry, fileParts: parts } } : i)) });
  markDirty(BOOKS_DOC);
}

/** Note how many sentences each chapter has (from reading the file), unless already known. */
export function setBookSizes(id: string, sizes: number[]): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed || (item.entry.sizes && item.entry.sizes.join() === sizes.join())) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, entry: { ...i.entry, sizes } } : i)) });
  markDirty(BOOKS_DOC);
}

/** Mark a book read to the end, or not, when that changes. */
export function setFinished(id: string, done: boolean): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed || (item.finished?.done ?? false) === done) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, finished: { done, at: Date.now() } } : i)) });
  markDirty(BOOKS_DOC);
}

/** Whether this book reads quoted speech in the dialogue voice: the book's own choice, else on for books and off for articles. */
export function dialogueOn(id: string): boolean {
  const item = readDoc().items.find((i) => i.entry.id === id);
  return item?.dialogue?.on ?? item?.entry.source !== "article";
}

export function setDialogue(id: string, on: boolean): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, dialogue: { on, at: Date.now() } } : i)) });
  markDirty(BOOKS_DOC);
}

const rateOf = (item: Item | undefined) => (typeof item?.rate?.value === "number" && item.rate.value > 0 ? item.rate.value : undefined);

/** The speed chosen for this book, if any. */
export const bookRate = (id: string): number | undefined => rateOf(readDoc().items.find((i) => i.entry.id === id));

export function setBookRate(id: string, value: number): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed || rateOf(item) === value) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, rate: { value, at: Date.now() } } : i)) });
  markDirty(BOOKS_DOC);
}

export type ShelfBook = { rate?: number; entry: BookEntry; position?: { chapter: number; sentence: number }; finishedAt?: number; updatedAt: number };

/** The library with each book's place and finish: books being read, most recent first, then finished ones, last finished first. */
export function loadShelf(): { reading: ShelfBook[]; finished: ShelfBook[] } {
  const books = readDoc()
    .items.filter((i) => !i.removed)
    .map((i) => ({ entry: i.entry, position: i.position, finishedAt: i.finished?.done ? i.finished.at : undefined, updatedAt: i.updatedAt, ...(rateOf(i) && { rate: rateOf(i) }) }));
  return {
    reading: books.filter((b) => b.finishedAt === undefined).sort((a, b) => b.updatedAt - a.updatedAt),
    finished: books.filter((b) => b.finishedAt !== undefined).sort((a, b) => b.finishedAt! - a.finishedAt!),
  };
}

export function removeEntry(id: string): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { entry: i.entry, removed: true, updatedAt: Date.now() } : i)) });
  markDirty(BOOKS_DOC);
}

export const loadPosition = (id: string): Position | undefined => {
  const item = readDoc().items.find((i) => i.entry.id === id);
  return item && !item.removed && item.position ? { chapter: item.position.chapter, sentence: item.position.sentence, updatedAt: item.updatedAt } : undefined;
};

/** The LibriVox recording chosen for a book, if any. */
export const loadRecording = (id: string): RecordingChoice | null => {
  const item = readDoc().items.find((i) => i.entry.id === id);
  return item && !item.removed ? (item.recording ?? null) : null;
};

/** Choose a recording for a book, or clear it with null. Syncs like any library change. */
export function setRecording(id: string, recording: RecordingChoice | null): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, recording, recordingAt: Date.now() } : i)) });
  markDirty(BOOKS_DOC);
}

// ---------------- Highlights, notes and bookmarks ----------------

const liveMarks = (id: string): Mark[] => {
  const item = readDoc().items.find((i) => i.entry.id === id);
  return (item && !item.removed ? (item.marks ?? []) : []).filter((m) => !m.deleted);
};

/** A book's highlights and bookmarks, in reading order (a bookmark before a highlight on the same sentence). */
export const loadMarks = (id: string): Mark[] =>
  liveMarks(id)
    .filter((m) => m.kind !== "pause")
    .sort((a, b) => a.chapter - b.chapter || a.sentence - b.sentence || (a.kind === b.kind ? 0 : a.kind === "bookmark" ? -1 : 1));

/** A book's pause marks still to sort (7 days at most), newest first. */
export const loadPauseMarks = (id: string): Mark[] =>
  liveMarks(id)
    .filter((m) => m.kind === "pause" && !stale(m))
    .sort((a, b) => b.at - a.at);

const MAX_MARK_TEXT = 500; // the sentence is kept with the mark, so the list and the export work without the file
const MAX_NOTE = 2000;

const entryOf = (id: string) => readDoc().items.find((i) => i.entry.id === id)?.entry;

function putMark(id: string, mark: Mark): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed) return;
  const marks = [...(item.marks ?? []).filter((m) => m.id !== mark.id && !stale(m)), mark];
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, marks } : i)) });
  markDirty(BOOKS_DOC);
}

/** Add or change a highlight (with its note) or a bookmark. An empty note is no note. */
export function saveMark(id: string, mark: { kind: MarkKind; chapter: number; sentence: number; text: string; note?: string }): void {
  const note = mark.note?.trim().slice(0, MAX_NOTE);
  const entry = entryOf(id);
  if (!entry) return;
  putMark(id, {
    id: newMarkId(entry, mark.kind, mark.chapter, mark.sentence),
    kind: mark.kind,
    chapter: mark.chapter,
    sentence: mark.sentence,
    text: mark.text.slice(0, MAX_MARK_TEXT),
    ...(note && { note }),
    at: Date.now(),
  });
}

export function removeMark(id: string, kind: MarkKind, chapter: number, sentence: number): void {
  const entry = entryOf(id);
  if (entry) putMark(id, { id: newMarkId(entry, kind, chapter, sentence), kind, chapter, sentence, text: "", at: Date.now(), deleted: true });
}

/** Keeps a pause mark as a bookmark or a highlight; the pause mark goes. */
export function keepPauseMark(id: string, pause: Mark, kind: "bookmark" | "highlight"): void {
  saveMark(id, { kind, chapter: pause.chapter, sentence: pause.sentence, text: pause.text });
  removeMark(id, "pause", pause.chapter, pause.sentence);
}

// ---------------- Say it like ----------------

const live = (sayings: StoredSaying[] = []): Saying[] => sayings.filter((s) => !s.deleted).sort((a, b) => a.at - b.at).map(({ word, say }) => ({ word, say }));

/** A book's own "say it like" words, in the order they were added. */
export const loadSayings = (id: string): Saying[] => {
  const item = readDoc().items.find((i) => i.entry.id === id);
  return item && !item.removed ? live(item.sayings) : [];
};

/** Every saying that counts in a book: its own, then those for all books (`all`) whose word it doesn't say its own way. */
export function sayingsFor(id: string): ScopedSaying[] {
  const own = loadSayings(id);
  const words = new Set(own.map((s) => s.word.toLowerCase()));
  return [...own, ...live(readDoc().sayings).filter((s) => !words.has(s.word.toLowerCase())).map((s) => ({ ...s, all: true as const }))];
}

/** `list` with this saying in it, or null when there's no room for another. */
function withSaying(list: StoredSaying[] = [], saying: StoredSaying): StoredSaying[] | null {
  const others = list.filter((s) => s.word.toLowerCase() !== saying.word.toLowerCase());
  return !saying.deleted && others.filter((s) => !s.deleted).length >= MAX_SAYINGS ? null : [...others, saying];
}

function putSaying(id: string, saying: StoredSaying): boolean {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed) return false;
  const sayings = withSaying(item.sayings, saying);
  if (!sayings) return false;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, sayings } : i)) });
  markDirty(BOOKS_DOC);
  return true;
}

/** Add or change how the voice says a word in this book. False when the word or saying is empty, or the list is full. */
export function saveSaying(id: string, word: string, say: string): boolean {
  const clean = cleanSaying(word, say);
  return !!clean && putSaying(id, { ...clean, at: Date.now() });
}

export function removeSaying(id: string, word: string): void {
  putSaying(id, { word: word.trim(), say: "", at: Date.now(), deleted: true });
}

function putSharedSaying(saying: StoredSaying): boolean {
  const doc = readDoc();
  const sayings = withSaying(doc.sayings, saying);
  if (!sayings) return false;
  writeDoc({ ...doc, sayings });
  markDirty(BOOKS_DOC);
  return true;
}

/** Add or change how the voice says a word in all books. False when the word or saying is empty, or the list is full. */
export function saveSharedSaying(word: string, say: string): boolean {
  const clean = cleanSaying(word, say);
  return !!clean && putSharedSaying({ ...clean, at: Date.now() });
}

export function removeSharedSaying(word: string): void {
  putSharedSaying({ word: word.trim(), say: "", at: Date.now(), deleted: true });
}

const same = (a: Place | undefined, b: Place) => a?.chapter === b.chapter && a.sentence === b.sentence && a.v === b.v;

// ---------------- Moving places to the new numbering ----------------

const isLiveOld = (entry: BookEntry, m: Mark) => !m.deleted && !stale(m) && isOldMark(entry, m);

/** Whether a book has a place or marks saved in the old numbering. */
export function hasOldPlaces(id: string): boolean {
  const item = readDoc().items.find((i) => i.entry.id === id);
  if (!item || item.removed || item.entry.format === "pdf") return false;
  return (!!item.position && !item.position.v) || (item.marks ?? []).some((m) => isLiveOld(item.entry, m));
}

/**
 * Moves a book's old place and marks with `move` (which also gives the sentence's text now, when it was
 * found). The times stay as they were, so moving them never beats a real change made on another device, and
 * two devices that both do it agree. Each old mark leaves a removal marker, so an older copy can't bring it
 * back beside the moved one. `keepPlace`: the place counts a recording's sections, so its numbers stay.
 */
export function movePlaces(id: string, move: (place: { chapter: number; sentence: number }) => { chapter: number; sentence: number; text?: string }, keepPlace = false): void {
  if (!hasOldPlaces(id)) return;
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id)!;
  const { entry } = item;
  let position = item.position;
  if (position && !position.v) {
    const to = keepPlace ? position : move(position);
    position = newPlace(entry, to.chapter, to.sentence);
  }
  const moved = new Map<string, Mark>();
  const markers: Mark[] = [];
  for (const m of item.marks ?? []) {
    if (!isLiveOld(entry, m)) continue;
    const { chapter, sentence, text } = move(m);
    const next: Mark = { ...m, id: newMarkId(entry, m.kind, chapter, sentence), chapter, sentence, text: text?.slice(0, MAX_MARK_TEXT) ?? m.text };
    // Two marks that land on one sentence become one; both notes are kept.
    const other = moved.get(next.id);
    const notes = [...new Set([other?.note, next.note].filter((n): n is string => !!n))].join("\n").slice(0, MAX_NOTE);
    moved.set(next.id, { ...(other && other.at > next.at ? other : next), ...(notes && { note: notes }) });
    markers.push({ id: m.id, kind: m.kind, chapter: m.chapter, sentence: m.sentence, text: "", at: m.at + 1, deleted: true });
  }
  const marks = mergeMarks(item.marks, [...markers, ...moved.values()]);
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, ...(position && { position }), ...(marks.length && { marks }) } : i)) });
  markDirty(BOOKS_DOC);
}

let pending = false; // a position changed here that hasn't been queued for syncing yet

// Saved on this device after every sentence. It is only queued for syncing by commitPosition().
export function savePosition(id: string, chapter: number, sentence: number): void {
  const doc = readDoc();
  const item = doc.items.find((i) => i.entry.id === id);
  if (!item || item.removed || same(item.position, newPlace(item.entry, chapter, sentence))) return;
  writeDoc({ ...doc, items: doc.items.map((i) => (i === item ? { ...i, position: newPlace(i.entry, chapter, sentence), updatedAt: Date.now() } : i)) });
  pending = true;
}

/** Queue the saved position for syncing: when you pause, change chapter or leave the page. */
export function commitPosition(): void {
  if (!pending) return;
  pending = false;
  markDirty(BOOKS_DOC);
}

/** Queue and push right away, for when the page is going away. */
export function pushPosition(): void {
  commitPosition();
  void flush([BOOKS_DOC]);
}

export const syncBooks = (force = false) => syncKeys([BOOKS_DOC], { force });

// While a page shows the library or a position, keep it fresh and call `onChange` when another device's
// changes arrive.
export function useBooksSync(onChange: () => void): void {
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    const stop = watchKeys([BOOKS_DOC]);
    const onSync = (e: Event) => {
      if ((e as CustomEvent<{ keys: string[] }>).detail.keys.includes(BOOKS_DOC)) latest.current();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      stop();
      window.removeEventListener(SYNC_EVENT, onSync);
    };
  }, []);
}

