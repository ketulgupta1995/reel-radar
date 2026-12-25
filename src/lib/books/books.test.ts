// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { epubFile } from "@/test/epub";
import { pdfFile } from "@/test/pdf";
import {
  BookFileError,
  MAX_EPUB_BYTES,
  addBook,
  addUpload,
  errorText,
  fetchBookFile,
  loadLibrary,
  loadPosition,
  loadVoicePrefs,
  localIds,
  openBook,
  placeNow,
  purgeRemoved,
  removeBook,
  saveMode,
  savePosition,
  saveVoicePrefs,
  storeMissingFiles,
  uploadBookFile,
} from "./books";
import { routeFetch } from "@/test/pages";

// Small pieces, so a test book is stored online in several.
vi.mock("./bookParts", async (original) => ({
  ...(await original<typeof import("./bookParts")>()),
  PART_BYTES: 1000,
  partsOf: (bytes: number) => Math.max(1, Math.ceil(bytes / 1000)),
}));
import { loadMarks, removeEntry } from "./booksDoc";
import { EpubError } from "./epub";

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

// What another device sees: the book in the library, without its file.
async function removeFileOnly(id: string) {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const req = indexedDB.open("books", 1);
    req.onsuccess = () => resolve(req.result);
  });
  await new Promise((resolve) => (db.transaction("files", "readwrite").objectStore("files").delete(id).onsuccess = resolve));
  db.close();
}

describe("books on this device", () => {
  it("adds an uploaded EPUB to the library and keeps its text readable", async () => {
    const { entry, existing } = await addUpload(await epubFile());
    expect(existing).toBe(false);
    expect(entry).toMatchObject({ title: "The Station Clock", author: "A. Writer", source: "upload" });
    expect(entry.id).toBe(entry.hash.slice(0, 16));
    expect(loadLibrary()).toEqual([entry]);

    const book = await openBook(entry.id);
    expect(book?.chapters.map((c) => c.title)).toEqual(["Chapter One", "Chapter Two"]);
  });

  it("adds the same file only once, and puts newer books first", async () => {
    const first = await addUpload(await epubFile());
    const again = await addUpload(await epubFile());
    expect(again).toEqual({ entry: first.entry, existing: true });

    const other = await addUpload(await epubFile({ title: "Another Book", chapters: [["One", ["Different text."]]] }));
    expect(loadLibrary().map((b) => b.id)).toEqual([other.entry.id, first.entry.id]);
  });

  it("refuses copy-protected, invalid and oversized files without adding them", async () => {
    await expect(addUpload(await epubFile({ rights: true }))).rejects.toMatchObject({ code: "drm" });
    await expect(addUpload(new File(["not an epub"], "x.epub"))).rejects.toMatchObject({ code: "invalid", message: "That file isn't an EPUB or a PDF." });
    await expect(addUpload(new File(["not an epub"], "x.epub"))).rejects.toBeInstanceOf(EpubError);
    await expect(addUpload(pdfFile([""]))).rejects.toMatchObject({ code: "scan" });
    await expect(addUpload(pdfFile(["Secret."], { encrypt: true }))).rejects.toMatchObject({ code: "encrypted" });
    const bigPdf = pdfFile(["Hello there."]);
    Object.defineProperty(bigPdf, "size", { value: MAX_EPUB_BYTES + 1 });
    await expect(addUpload(bigPdf)).rejects.toThrow("That file is too big (max 50 MB).");
    const big = new File([new Uint8Array(10)], "big.epub");
    Object.defineProperty(big, "size", { value: MAX_EPUB_BYTES + 1 });
    await expect(addUpload(big)).rejects.toThrow("too big");
    expect(loadLibrary()).toEqual([]);
  });

  it("adds nothing when reading is stopped part way", async () => {
    const stop = new AbortController();
    const file = pdfFile(Array.from({ length: 5 }, (_, i) => `Page ${i + 1}.`));
    const err = await addUpload(file, { signal: stop.signal, onProgress: (done) => done === 2 && stop.abort() }).catch((e) => e);
    expect(err.name).toBe("AbortError");
    expect(loadLibrary()).toEqual([]);
    expect([...(await localIds())]).toEqual([]);
  });

  it("reports a book whose file isn't on this device as missing", async () => {
    expect(await openBook("0123456789abcdef")).toBeNull();
  });

  it("ignores a damaged library entry in storage", () => {
    localStorage.setItem("books-library-v1", "{oops");
    expect(loadLibrary()).toEqual([]);
    localStorage.setItem("books-library-v1", '{"a":1}');
    expect(loadLibrary()).toEqual([]);
  });

  it("words errors for the reader", () => {
    expect(errorText(new EpubError("drm", "Copy protected."))).toBe("Copy protected.");
    expect(errorText("weird")).toBe("That file couldn't be added.");
  });
});

