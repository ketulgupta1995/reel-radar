// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test/fixtures";
import { bookRate, setBookRate, sayingsFor, saveSharedSaying, removeSharedSaying, BOOKS_DOC, BookEntry, addEntry, commitPosition, loadLibrary, loadPosition, loadRecording, mergeBooks, pushPosition, removeEntry, removedIds, savePosition, setBookSizes, setFileParts, setFinished, setRecording, syncBooks, loadShelf, addListening, loadListening, mergeListening, dayKey, loadMarks, saveMark, removeMark, markId, mergeMarks, loadPauseMarks, keepPauseMark, PAUSE_KEEP_MS, dialogueOn, setDialogue, loadSayings, saveSaying, removeSaying, mergeSayings, hasOldPlaces, movePlaces, isOldMark, Feed, loadFeeds, followFeed, unfollowFeed, dropPosts, mergeFeeds } from "./booksDoc";
import { MAX_SAYINGS } from "./sayings";

const entry = (id: string, extra: Partial<BookEntry> = {}): BookEntry => ({ id, title: `Book ${id}`, author: "A. Writer", source: "upload", hash: id.repeat(4), addedAt: 100, ...extra });
const META = `reel-radar-sync:${BOOKS_DOC}`;
const dirty = () => JSON.parse(localStorage.getItem(META) || "{}").dirty === true;
const item = (id: string, updatedAt: number, extra: object = {}) => ({ entry: entry(id), updatedAt, ...extra });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ etag: '"e"', docs: {} })));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PDF entries", () => {
  it("keep their format through saving a place and through a merge in either direction", () => {
    addEntry(entry("a", { format: "pdf" }));
    savePosition("a", 2, 3);
    expect(loadLibrary()[0].format).toBe("pdf");

    const pdf = item("p", 5, { entry: entry("p", { format: "pdf" }) });
    const moved = { ...pdf, position: { chapter: 1, sentence: 1 }, updatedAt: 9 }; // an older client that doesn't know `format` moves the place
    expect(mergeBooks({ items: [pdf] }, { items: [moved] }).items[0]).toMatchObject({ position: { chapter: 1, sentence: 1 }, entry: { format: "pdf" } });
    expect(mergeBooks({ items: [moved] }, { items: [pdf] }).items[0]).toMatchObject({ position: { chapter: 1, sentence: 1 }, entry: { format: "pdf" } });
  });

  it("do not make an EPUB entry a PDF, and a PDF added on one device appears on another", () => {
    const epub = item("e", 5);
    const pdf = item("p", 6, { entry: entry("p", { format: "pdf" }) });
    const merged = mergeBooks({ items: [epub] }, { items: [pdf] }).items;
    expect(merged.find((i) => i.entry.id === "e")!.entry.format).toBeUndefined();
    expect(merged.find((i) => i.entry.id === "p")!.entry.format).toBe("pdf");
  });
});

