"use client";

// Books on this device: the files live in IndexedDB, and a copy of each is stored online in pieces
// (api/books/files, lib/books/bookParts.ts) so every device can fetch it (the library list and your places are
// the synced doc in lib/books/booksDoc.ts). A book's id is the start of its file's SHA-256, so the same file is the
// same book (uploading it twice adds it once, and later syncs can match it across devices).
import { BookEntry, BookSource, addEntry, hasOldPlaces, loadLibrary, loadRecording, movePlaces, removeEntry, removedIds, setFileParts } from "./booksDoc";
import { placeMover } from "./bookPlaces";
import { PART_BYTES, fileUrl, partUrl, partsOf } from "./bookParts";
import { PHONON_VOICES } from "./voiceTest";
import { EpubError, ParsedBook, epubPictures, parseEpub } from "./epub";
import { oldEpubSentences } from "./epubOld";
import { PdfError, PdfOptions, isPdf, parsePdf } from "./pdf";

export { loadLibrary, loadPosition, savePosition } from "./booksDoc";
export type { BookEntry, BookSource } from "./booksDoc";

export const MAX_EPUB_BYTES = 50_000_000;
const DB_NAME = "books";
const STORE = "files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function files<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

// An EPUB is a zip file ("PK" first).
const isZip = (bytes: ArrayBuffer) => bytes.byteLength > 1 && new Uint8Array(bytes, 0, 2).every((b, i) => b === [0x50, 0x4b][i]);

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** Lets the caller watch a PDF being read, and stop it. */
export type ReadHooks = Pick<PdfOptions, "onProgress" | "signal">;

export type AddResult = {
  entry: BookEntry;
  existing: boolean; // the book and its file were already here
  restored?: boolean; // the book was already in the library (from another device), and now its file is here too
};

/** Ids of the books whose file is kept on this device. */
export async function localIds(): Promise<Set<string>> {
  return new Set((await files("readonly", (s) => s.getAllKeys())).map(String));
}

// Add EPUB or PDF bytes to the library: read them, keep the file on this device and list the book. The same
// file is only added once. A book that is already in the library without its file here (it came from
// another device) gets the file, and keeps its place. A catalogue book whose edition changed since the
// other device downloaded it is matched by its catalogue id instead. The type is told from the bytes,
// not the file name. Throws EpubError or PdfError for copy-protected or invalid files, and a plain Error
// for files that are too big. `fileName` titles a PDF that has no title of its own. Aborting `read.signal`
// stops the reading and adds nothing.
export async function addBook(bytes: ArrayBuffer, source: BookSource, sourceId?: string, fileName?: string, read?: ReadHooks): Promise<AddResult> {
  if (bytes.byteLength > MAX_EPUB_BYTES) throw new Error("That file is too big (max 50 MB).");
  const pdf = isPdf(bytes);
  if (!pdf && !isZip(bytes)) throw new EpubError("invalid", "That file isn't an EPUB or a PDF.");
  const parsed = pdf ? await parsePdf(bytes, fileName?.replace(/\.pdf$/i, "").trim() || undefined, read) : await parseEpub(bytes);
  read?.signal?.throwIfAborted();
  const hash = hex(await crypto.subtle.digest("SHA-256", bytes));
  const id = hash.slice(0, 16);

  const known = loadLibrary().find((b) => b.id === id || (sourceId !== undefined && b.sourceId === sourceId));
  if (known) {
    if ((await localIds()).has(known.id)) return { entry: known, existing: true };
    await files("readwrite", (s) => s.put(bytes, known.id));
    return { entry: known, existing: false, restored: true };
  }

  await files("readwrite", (s) => s.put(bytes, id));
  const sizes = parsed.chapters.map((c) => c.sentences.length);
  const entry: BookEntry = { id, title: parsed.title, author: parsed.author, source, hash, addedAt: Date.now(), sizes, ...(sourceId && { sourceId }), ...(pdf && { format: "pdf" as const }) };
  addEntry(entry);
  return { entry, existing: false };
}

export async function addUpload(file: File, read?: ReadHooks): Promise<AddResult> {
  if (file.size > MAX_EPUB_BYTES) throw new Error("That file is too big (max 50 MB).");
  return addBook(await file.arrayBuffer(), "upload", undefined, file.name, read);
}

export type FileProgress = (done: number, total: number) => void; // pieces

/** A problem storing or fetching a book's online copy; the message is for the reader. */
export class BookFileError extends Error {}