describe("books that arrive from another device", () => {
  it("lists the book without its file, and adding the same file restores it with its place", async () => {
    const { entry } = await addUpload(await epubFile());
    savePosition(entry.id, 1, 2);
    await removeFileOnly(entry.id);
    expect((await localIds()).has(entry.id)).toBe(false);
    expect(loadLibrary()).toHaveLength(1);

    const again = await addUpload(await epubFile());
    expect(again).toEqual({ entry, existing: false, restored: true });
    expect((await localIds()).has(entry.id)).toBe(true);
    expect(loadPosition(entry.id)).toMatchObject({ chapter: 1, sentence: 2 });
    expect(loadLibrary()).toHaveLength(1);
  });

  it("treats a different edition as a new book with no place", async () => {
    const { entry } = await addUpload(await epubFile());
    savePosition(entry.id, 1, 2);
    const other = await addUpload(await epubFile({ chapters: [["One", ["Another edition entirely."]]] }));
    expect(other.entry.id).not.toBe(entry.id);
    expect(loadPosition(other.entry.id)).toBeUndefined();
    expect(loadLibrary()).toHaveLength(2);
  });

  it("matches a downloaded book by its catalogue id when the edition has changed", async () => {
    const first = await addBook(await (await epubFile()).arrayBuffer(), "standard-ebooks", "standard-ebooks:a/b");
    await removeFileOnly(first.entry.id);
    const newer = await epubFile({ chapters: [["One", ["A corrected edition."]]] });
    const again = await addBook(await newer.arrayBuffer(), "standard-ebooks", "standard-ebooks:a/b");
    expect(again).toMatchObject({ restored: true, entry: { id: first.entry.id } });
    expect(loadLibrary()).toHaveLength(1);
    expect((await openBook(first.entry.id))?.chapters[0].sentences).toContain("A corrected edition.");
  });
});

describe("removing books", () => {
  it("takes the book out of the library and deletes its file here", async () => {
    const { entry } = await addUpload(await epubFile());
    await removeBook(entry.id);
    expect(loadLibrary()).toEqual([]);
    expect(await openBook(entry.id)).toBeNull();
  });

  it("deletes the files of books removed on another device, and only those", async () => {
    const keep = await addUpload(await epubFile());
    const gone = await addUpload(await epubFile({ chapters: [["One", ["Other book."]]] }));
    removeEntry(gone.entry.id); // as if the removal had arrived from another device
    await purgeRemoved();
    expect(await openBook(gone.entry.id)).toBeNull();
    expect(await openBook(keep.entry.id)).not.toBeNull();
    await purgeRemoved(); // nothing left to do
  });

  it("does nothing when nothing was removed", async () => {
    const { entry } = await addUpload(await epubFile());
    await purgeRemoved();
    expect(await openBook(entry.id)).not.toBeNull();
  });
});

describe("voice choice", () => {
  it("defaults to Phonon 31M with Everly, Hugh for dialogue, at normal speed, and remembers what you pick", () => {
    expect(loadVoicePrefs()).toEqual({ model: "31m", voice: "vjFyp2BcCyTlUmYb", dialogue: "YyKcxPG7iIgS3jsK", rate: 1, skipClutter: true, loud: false });
    saveVoicePrefs({ model: "own", voice: "", dialogue: null, rate: 1.5, skipClutter: true, loud: false });
    expect(loadVoicePrefs()).toEqual({ model: "own", voice: "", dialogue: null, rate: 1.5, skipClutter: true, loud: false });
    saveVoicePrefs({ model: "31m", voice: "", dialogue: "6PWnV0Nq4wu7RVBT", rate: 1, skipClutter: true, loud: false });
    expect(loadVoicePrefs().dialogue).toBe("6PWnV0Nq4wu7RVBT");
  });

  it("ignores damaged saved choices, unknown voices and an old phone voice", () => {
    const fallback = { model: "31m", voice: "vjFyp2BcCyTlUmYb", dialogue: "YyKcxPG7iIgS3jsK", rate: 1, skipClutter: true, loud: false };
    localStorage.setItem("books-voice-v1", "{oops");
    expect(loadVoicePrefs()).toEqual(fallback);
    localStorage.setItem("books-voice-v1", '{"model":"cloud","voice":"nobody","dialogue":"ghost","rate":"fast"}');
    expect(loadVoicePrefs()).toEqual(fallback);
    localStorage.setItem("books-voice-v1", '{"voiceURI":"English India","rate":1.25}');
    expect(loadVoicePrefs()).toEqual({ ...fallback, rate: 1.25 });
  });
});