describe("library and positions", () => {
  it("lists books newest first and marks the doc for syncing", () => {
    expect(loadLibrary()).toEqual([]);
    addEntry(entry("a", { addedAt: 100 }));
    addEntry(entry("b", { addedAt: 200 }));
    expect(loadLibrary().map((b) => b.id)).toEqual(["b", "a"]);
    expect(dirty()).toBe(true);
  });

  it("notes a book's file stored online, once, and queues it for syncing", () => {
    addEntry(entry("a"));
    localStorage.removeItem("reel-radar-sync:books");
    setFileParts("a", 4);
    expect(loadLibrary()[0].fileParts).toBe(4);
    expect(dirty()).toBe(true);
    localStorage.removeItem("reel-radar-sync:books");
    setFileParts("a", 4);
    setFileParts("missing", 2);
    expect(dirty()).toBe(false);
  });

  it("notes chapter sizes and finishing, and sorts the shelf into books being read and finished ones", () => {
    vi.useFakeTimers({ now: 1000 });
    addEntry(entry("a"));
    addEntry(entry("b"));
    addEntry(entry("c"));
    vi.setSystemTime(2000);
    savePosition("a", 1, 3);
    localStorage.removeItem(META);
    setBookSizes("a", [5, 9]);
    expect(loadLibrary().find((b) => b.id === "a")?.sizes).toEqual([5, 9]);
    expect(dirty()).toBe(true);
    localStorage.removeItem(META);
    setBookSizes("a", [5, 9]); // the same: nothing to sync
    setBookSizes("missing", [1]);
    setFinished("missing", true);
    setFinished("b", false); // not finished already
    expect(dirty()).toBe(false);

    vi.setSystemTime(3000);
    setFinished("c", true);
    vi.setSystemTime(4000);
    setFinished("b", true);
    const shelf = loadShelf();
    expect(shelf.reading.map((s) => [s.entry.id, s.position])).toEqual([["a", { chapter: 1, sentence: 3, v: 2 }]]);
    expect(shelf.finished.map((s) => [s.entry.id, s.finishedAt])).toEqual([["b", 4000], ["c", 3000]]);
    setFinished("b", false);
    expect(loadShelf().reading.map((s) => s.entry.id)).toContain("b");
    removeEntry("a");
    setBookSizes("a", [1]);
    setFinished("a", true);
    expect(loadShelf().reading.map((s) => s.entry.id)).not.toContain("a");
  });

  it("removes a book from the library but remembers that it was removed", () => {
    addEntry(entry("a"));
    savePosition("a", 1, 2);
    removeEntry("a");
    removeEntry("a"); // twice does nothing more
    removeEntry("nope");
    expect(loadLibrary()).toEqual([]);
    expect(removedIds()).toEqual(["a"]);
    expect(loadPosition("a")).toBeUndefined();
    savePosition("a", 3, 3); // a removed book keeps no place
    expect(loadPosition("a")).toBeUndefined();
  });

  it("adding a removed book again brings it back without its old place", () => {
    addEntry(entry("a"));
    savePosition("a", 1, 2);
    removeEntry("a");
    addEntry(entry("a"));
    expect(loadLibrary().map((b) => b.id)).toEqual(["a"]);
    expect(loadPosition("a")).toBeUndefined();
    expect(removedIds()).toEqual([]);
  });

  it("saves a position at once but only queues it for syncing when committed", () => {
    addEntry(entry("a"));
    localStorage.setItem(META, JSON.stringify({ etag: '"e"', dirty: false }));
    expect(loadPosition("a")).toBeUndefined();

    savePosition("a", 2, 14);
    savePosition("a", 2, 15);
    expect(loadPosition("a")).toMatchObject({ chapter: 2, sentence: 15 });
    expect(dirty()).toBe(false);

    commitPosition();
    expect(dirty()).toBe(true);
  });

  it("ignores a position that hasn't changed, a book that isn't there, and a commit with nothing to queue", () => {
    addEntry(entry("a"));
    commitPosition(); // the add already queued the doc; clear it to see what commits do
    localStorage.setItem(META, JSON.stringify({ dirty: false }));
    savePosition("a", 1, 1);
    commitPosition();
    localStorage.setItem(META, JSON.stringify({ dirty: false }));
    savePosition("a", 1, 1);
    savePosition("missing", 1, 1);
    commitPosition();
    expect(dirty()).toBe(false);
  });

  it("pushes at once when the page is going away", async () => {
    addEntry(entry("a"));
    savePosition("a", 1, 1);
    pushPosition();
    await vi.waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([, init]) => (init as RequestInit)?.method === "POST")).toBe(true));
  });

  it("starts empty when the saved doc is damaged", () => {
    localStorage.setItem("reel-radar-books", "{oops");
    expect(loadLibrary()).toEqual([]);
    localStorage.setItem("reel-radar-books", '{"items":5}');
    expect(loadLibrary()).toEqual([]);
  });
});

describe("chosen recording", () => {
  it("is remembered per book, can be cleared, and syncs", () => {
    addEntry(entry("a"));
    expect(loadRecording("a")).toBeNull();
    localStorage.setItem(META, JSON.stringify({ dirty: false }));
    setRecording("a", { id: "253", title: "Pride and Prejudice" });
    expect(loadRecording("a")).toEqual({ id: "253", title: "Pride and Prejudice" });
    expect(dirty()).toBe(true);
    setRecording("a", null);
    expect(loadRecording("a")).toBeNull();
    setRecording("missing", { id: "1", title: "x" }); // no such book: nothing happens
    expect(loadRecording("missing")).toBeNull();
    removeEntry("a");
    setRecording("a", { id: "1", title: "x" });
    expect(loadRecording("a")).toBeNull();
  });
});