// Store this device's copy of a book's file online, one piece at a time, then note it in the synced doc
// so other devices know they can fetch it. Throws with a message to show when a piece fails.
export async function uploadBookFile(id: string, onProgress?: FileProgress): Promise<void> {
  const bytes = await files<ArrayBuffer | undefined>("readonly", (s) => s.get(id));
  if (!bytes) throw new BookFileError("The file isn't on this device.");
  const of = partsOf(bytes.byteLength);
  for (let n = 0; n < of; n++) {
    const body = bytes.slice(n * PART_BYTES, (n + 1) * PART_BYTES);
    const res = await fetch(`${partUrl(id, n)}?of=${of}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body }).catch(() => null);
    if (!res?.ok) throw new BookFileError("Couldn't save the book online. It will try again next time.");
    onProgress?.(n + 1, of);
  }
  // Removed while it was being stored: what was stored goes again, so no unused pieces are left online.
  if (removedIds().includes(id)) await fetch(fileUrl(id), { method: "DELETE" }).catch(() => null);
  else setFileParts(id, of);
}

// Fetch a book's file from online storage and keep it on this device. It must hash to the book's own
// hash, so a damaged or wrong copy is never kept. Throws with a message to show.
export async function fetchBookFile(entry: BookEntry, onProgress?: FileProgress): Promise<ArrayBuffer> {
  const of = entry.fileParts;
  if (!of) throw new BookFileError("This book's file isn't stored online.");
  const pieces: ArrayBuffer[] = [];
  for (let n = 0; n < of; n++) {
    const res = await fetch(partUrl(entry.id, n)).catch(() => null);
    if (!res?.ok) throw new BookFileError("Couldn't download the book. Check your connection and try again.");
    pieces.push(await res.arrayBuffer());
    onProgress?.(n + 1, of);
  }
  const bytes = await new Blob(pieces).arrayBuffer();
  if (hex(await crypto.subtle.digest("SHA-256", bytes)) !== entry.hash) throw new BookFileError("The stored copy of this book is damaged.");
  await files("readwrite", (s) => s.put(bytes, entry.id));
  return bytes;
}

// Store online every book on this device that isn't yet, one at a time. Resolves to the number stored;
// a failure stops the round (the next call tries again). Only one round runs at once.
let storing: Promise<number> | null = null;
export function storeMissingFiles(onBook?: (entry: BookEntry) => void): Promise<number> {
  storing ??= (async () => {
    const here = await localIds();
    let stored = 0;
    try {
      for (const entry of loadLibrary()) {
        if (entry.fileParts || !here.has(entry.id)) continue;
        onBook?.(entry);
        await uploadBookFile(entry.id);
        stored++;
      }
    } catch {
      // Offline or the server failed: the rest wait for the next round.
    }
    return stored;
  })().finally(() => (storing = null));
  return storing;
}

/** The book's file as kept on this device, or undefined. */
export const fileOnDevice = (id: string) => files<ArrayBuffer | undefined>("readonly", (s) => s.get(id));

// The parsed text of a book. Its file comes from this device, or is fetched from online storage when it
// has been stored there (`onFetch` follows the download); null when neither has it. A place and marks saved
// in the old numbering are moved first.
export async function openBook(id: string, onFetch?: FileProgress): Promise<ParsedBook | null> {
  let bytes = await files<ArrayBuffer | undefined>("readonly", (s) => s.get(id));
  if (!bytes) {
    const entry = loadLibrary().find((b) => b.id === id);
    if (!entry?.fileParts) return null;
    bytes = await fetchBookFile(entry, onFetch);
  }
  if (isPdf(bytes)) return parsePdf(bytes);
  const book = await parseEpub(bytes);
  await updatePlaces(id, book);
  return book;
}

/** Reads the pictures of an opened book (`Chapter.pictures`) from its file on this device. */
export async function bookPictures(id: string): Promise<(path: string) => Promise<Blob | null>> {
  const bytes = await fileOnDevice(id);
  return bytes ? epubPictures(bytes) : async () => null;
}

const oldMovers = new WeakMap<ParsedBook, Promise<ReturnType<typeof placeMover>>>();
function oldMover(id: string, book: ParsedBook) {
  let mover = oldMovers.get(book);
  if (!mover) {
    mover = (async () => {
      const bytes = await fileOnDevice(id);
      if (!bytes) throw new BookFileError("The file isn't on this device.");
      return placeMover(await oldEpubSentences(bytes), book.chapters.map((c) => c.sentences));
    })();
    oldMovers.set(book, mover);
    mover.catch(() => oldMovers.delete(book));
  }
  return mover;
}

/** Moves a place and marks saved in the old numbering (here, or on another device since) to where those
 * sentences are now. Does nothing, and reads nothing, when there are none. */
export async function updatePlaces(id: string, book: ParsedBook): Promise<void> {
  if (!hasOldPlaces(id)) return;
  try {
    const move = await oldMover(id, book);
    movePlaces(
      id,
      (place) => {
        const { chapter, sentence, exact } = move(place);
        return { chapter, sentence, ...(exact && { text: book.chapters[chapter].sentences[sentence] }) };
      },
      !!loadRecording(id) && savedMode(id) === "recording"
    );
  } catch {
    // Left as they are; the next opening tries again.
  }
}

/** Where a place in the old numbering is now. */
export async function placeNow(id: string, book: ParsedBook, place: { chapter: number; sentence: number }): Promise<{ chapter: number; sentence: number }> {
  return oldMover(id, book).then((move) => move(place), () => place);
}

// Whether each book is read aloud or played as a recording, on this device.
const MODE_KEY = "books-mode-v1";
export const savedMode = (id: string) => {
  try {
    return JSON.parse(localStorage.getItem(MODE_KEY) || "{}")[id] as string | undefined;
  } catch {
    return undefined;
  }
};
export const saveMode = (id: string, mode: string) => {
  try {
    localStorage.setItem(MODE_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(MODE_KEY) || "{}"), [id]: mode }));
  } catch {
    // Not kept; the book opens read aloud next time.
  }
};

/** Take a book out of the library on every device, and delete its file from this one. */
export async function removeBook(id: string): Promise<void> {
  const online = loadLibrary().find((b) => b.id === id)?.fileParts;
  removeEntry(id);
  await files("readwrite", (s) => s.delete(id));
  // The online copy goes too; if that fails, the pieces are only unused space.
  if (online) await fetch(fileUrl(id), { method: "DELETE" }).catch(() => null);
}

/** Delete the files of books that were removed on another device. */
export async function purgeRemoved(): Promise<void> {
  const gone = removedIds();
  if (!gone.length) return;
  const here = await localIds();
  for (const id of gone) if (here.has(id)) await files("readwrite", (s) => s.delete(id));
}

export const errorText = (err: unknown) => (err instanceof EpubError || err instanceof PdfError || err instanceof Error ? err.message : "That file couldn't be added.");

// The voice and speed you chose, kept on this device. `model` is Phonon 31M ("31m") or the model files
// picked on this phone ("own"). `dialogue` reads quoted speech in a second voice (null = the same voice).
// Older copies held a phone voice (`voiceURI`), which is ignored now, and no `dialogue`, which gets the
// default. `skipClutter`: leave links and citations unread (on unless switched off).
// `loud`: make the voice louder (off unless switched on). `rate` is for books without a speed of their own (bookRate).
export type VoiceModel = "31m" | "own";
export type VoicePrefs = { model: VoiceModel; voice: string; dialogue: string | null; rate: number; skipClutter: boolean; loud: boolean };
export const DEFAULT_VOICE = PHONON_VOICES[1].id; // Everly
export const DEFAULT_DIALOGUE = PHONON_VOICES[6].id; // Hugh
const defaultPrefs = (): VoicePrefs => ({ model: "31m", voice: DEFAULT_VOICE, dialogue: DEFAULT_DIALOGUE, rate: 1, skipClutter: true, loud: false });
const isVoice = (id: unknown): id is string => PHONON_VOICES.some((v) => v.id === id);

export function loadVoicePrefs(): VoicePrefs {
  try {
    const p = JSON.parse(localStorage.getItem("books-voice-v1") || "{}");
    return {
      model: p?.model === "own" ? "own" : "31m",
      voice: isVoice(p?.voice) ? p.voice : DEFAULT_VOICE,
      dialogue: p?.dialogue === null ? null : isVoice(p?.dialogue) ? p.dialogue : DEFAULT_DIALOGUE,
      rate: typeof p?.rate === "number" ? p.rate : 1,
      skipClutter: p?.skipClutter !== false,
      loud: p?.loud === true,
    };
  } catch {
    return defaultPrefs();
  }
}

export const saveVoicePrefs = (prefs: VoicePrefs) => localStorage.setItem("books-voice-v1", JSON.stringify(prefs));