// A fake /api/books/files: PUT keeps a piece, GET serves it, DELETE drops a book's pieces.
function fileServer(fail: (url: URL, init?: RequestInit) => boolean = () => false) {
  const pieces = new Map<string, ArrayBuffer>();
  const fn = routeFetch({
    "/api/books/files/*": async (url: URL, init?: RequestInit) => {
      if (fail(url, init)) return new Response(null, { status: 500 });
      const path = url.pathname;
      if (init?.method === "PUT") {
        pieces.set(path, init.body as ArrayBuffer);
        return { ok: true };
      }
      if (init?.method === "DELETE") {
        for (const k of [...pieces.keys()]) if (k.startsWith(`${path}/`)) pieces.delete(k);
        return { ok: true };
      }
      const piece = pieces.get(path);
      return piece ? new Response(piece) : new Response(null, { status: 404 });
    },
  });
  return { fn, pieces };
}

describe("books stored online", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stores a book's file in pieces and notes how many in the library", async () => {
    const { pieces } = fileServer();
    const { entry } = await addUpload(await epubFile());
    const progress: number[] = [];
    await uploadBookFile(entry.id, (done) => progress.push(done));
    const of = loadLibrary()[0].fileParts!;
    expect(of).toBeGreaterThan(1);
    expect(progress).toEqual(Array.from({ length: of }, (_, i) => i + 1));
    expect([...pieces.keys()]).toEqual(Array.from({ length: of }, (_, n) => `/api/books/files/${entry.id}/${n}`));
  });

  it("opens a book on another device by fetching its pieces, and keeps the file there", async () => {
    const { fn } = fileServer();
    const { entry } = await addUpload(await epubFile());
    await uploadBookFile(entry.id);
    await removeFileOnly(entry.id);
    expect((await localIds()).has(entry.id)).toBe(false);

    const seen: [number, number][] = [];
    const book = await openBook(entry.id, (done, total) => seen.push([done, total]));
    expect(book?.title).toBe("The Station Clock");
    expect(seen.at(-1)).toEqual([loadLibrary()[0].fileParts, loadLibrary()[0].fileParts]);
    expect((await localIds()).has(entry.id)).toBe(true);
    const gets = fn.mock.calls.filter(([, init]) => !init?.method).length;
    await openBook(entry.id); // now it opens from the device
    expect(fn.mock.calls.filter(([, init]) => !init?.method).length).toBe(gets);
  });

  it("refuses a damaged copy and keeps nothing, and says when it can't download", async () => {
    const { pieces } = fileServer();
    const { entry } = await addUpload(await epubFile());
    await uploadBookFile(entry.id);
    await removeFileOnly(entry.id);
    pieces.set(`/api/books/files/${entry.id}/0`, new Uint8Array([9, 9, 9]).buffer);
    await expect(openBook(entry.id)).rejects.toThrow(new BookFileError("The stored copy of this book is damaged."));
    expect((await localIds()).has(entry.id)).toBe(false);

    fileServer(() => true);
    await expect(fetchBookFile(loadLibrary()[0])).rejects.toThrow("Couldn't download the book");
    await expect(fetchBookFile({ ...loadLibrary()[0], fileParts: undefined })).rejects.toThrow("isn't stored online");
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    await expect(fetchBookFile(loadLibrary()[0])).rejects.toBeInstanceOf(BookFileError);
  });

  it("finds nothing to open when the file is neither here nor online", async () => {
    const { entry } = await addUpload(await epubFile());
    await removeFileOnly(entry.id);
    expect(await openBook(entry.id)).toBeNull();
  });

  it("stores every book on this device that isn't online yet, one round at a time", async () => {
    const { fn } = fileServer();
    const a = await addUpload(await epubFile());
    const b = await addUpload(await epubFile({ title: "Second Book" }));
    await uploadBookFile(a.entry.id);
    const named: string[] = [];
    const round = storeMissingFiles((e) => named.push(e.title));
    expect(storeMissingFiles()).toBe(round); // one round at a time
    expect(await round).toBe(1);
    expect(named).toEqual(["Second Book"]);
    expect(loadLibrary().every((e) => e.fileParts)).toBe(true);
    const puts = fn.mock.calls.length;
    expect(await storeMissingFiles()).toBe(0);
    expect(fn.mock.calls.length).toBe(puts);
    expect(b.entry.id).not.toBe(a.entry.id);
  });

  it("stops a round when a piece fails, and tries again next time", async () => {
    let down = true;
    fileServer(() => down);
    await addUpload(await epubFile());
    expect(await storeMissingFiles()).toBe(0);
    expect(loadLibrary()[0].fileParts).toBeUndefined();
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    await expect(uploadBookFile(loadLibrary()[0].id)).rejects.toThrow("Couldn't save the book online");
    down = false;
    fileServer(() => down);
    expect(await storeMissingFiles()).toBe(1);
  });

  it("deletes what it stored when the book is removed while it is being stored", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { pieces } = fileServer();
    const store = routeFetch({
      "/api/books/files/*": async (url: URL, init?: RequestInit) => {
        if (init?.method === "PUT") {
          await held;
          pieces.set(url.pathname, init.body as ArrayBuffer);
          return { ok: true };
        }
        for (const k of [...pieces.keys()]) if (k.startsWith(`${url.pathname}/`)) pieces.delete(k);
        return { ok: true };
      },
    });
    const { entry } = await addUpload(await epubFile());
    const storing = uploadBookFile(entry.id);
    await removeBook(entry.id);
    release();
    await storing;
    expect(pieces.size).toBe(0);
    expect(store.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("can't store a book whose file isn't on this device", async () => {
    fileServer();
    const { entry } = await addUpload(await epubFile());
    await removeFileOnly(entry.id);
    await expect(uploadBookFile(entry.id)).rejects.toThrow("The file isn't on this device.");
    expect(await storeMissingFiles()).toBe(0);
  });

  it("deletes the online copy when a stored book is removed, and asks nothing for one that isn't", async () => {
    const { fn, pieces } = fileServer();
    const stored = await addUpload(await epubFile());
    await uploadBookFile(stored.entry.id);
    const local = await addUpload(await epubFile({ title: "Second Book" }));
    await removeBook(local.entry.id);
    expect(fn.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    await removeBook(stored.entry.id);
    expect(pieces.size).toBe(0);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    const again = await addUpload(await epubFile({ title: "Third Book" }));
    fileServer();
    await uploadBookFile(again.entry.id);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    await expect(removeBook(again.entry.id)).resolves.toBeUndefined(); // offline: the pieces just stay
  });
});

describe("places saved before the numbering changed", () => {
  // Old numbering: one chapter per file, "war12" with its note number, loose text missing.
  const book = {
    bodies: ["<div>A loose line.</div><h2>I</h2><p>It rained. The war<sup>12</sup> began.</p><h2 id=\"two\">II</h2><p>It ended.</p>"],
    nav: `<li><a href="text/ch0.xhtml">I</a></li><li><a href="text/ch0.xhtml#two">II</a></li>`,
  };
  const setOld = (extra: object) => {
    const doc = JSON.parse(localStorage.getItem("reel-radar-books")!);
    Object.assign(doc.items[0], extra);
    localStorage.setItem("reel-radar-books", JSON.stringify(doc));
  };

  it("are moved to the same sentences when the book is opened", async () => {
    const { entry } = await addUpload(await epubFile(book));
    setOld({
      updatedAt: 500,
      position: { chapter: 0, sentence: 4 },
      marks: [{ id: "highlight:0:2", kind: "highlight", chapter: 0, sentence: 2, text: "The war12 began.", at: 100 }],
    });
    const opened = await openBook(entry.id);
    const place = loadPosition(entry.id)!;
    expect(opened!.chapters[place.chapter].sentences[place.sentence]).toBe("It ended.");
    expect(place).toMatchObject({ chapter: 1, updatedAt: 500 });
    const [mark] = loadMarks(entry.id);
    expect(mark.text).toBe("The war began.");
    expect(opened!.chapters[mark.chapter].sentences[mark.sentence]).toBe("The war began.");
  });

  it("keep a recording's section, and an old link opens at its sentence", async () => {
    const { entry } = await addUpload(await epubFile(book));
    setOld({ position: { chapter: 5, sentence: 30 }, recording: { id: "1", title: "R", at: 1 } });
    saveMode(entry.id, "recording");
    const opened = await openBook(entry.id);
    expect(loadPosition(entry.id)).toMatchObject({ chapter: 5, sentence: 30 });
    expect(await placeNow(entry.id, opened!, { chapter: 0, sentence: 4 })).toMatchObject({ chapter: 1, sentence: 1 });
    await removeFileOnly(entry.id);
    const again = { ...opened! };
    expect(await placeNow(entry.id, again, { chapter: 0, sentence: 4 })).toEqual({ chapter: 0, sentence: 4 }); // no file to look in
  });
});