describe("books saved before syncing existed", () => {
  it("moves the old library and places into the synced doc, once", () => {
    localStorage.setItem("books-library-v1", JSON.stringify([entry("a", { addedAt: 5 }), entry("b", { addedAt: 9 })]));
    localStorage.setItem("books-position-v1", JSON.stringify({ a: { chapter: 3, sentence: 7, updatedAt: 50 } }));
    expect(loadLibrary().map((b) => b.id)).toEqual(["b", "a"]);
    expect(loadPosition("a")).toMatchObject({ chapter: 3, sentence: 7 });
    expect(loadPosition("b")).toBeUndefined();
    expect(localStorage.getItem("books-library-v1")).toBeNull();
    expect(localStorage.getItem("books-position-v1")).toBeNull();
    expect(dirty()).toBe(true);
  });

  it("drops damaged or empty old data without queueing anything", () => {
    localStorage.setItem("books-library-v1", "{oops");
    localStorage.setItem("books-position-v1", "[]");
    expect(loadLibrary()).toEqual([]);
    expect(localStorage.getItem("books-library-v1")).toBeNull();
    expect(dirty()).toBe(false);
  });
});

describe("listening time", () => {
  it("adds up per day on this device without queueing a push, and keeps it through other changes", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 10) });
    addListening(30);
    addListening(15.5);
    addListening(0);
    addListening(-4);
    addListening(Number.NaN);
    expect(loadListening()).toEqual({ "2026-12-20": 45.5 });
    expect(dirty()).toBe(false);
    addEntry(entry("a")); // a later write of the library keeps the time
    vi.setSystemTime(new Date(2026, 11, 21, 9));
    addListening(60);
    expect(loadListening()).toEqual({ "2026-12-20": 45.5, "2026-12-21": 60 });
    expect(localStorage.getItem("books-device-v1")).toMatch(/^[a-z0-9]+$/);
  });

  it("merges each device's count by its larger value, so two devices on one day add up", () => {
    expect(mergeListening({ d1: { phone: 100, laptop: 20 } }, { d1: { phone: 60, laptop: 50 }, d2: { phone: 5 } })).toEqual({
      d1: { phone: 100, laptop: 50 },
      d2: { phone: 5 },
    });
    expect(mergeListening(undefined, { d1: { x: -1, y: "a" as unknown as number } })).toEqual({});
    expect(mergeBooks({ items: [], listening: { d: { a: 1 } } }, { items: [] })).toEqual({ items: [], listening: { d: { a: 1 } } });
    expect(mergeBooks({ items: [] }, { items: [] })).toEqual({ items: [] });
  });

  it("names days by the local calendar", () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("mergeBooks", () => {
  const doc = (...items: ReturnType<typeof item>[]) => ({ items });

  it("keeps chapter sizes from either copy and the later finish or restart", () => {
    const sized = { entry: entry("a", { sizes: [3, 4] }), updatedAt: 10, finished: { done: true, at: 15 } };
    const moved = item("a", 30, { position: { chapter: 1, sentence: 1 } });
    for (const merged of [mergeBooks(doc(sized), doc(moved)), mergeBooks(doc(moved), doc(sized))]) {
      expect(merged.items[0]).toMatchObject({ entry: { sizes: [3, 4] }, finished: { done: true, at: 15 }, position: { chapter: 1, sentence: 1 } });
    }
    const restarted = item("a", 5, { finished: { done: false, at: 40 } });
    expect(mergeBooks(doc(sized), doc(restarted)).items[0].finished).toEqual({ done: false, at: 40 });
    expect(mergeBooks(doc(restarted), doc(sized)).items[0].finished).toEqual({ done: false, at: 40 });
  });

  it("keeps a file known as stored online whichever copy of the book wins", () => {
    const stored = { entry: entry("a", { fileParts: 3 }), updatedAt: 10 };
    const moved = item("a", 30, { position: { chapter: 2, sentence: 5 } });
    for (const merged of [mergeBooks(doc(stored), doc(moved)), mergeBooks(doc(moved), doc(stored))]) {
      expect(merged.items[0]).toMatchObject({ entry: { fileParts: 3 }, position: { chapter: 2, sentence: 5 }, updatedAt: 30 });
    }
    const later = { entry: entry("a", { fileParts: 3 }), updatedAt: 40 };
    expect(mergeBooks(doc(later), doc(moved)).items[0].entry.fileParts).toBe(3);
    expect(mergeBooks(doc(item("a", 1)), doc(item("a", 2))).items[0].entry.fileParts).toBeUndefined();
  });

  it("keeps the newest change to a book, so the latest position wins", () => {
    const local = doc(item("a", 10, { position: { chapter: 1, sentence: 1 } }));
    const server = doc(item("a", 20, { position: { chapter: 4, sentence: 9 } }));
    const base = doc(item("a", 5));
    expect(mergeBooks(local, server, base).items[0].position).toEqual({ chapter: 4, sentence: 9 });
    expect(mergeBooks(server, local, base).items[0].position).toEqual({ chapter: 4, sentence: 9 });
  });

  it("keeps a recording chosen on one device and a place saved later on another", () => {
    const chosen = item("a", 10, { recording: { id: "253", title: "P&P" }, recordingAt: 20 });
    const moved = item("a", 30, { position: { chapter: 4, sentence: 1 } });
    for (const merged of [mergeBooks(doc(chosen), doc(moved)), mergeBooks(doc(moved), doc(chosen))]) {
      expect(merged.items[0]).toMatchObject({ recording: { id: "253" }, position: { chapter: 4, sentence: 1 }, updatedAt: 30 });
    }
  });

  it("takes the later choice of recording, including clearing it", () => {
    const first = item("a", 10, { recording: { id: "1", title: "One" }, recordingAt: 20 });
    const later = item("a", 10, { recording: { id: "2", title: "Two" }, recordingAt: 40 });
    const cleared = item("a", 10, { recording: null, recordingAt: 50 });
    expect(mergeBooks(doc(first), doc(later)).items[0].recording).toEqual({ id: "2", title: "Two" });
    expect(mergeBooks(doc(later), doc(first)).items[0].recording).toEqual({ id: "2", title: "Two" });
    expect(mergeBooks(doc(later), doc(cleared)).items[0].recording).toBeNull();
    expect(mergeBooks(doc(item("a", 1)), doc(item("a", 2, { position: { chapter: 1, sentence: 1 } }))).items[0]).not.toHaveProperty("recordingAt");
  });

  it("keeps books that only one side has, and a removal can't be undone by an older or newer copy", () => {
    const removed = { entry: entry("a"), removed: true as const, updatedAt: 10 };
    const moved = item("a", 99, { position: { chapter: 2, sentence: 2 } });
    for (const merged of [mergeBooks(doc(moved), doc(removed), doc(item("a", 1))), mergeBooks(doc(removed), doc(moved), doc(item("a", 1)))]) {
      expect(merged.items).toHaveLength(1);
      expect(merged.items[0]).toMatchObject({ removed: true });
      expect(merged.items[0].position).toBeUndefined();
    }
    expect(mergeBooks(doc(item("a", 1)), doc(item("b", 2))).items.map((i) => i.entry.id).sort()).toEqual(["a", "b"]);
    expect(mergeBooks({ items: undefined } as never, { items: undefined } as never).items).toEqual([]);
  });
});

// Two devices (each with its own browser storage) and one server, to see a library follow you.
describe("two devices", () => {
  let server: { etag: string; data: unknown } | null;
  let version: number;
  const devices: Record<string, Record<string, string>> = { phone: {}, laptop: {} };

  beforeEach(() => {
    server = null;
    version = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const url = new URL(input, "http://localhost");
        if (init?.method === "POST") {
          const { data, baseEtag } = JSON.parse(init.body as string);
          if (server && baseEtag !== server.etag) return jsonResponse(server, { status: 409 });
          if (!server && baseEtag) return jsonResponse({ etag: null, data: null }, { status: 409 });
          server = { etag: `"v${++version}"`, data };
          return jsonResponse({ etag: server.etag });
        }
        const sent = url.searchParams.get("keys")!.split(":")[1];
        const doc = !server ? null : sent === server.etag ? { etag: server.etag, unchanged: true } : server;
        return jsonResponse({ docs: { [BOOKS_DOC]: doc } });
      })
    );
    devices.phone = {};
    devices.laptop = {};
  });

  // Run `fn` as one device: its storage is swapped in, and saved again afterwards.
  async function on<T>(name: keyof typeof devices, fn: () => Promise<T> | T): Promise<T> {
    localStorage.clear();
    Object.entries(devices[name]).forEach(([k, v]) => localStorage.setItem(k, v));
    try {
      return await fn();
    } finally {
      devices[name] = Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)!]));
    }
  }
  const push = async () => {
    commitPosition();
    const { flush } = await import("@/lib/sync");
    await flush([BOOKS_DOC]);
  };

  it("shows a book and your place on another device, and follows a move back", async () => {
    await on("phone", async () => {
      addEntry(entry("a"));
      savePosition("a", 2, 30);
      await push();
    });

    await on("laptop", async () => {
      expect(loadLibrary()).toEqual([]);
      await syncBooks(true);
      expect(loadLibrary().map((b) => b.id)).toEqual(["a"]);
      expect(loadPosition("a")).toMatchObject({ chapter: 2, sentence: 30 });
      await new Promise((r) => setTimeout(r, 5));
      savePosition("a", 3, 4); // later than the phone's
      await push();
    });

    await on("phone", async () => {
      await syncBooks(true);
      expect(loadPosition("a")).toMatchObject({ chapter: 3, sentence: 4 });
    });
  });

  it("removes a book everywhere, even if the other device moved on after", async () => {
    await on("phone", async () => {
      addEntry(entry("a"));
      await push();
    });
    await on("laptop", async () => {
      await syncBooks(true);
      await new Promise((r) => setTimeout(r, 5));
      removeEntry("a");
      await push();
    });
    await on("phone", async () => {
      await new Promise((r) => setTimeout(r, 5));
      savePosition("a", 5, 5); // moves on without having seen the removal
      commitPosition();
      await syncBooks(true);
      expect(loadLibrary()).toEqual([]);
      expect(removedIds()).toEqual(["a"]);
    });
  });
});

describe("dialogue voice per book", () => {
  it("is on for books and off for articles until chosen, and the later choice wins a merge", () => {
    addEntry(entry("b"));
    addEntry({ ...entry("a"), source: "article", sourceId: "article:https://example.com/x" });
    expect([dialogueOn("b"), dialogueOn("a"), dialogueOn("missing")]).toEqual([true, false, true]);
    setDialogue("b", false);
    setDialogue("missing", false);
    expect(dialogueOn("b")).toBe(false);
    const merged = mergeBooks({ items: [item("x", 50, { dialogue: { on: false, at: 30 } })] }, { items: [item("x", 60, { dialogue: { on: true, at: 20 } })] });
    expect(merged.items[0].dialogue).toEqual({ on: false, at: 30 });
    expect(mergeBooks({ items: [item("x", 50)] }, { items: [item("x", 40, { dialogue: { on: false, at: 5 } })] }).items[0].dialogue).toEqual({ on: false, at: 5 });
  });
});

describe("speed per book", () => {
  it("is kept with the book and shown on the shelf, and the later choice wins a merge", () => {
    addEntry(entry("b"));
    expect(bookRate("b")).toBeUndefined();
    setBookRate("b", 1.4);
    setBookRate("missing", 2);
    expect([bookRate("b"), bookRate("missing")]).toEqual([1.4, undefined]);
    expect(loadShelf().reading[0].rate).toBe(1.4);
    const merged = mergeBooks({ items: [item("x", 50, { rate: { value: 1.4, at: 30 } })] }, { items: [item("x", 60, { rate: { value: 1, at: 20 } })] });
    expect(merged.items[0].rate).toEqual({ value: 1.4, at: 30 });
    expect(mergeBooks({ items: [item("x", 50)] }, { items: [item("x", 40, { rate: { value: 2, at: 5 } })] }).items[0].rate).toEqual({ value: 2, at: 5 });
  });
});

describe("say it like for all books", () => {
  it("counts in every book unless the book has its own, and survives other changes", () => {
    addEntry(entry("a"));
    expect(saveSharedSaying("Rao", "Rau")).toBe(true);
    expect(saveSharedSaying("", "x")).toBe(false);
    saveSaying("a", "rao", "Rah");
    setBookRate("a", 2);
    expect(sayingsFor("a")).toEqual([{ word: "rao", say: "Rah" }]);
    expect(sayingsFor("b")).toEqual([{ word: "Rao", say: "Rau", all: true }]);
    removeSharedSaying("RAO");
    expect(sayingsFor("b")).toEqual([]);
  });
  it("merges word by word, and a copy without any drops nothing", () => {
    const sayings = [{ word: "Rao", say: "Rau", at: 10 }];
    expect(mergeBooks({ items: [], sayings }, { items: [] }).sayings).toEqual(sayings);
    expect(mergeBooks({ items: [], sayings }, { items: [], sayings: [{ word: "rao", say: "", at: 20, deleted: true }] }).sayings).toEqual([{ word: "rao", say: "", at: 20, deleted: true }]);
    expect(mergeBooks({ items: [] }, { items: [] })).not.toHaveProperty("sayings");
  });
});

describe("highlights, notes and bookmarks", () => {
  const mark = (kind: "highlight" | "bookmark", sentence: number, at: number, extra: object = {}) => ({ id: markId(kind, 0, sentence), kind, chapter: 0, sentence, text: `S${sentence}`, at, ...extra });

  it("saves, changes and removes marks, in reading order, and queues them for syncing", () => {
    addEntry(entry("m"));
    localStorage.setItem(META, JSON.stringify({ dirty: false }));
    saveMark("m", { kind: "highlight", chapter: 1, sentence: 2, text: "Later.", note: "  " });
    saveMark("m", { kind: "bookmark", chapter: 0, sentence: 5, text: "Earlier." });
    saveMark("m", { kind: "bookmark", chapter: 1, sentence: 2, text: "Later." });
    expect(dirty()).toBe(true);
    expect(loadMarks("m").map((m) => [m.kind, m.chapter, m.sentence, m.note])).toEqual([
      ["bookmark", 0, 5, undefined],
      ["bookmark", 1, 2, undefined],
      ["highlight", 1, 2, undefined],
    ]);
    saveMark("m", { kind: "highlight", chapter: 1, sentence: 2, text: "Later.", note: " Good. " });
    expect(loadMarks("m").find((m) => m.kind === "highlight")?.note).toBe("Good.");
    removeMark("m", "bookmark", 0, 5);
    expect(loadMarks("m")).toHaveLength(2);
    expect(loadMarks("missing")).toEqual([]);
    saveMark("missing", { kind: "bookmark", chapter: 0, sentence: 0, text: "x" });
    expect(loadMarks("missing")).toEqual([]);
  });

  it("keeps one pause mark per sentence, apart from the other marks, for 7 days", () => {
    addEntry(entry("p"));
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now - PAUSE_KEEP_MS - 1);
    saveMark("p", { kind: "pause", chapter: 0, sentence: 1, text: "Old." });
    spy.mockReturnValue(now - 10);
    saveMark("p", { kind: "pause", chapter: 0, sentence: 2, text: "Two." });
    spy.mockReturnValue(now);
    saveMark("p", { kind: "pause", chapter: 0, sentence: 2, text: "Two." }); // same sentence: one mark
    expect(loadPauseMarks("p").map((m) => [m.sentence, m.at])).toEqual([[2, now]]);
    expect(loadMarks("p")).toEqual([]);
    keepPauseMark("p", loadPauseMarks("p")[0], "bookmark");
    expect(loadPauseMarks("p")).toEqual([]);
    expect(loadMarks("p").map((m) => [m.kind, m.sentence])).toEqual([["bookmark", 2]]);
    // The old one was dropped on that write.
    expect(JSON.stringify(localStorage.getItem("reel-radar-books"))).not.toContain("Old.");
    const old = { id: markId("pause", 0, 3), kind: "pause" as const, chapter: 0, sentence: 3, text: "x", at: now - PAUSE_KEEP_MS - 1 };
    expect(mergeMarks([old], [])).toEqual([]);
    spy.mockRestore();
  });

  it("merges mark by mark, the later change winning, and a removal staying removed", () => {
    expect(mergeMarks([mark("highlight", 1, 10), mark("bookmark", 2, 10)], [mark("highlight", 1, 20, { note: "n" }), mark("bookmark", 3, 5)])).toEqual([
      mark("highlight", 1, 20, { note: "n" }),
      mark("bookmark", 2, 10),
      mark("bookmark", 3, 5),
    ]);
    const gone = { ...mark("highlight", 1, 30), text: "", deleted: true as const };
    const merged = mergeBooks({ items: [item("a", 50, { marks: [gone] })] }, { items: [item("a", 60, { marks: [mark("highlight", 1, 20), mark("bookmark", 4, 25)] })] });
    expect(merged.items[0].marks).toEqual([gone, mark("bookmark", 4, 25)]);
    // Neither copy has marks: none are added.
    expect(mergeBooks({ items: [item("a", 1, { position: { chapter: 0, sentence: 1 } })] }, { items: [item("a", 2)] }).items[0]).not.toHaveProperty("marks");
  });
});

describe("say it like", () => {
  it("keeps a book's words in the order added, changes one in any case, removes it, and syncs", () => {
    addEntry(entry("s"));
    localStorage.removeItem(META);
    expect(saveSaying("s", " Rao ", " Rau ")).toBe(true);
    expect(dirty()).toBe(true);
    expect(saveSaying("s", "Ngozi", "en-GO-zee")).toBe(true);
    expect(saveSaying("s", "rao", "Rah-o")).toBe(true);
    expect(loadSayings("s")).toEqual([
      { word: "Ngozi", say: "en-GO-zee" },
      { word: "rao", say: "Rah-o" },
    ]);
    removeSaying("s", "NGOZI");
    expect(loadSayings("s")).toEqual([{ word: "rao", say: "Rah-o" }]);
    expect(saveSaying("s", "", "x")).toBe(false);
    expect(saveSaying("missing", "a", "b")).toBe(false);
    expect(loadSayings("missing")).toEqual([]);
  });

  it("refuses more than the limit, but still changes or removes one", () => {
    addEntry(entry("f"));
    for (let i = 0; i < MAX_SAYINGS; i++) saveSaying("f", `w${i}`, "x");
    expect(saveSaying("f", "one more", "x")).toBe(false);
    expect(saveSaying("f", "w1", "y")).toBe(true);
    removeSaying("f", "w2");
    expect(loadSayings("f")).toHaveLength(MAX_SAYINGS - 1);
    expect(saveSaying("f", "one more", "x")).toBe(true);
  });

  it("has none for a removed book", () => {
    addEntry(entry("r"));
    saveSaying("r", "a", "b");
    removeEntry("r");
    expect(loadSayings("r")).toEqual([]);
    expect(saveSaying("r", "a", "c")).toBe(false);
  });

  it("merges word by word, any case, the later change winning, removals included", () => {
    const a = [{ word: "Rao", say: "Rau", at: 10 }, { word: "x", say: "y", at: 5 }];
    const b = [{ word: "rao", say: "Rah", at: 20 }, { word: "X", say: "", at: 9, deleted: true as const }];
    expect(mergeSayings(a, b)).toEqual([{ word: "rao", say: "Rah", at: 20 }, { word: "X", say: "", at: 9, deleted: true }]);
    expect(mergeSayings()).toEqual([]);
    const merged = mergeBooks({ items: [item("m", 1, { sayings: a })] }, { items: [item("m", 2, { sayings: b })] }).items[0];
    expect(merged.sayings).toHaveLength(2);
    expect(mergeBooks({ items: [item("m", 1)] }, { items: [item("m", 2)] }).items[0]).not.toHaveProperty("sayings");
  });
});

describe("moving places to the new numbering", () => {
  const old = (kind: "highlight" | "bookmark", sentence: number, at: number, extra: object = {}) => ({ id: markId(kind, 0, sentence), kind, chapter: 0, sentence, text: `S${sentence}`, at, ...extra });
  const put = (extra: object, more: Partial<BookEntry> = {}) => localStorage.setItem("reel-radar-books", JSON.stringify({ items: [{ entry: entry("a", more), updatedAt: 500, ...extra }] }));
  const stored = () => JSON.parse(localStorage.getItem("reel-radar-books")!).items[0];
  // Chapter 0 became chapter 1, and its sentences moved up by one.
  const move = (p: { chapter: number; sentence: number }) => ({ chapter: 1, sentence: Math.max(0, p.sentence - 1), text: `N${p.sentence}` });

  it("moves the place and marks once, keeping their times, and leaves removal markers", () => {
    put({ position: { chapter: 0, sentence: 5 }, marks: [old("highlight", 3, 100, { note: "Mine" }), old("bookmark", 4, 200)] });
    localStorage.removeItem(META);
    expect(hasOldPlaces("a")).toBe(true);
    movePlaces("a", move);
    expect(dirty()).toBe(true);
    expect(loadPosition("a")).toEqual({ chapter: 1, sentence: 4, updatedAt: 500 });
    expect(loadMarks("a").map((m) => [m.id, m.sentence, m.text, m.note, m.at])).toEqual([
      ["highlight:1:2@2", 2, "N3", "Mine", 100],
      ["bookmark:1:3@2", 3, "N4", undefined, 200],
    ]);
    expect(loadMarks("a").some((m) => isOldMark(entry("a"), m))).toBe(false);
    expect(stored().marks.filter((m: { deleted?: true }) => m.deleted).map((m: { id: string; at: number }) => [m.id, m.at])).toEqual([["highlight:0:3", 101], ["bookmark:0:4", 201]]);

    const before = localStorage.getItem("reel-radar-books");
    expect(hasOldPlaces("a")).toBe(false);
    movePlaces("a", move);
    expect(localStorage.getItem("reel-radar-books")).toBe(before);
  });

  it("beats the unmoved copy in a merge from either side, and brings no mark back", () => {
    put({ position: { chapter: 0, sentence: 5 }, marks: [old("highlight", 3, 100)] });
    const unmoved = { items: [stored()] };
    movePlaces("a", move);
    const moved = { items: [stored()] };
    for (const merged of [mergeBooks(unmoved, moved), mergeBooks(moved, unmoved)]) {
      expect(merged.items[0].position).toEqual({ chapter: 1, sentence: 4, v: 2 });
      expect(merged.items[0].marks!.filter((m) => !m.deleted).map((m) => m.id)).toEqual(["highlight:1:2@2"]);
    }
  });

  it("joins two marks that land on one sentence, keeping both notes, and never overwrites a later change", () => {
    put({ marks: [old("highlight", 0, 100, { note: "First" }), old("highlight", 1, 50, { note: "Second" })] });
    movePlaces("a", move);
    expect(loadMarks("a").map((m) => [m.id, m.at, m.note])).toEqual([["highlight:1:0@2", 100, "First\nSecond"]]);

    put({ marks: [old("highlight", 3, 100, { note: "Old" }), { ...old("highlight", 2, 900, { note: "New" }), id: "highlight:1:2@2", chapter: 1 }] });
    movePlaces("a", move);
    expect(loadMarks("a").map((m) => m.note)).toEqual(["New"]);
  });

  it("keeps a recording's place as it is, and the text of a sentence that is gone", () => {
    put({ position: { chapter: 7, sentence: 30 }, marks: [old("highlight", 3, 100)] });
    movePlaces("a", () => ({ chapter: 0, sentence: 0 }), true);
    expect(loadPosition("a")).toMatchObject({ chapter: 7, sentence: 30 });
    expect(loadMarks("a")[0]).toMatchObject({ sentence: 0, text: "S3" });
    expect(hasOldPlaces("a")).toBe(false);
  });

  it("leaves PDFs, whose numbering didn't change, and removed or missing books alone", () => {
    put({ position: { chapter: 0, sentence: 5 }, marks: [old("highlight", 3, 100)] }, { format: "pdf" });
    expect(hasOldPlaces("a")).toBe(false);
    saveMark("a", { kind: "bookmark", chapter: 0, sentence: 1, text: "x" });
    savePosition("a", 0, 6);
    expect(stored().marks.map((m: { id: string }) => m.id)).toContain("bookmark:0:1");
    expect(stored().position).toEqual({ chapter: 0, sentence: 6 });
    put({ position: { chapter: 0, sentence: 5 }, removed: true });
    expect([hasOldPlaces("a"), hasOldPlaces("missing")]).toEqual([false, false]);
  });
});

describe("sites you follow", () => {
  it("are kept with their dealt-with posts through library changes, and queued for syncing", () => {
    followFeed("https://a.example/feed", "A", ["old", "one"]);
    expect(dirty()).toBe(true);
    addEntry(entry("a"));
    dropPosts("https://a.example/feed", ["two"], ["one", "two"]); // "old" has left the feed
    dropPosts("https://none.example/feed", ["x"], []);
    unfollowFeed("https://none.example/feed");
    expect(loadFeeds()).toMatchObject([{ title: "A", gone: ["one", "two"] }]);
    unfollowFeed("https://a.example/feed");
    expect(loadFeeds()).toEqual([]);
    expect(loadLibrary()).toHaveLength(1);
  });

  it("merge by address: the later follow or unfollow wins, and dealt-with posts add up", () => {
    const feed = (at: number, gone: string[], extra: Partial<Feed> = {}): Feed => ({ url: "u", title: "U", at, gone, ...extra });
    expect(mergeFeeds([feed(1, ["a"])], [feed(1, ["b"])])).toEqual([feed(1, ["a", "b"])]);
    const gone = feed(2, [], { deleted: true });
    expect(mergeFeeds([gone], [feed(1, ["a"])])).toEqual([gone]);
    expect(mergeFeeds([feed(1, ["a"])], [gone])).toEqual([gone]);
    expect(mergeFeeds([gone], [feed(3, ["a"])])).toEqual([feed(3, ["a"])]);
    // A tab from before feeds pushes the doc without them: they come back from this device.
    expect(mergeBooks({ items: [], feeds: [feed(1, [])] }, { items: [] }, { items: [], feeds: [feed(1, [])] }).feeds).toEqual([feed(1, [])]);
  });
});
