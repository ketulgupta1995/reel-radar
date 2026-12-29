// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { act, cleanup, fireEvent, render, screen, waitFor, configure, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addUpload, loadPosition, loadVoicePrefs, savePosition, uploadBookFile } from "@/lib/books/books";
import { bookRate, dayKey, dialogueOn, loadListening, loadMarks, loadRecording, loadShelf, saveMark, setRecording } from "@/lib/books/booksDoc";
import { loadDayLog } from "@/lib/todos/todos";
import { epubFile } from "@/test/epub";
import { pdfFile } from "@/test/pdf";
import { requests, routeFetch } from "@/test/pages";
import { FakeAudio, resetVoice, voice } from "@/test/bookPlayer";
import { pass, skipDelay } from "@/test/timers";

const nav = vi.hoisted(() => ({ params: { id: "" } as Record<string, string> }));
vi.mock("next/navigation", () => ({ useParams: () => nav.params }));

import BookPage from "./page";

// Reading an EPUB (build, hash, parse) is slow when the machine is busy, as it is under coverage.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices());

const tick = () => new Promise((r) => setTimeout(r, 0));
const said = () => FakeAudio.last?.played.map((p) => p.text) ?? [];
const made = () => voice.made.map((m) => m.text);
const finishSpeaking = () =>
  act(async () => {
    FakeAudio.last.onended?.();
    await tick();
  });
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
    await tick();
  });
const sentence = (text: string) => screen.getByRole("button", { name: text });
const queuedBooks = () => JSON.parse(localStorage.getItem("reel-radar-sync:books") ?? "{}").dirty === true;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
  resetVoice();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("scrollTo", vi.fn()); // a chapter change scrolls to the top; jsdom has no scrolling
  URL.createObjectURL = (b: Blob) => `blob:${(b as Blob & { said?: string }).said ?? ""}`;
  URL.revokeObjectURL = () => {};
});

// What another device has: the book in the library, without its file.
async function dropFile(id: string) {
  const db = await new Promise<IDBDatabase>((resolve) => (indexedDB.open("books", 1).onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result)));
  await new Promise((r) => (db.transaction("files", "readwrite").objectStore("files").delete(id).onsuccess = r));
  db.close();
}

async function openUploaded(options?: Parameters<typeof epubFile>[0]) {
  const { entry } = await addUpload(await epubFile(options));
  nav.params.id = entry.id;
  const view = render(<BookPage />);
  await screen.findByRole("heading", { name: "The Station Clock" });
  // The title can show before the chapter is loaded into the player; Play does nothing until it is.
  await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
  return { id: entry.id, ...view };
}

describe("Book page", () => {
  it("shows the chapters and the text of the chosen chapter", async () => {
    await openUploaded();
    expect(screen.getByLabelText("Chapter text").textContent).toContain("Mr. Rao kept the clock fast.");
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    expect(screen.getByLabelText("Chapter text").textContent).toContain("She closed her book.");
    expect(screen.getByRole("link", { name: "Library" }).getAttribute("href")).toBe("/books");
  });

  it("opens a PDF into chapters of pages and plays it like an EPUB", async () => {
    const pages = Array.from({ length: 12 }, (_, i) => `Page ${i + 1} says hello.`);
    const { entry } = await addUpload(pdfFile(pages, { title: "Station Notes" }));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "Station Notes" });
    await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
    expect(screen.getByLabelText("Chapter text").textContent).toContain("Page 1 says hello.");
    expect(within(screen.getByLabelText("Chapter")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Pages 1–10", "Pages 11–12"]);

    await press("Play");
    expect(said()).toEqual(["Page 1 says hello."]);
    await finishSpeaking();
    expect(said()).toEqual(["Page 1 says hello.", "Page 2 says hello."]);
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    expect(screen.getByLabelText("Chapter text").textContent).toContain("Page 11 says hello.");
  });

  it("lists a PDF's outline entries as its chapters", async () => {
    const { entry } = await addUpload(pdfFile(["One says hi.", "Two says hi.", "Three says hi."], { title: "Outlined", outline: [{ title: "Beginning", page: 1 }, { title: "Ending", page: 3 }] }));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "Outlined" });
    await waitFor(() => expect(within(screen.getByLabelText("Chapter")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Beginning", "Ending"]));
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    expect(screen.getByLabelText("Chapter text").textContent).toContain("Three says hi.");
  });

  it("reads a PDF without its running header and page numbers", async () => {
    const names = ["Alpha", "Bravo", "Charlie", "Delta"];
    const pagesWithFurniture = names.map((name, i) => [
      { text: "THE STATION CLOCK", y: 750 },
      { text: `${name} walked in.`, y: 600 },
      { text: `${name} sat down.`, y: 584 },
      { text: `${name} left.`, y: 568 },
      { text: `Page ${i + 1}`, y: 40 },
    ]);
    const { entry } = await addUpload(pdfFile(pagesWithFurniture, { title: "Furnished" }));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "Furnished" });
    await waitFor(() => expect(sentence("Alpha walked in.")).toBeTruthy());
    const text = screen.getByLabelText("Chapter text").textContent ?? "";
    expect(text).not.toMatch(/STATION CLOCK|Page \d/);
    await press("Play");
    expect(said()).toEqual(["Alpha walked in."]);
  });

  it("warns before Play that a two-column PDF may read out of order", async () => {
    const page = Array.from({ length: 14 }, (_, i) => [
      { text: `Left column line ${"a".repeat(i)}.`, y: 700 - i * 16, x: 72 },
      { text: `Right column line ${"b".repeat(i)}.`, y: 700 - i * 16, x: 330 },
    ]).flat();
    const { entry } = await addUpload(pdfFile([page, page, page], { title: "Columns" }));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "Columns" });
    expect((await screen.findByRole("note")).textContent).toBe("This PDF looks like it has two columns, so it may read out of order.");
  });

  it("shows no warning for an ordinary book", async () => {
    await openUploaded();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("speaks a long PDF sentence with no punctuation in pieces under 1,000 characters, highlighting all of it", async () => {
    // Forty lines of one paragraph, about 3,000 characters with no comma or stop: one sentence.
    const words = Array.from({ length: 450 }, (_, i) => `word${i}`);
    const lines = Array.from({ length: 45 }, (_, i) => ({ text: words.slice(i * 10, i * 10 + 10).join(" "), y: 740 - i * 16 }));
    const long = words.join(" ");
    const { entry } = await addUpload(pdfFile([lines], { title: "Run on" }));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "Run on" });
    await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
    await press("Play");
    for (let i = 0; i < 10 && said().join(" ").length < long.length; i++) await finishSpeaking();
    expect(said().length).toBeGreaterThanOrEqual(4);
    expect(said().every((piece) => piece.length <= 1000)).toBe(true);
    expect(said().join(" ")).toBe(long);
    expect(sentence(long).getAttribute("aria-current")).toBe("true");
  });

  it("shows a PDF's text only as text", async () => {
    const { entry } = await addUpload(pdfFile(["<img src=x onerror=alert(1)> Hello there."], { title: "Plain" }));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "Plain" });
    await waitFor(() => expect(sentence("<img src=x onerror=alert(1)> Hello there.")).toBeTruthy());
    expect(document.querySelector("img")).toBeNull();
  });

  it("asks for the file again when it isn't on this device", async () => {
    nav.params.id = "0123456789abcdef";
    render(<BookPage />);
    await waitFor(() => expect(screen.getByText(/isn't on this device/)).toBeTruthy());
  });

  it("opens a book stored online on a device without its file", async () => {
    const pieces = new Map<string, ArrayBuffer>();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    routeFetch({
      "/api/books/files/*": async (url: URL, init?: RequestInit) => {
        if (init?.method === "PUT") {
          pieces.set(url.pathname, init.body as ArrayBuffer);
          return { ok: true };
        }
        await held;
        return new Response(pieces.get(url.pathname));
      },
    });
    const { entry } = await addUpload(await epubFile());
    await uploadBookFile(entry.id);
    await dropFile(entry.id);
    nav.params.id = entry.id;
    render(<BookPage />);
    expect(await screen.findByText("Opening…")).toBeTruthy(); // the first piece is still on its way
    release();
    await screen.findByRole("heading", { name: "The Station Clock" });
    expect(screen.queryByText(/Downloading the book/)).toBeNull();
  });

  it("says why a book stored online couldn't be downloaded", async () => {
    routeFetch({ "/api/books/files/*": (_url: URL, init?: RequestInit) => (init?.method === "PUT" ? { ok: true } : new Response(null, { status: 500 })) });
    const { entry } = await addUpload(await epubFile());
    await uploadBookFile(entry.id);
    await dropFile(entry.id);
    nav.params.id = entry.id;
    render(<BookPage />);
    expect(await screen.findByText("Couldn't download the book. Check your connection and try again.")).toBeTruthy();
  });

  it("treats an unreadable file as missing", async () => {
    nav.params.id = "badbadbadbadbad0";
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("books", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => resolve(req.result);
    });
    db.transaction("files", "readwrite").objectStore("files").put(new TextEncoder().encode("junk").buffer, nav.params.id);
    db.close();
    render(<BookPage />);
    await waitFor(() => expect(screen.getByText(/isn't on this device/)).toBeTruthy());
  });
});

describe("Player", () => {
  it("reads one sentence at a time with the Phonon voice, highlighting the one being read", async () => {
    await openUploaded();
    await press("Play");
    expect(said()).toEqual(["Chapter One"]);
    expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true");

    await finishSpeaking();
    expect(said()).toEqual(["Chapter One", "Mr. Rao kept the clock fast."]);
    expect(sentence("Mr. Rao kept the clock fast.").getAttribute("aria-current")).toBe("true");
    expect(sentence("Chapter One").getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("makes the next sentences while one is read, each once", async () => {
    await openUploaded();
    await press("Play");
    // The chapter's three sentences are all made at once (up to three ahead of the one playing).
    expect(made()).toEqual(["Chapter One", "Mr. Rao kept the clock fast.", "Nobody argued."]);
    await finishSpeaking();
    await finishSpeaking();
    expect(made()).toHaveLength(3);
  });

  it("pauses at once, and playing again repeats that sentence from the clip already made", async () => {
    await openUploaded();
    await press("Play");
    await finishSpeaking();
    const paused = FakeAudio.last.pause.mock.calls.length;
    await press("Pause");
    expect(FakeAudio.last.pause.mock.calls.length).toBeGreaterThan(paused);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();

    const before = said().length;
    await press("Play");
    expect(said().slice(before)).toEqual(["Mr. Rao kept the clock fast."]);
    expect(made().filter((t) => t === "Mr. Rao kept the clock fast.")).toHaveLength(1);
  });

  it("ignores the end of a sentence that was cancelled by a jump", async () => {
    await openUploaded();
    await press("Play");
    const stale = FakeAudio.last.onended!;
    await act(async () => {
      fireEvent.click(sentence("Nobody argued."));
      await tick();
    });
    expect(said()).toEqual(["Chapter One", "Nobody argued."]);
    await act(async () => stale());
    expect(said()).toEqual(["Chapter One", "Nobody argued."]);
    expect(sentence("Nobody argued.").getAttribute("aria-current")).toBe("true");
  });

  it("jumps with a tap, and Back and Forward one skip step (chosen in ⋯, kept per device), without reading while paused", async () => {
    await openUploaded();
    fireEvent.click(sentence("Nobody argued."));
    expect(sentence("Nobody argued.").getAttribute("aria-current")).toBe("true");
    expect(said()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("button", { name: "More" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(screen.getByRole("group", { name: "Skip step" })).getByRole("button", { name: "1" }));
    expect(localStorage.getItem("books-skip-v1")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Back 1 sentences" }));
    expect(sentence("Mr. Rao kept the clock fast.").getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Forward 1 sentences" }));
    expect(sentence("Nobody argued.").getAttribute("aria-current")).toBe("true");
    expect(said()).toEqual([]);
  });

  it("bookmarks the sentence being read in one tap, B and H mark it from the keyboard, and Undo takes it back", async () => {
    const { id } = await openUploaded();
    fireEvent.click(sentence("Nobody argued."));
    fireEvent.click(screen.getByRole("button", { name: "Bookmark this sentence" }));
    expect(screen.getByRole("status").textContent).toContain("Bookmarked");
    expect(loadMarks(id).map((m) => [m.kind, m.sentence])).toEqual([["bookmark", 2]]);
    fireEvent.click(screen.getByRole("button", { name: "Bookmark this sentence" }));
    expect(screen.getByRole("status").textContent).toBe("Already bookmarked");
    fireEvent.keyDown(document.body, { key: "h" });
    expect(screen.getByRole("status").textContent).toContain("Highlighted");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(loadMarks(id).map((m) => m.kind)).toEqual(["bookmark"]);
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    fireEvent.keyDown(document.body, { key: "b" });
    expect(loadMarks(id)).toHaveLength(2);
  });

  it("has chapter and speed controls in ⋯, and the time left at your speed in the player bar", async () => {
    vi.stubGlobal("scrollTo", vi.fn());
    await openUploaded({ chapters: [["One", ["First."]], ["Two", ["Second."]]] });
    const prev = screen.getByRole("button", { name: "Previous chapter" }) as HTMLButtonElement;
    const next = screen.getByRole("button", { name: "Next chapter" }) as HTMLButtonElement;
    expect(prev.disabled).toBe(true);
    fireEvent.click(next);
    expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1");
    expect(next.disabled).toBe(true);
    fireEvent.click(prev);
    expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("0");
    const time = () => screen.getByLabelText("Time left").textContent;
    expect(time()).toBe("under a minute left in chapter · book under a minute");
    fireEvent.click(within(screen.getByRole("group", { name: "Playback speed" })).getByRole("button", { name: "1.5×" }));
    expect(bookRate(nav.params.id)).toBe(1.5);
    expect(within(screen.getByRole("group", { name: "Playback speed" })).getByRole("button", { name: "1.5×" }).getAttribute("aria-pressed")).toBe("true");
    // The speed sits beside the time left; there is no speed control in the bar itself.
    expect(screen.getByLabelText("Time left").parentElement!.textContent).toContain("1.5×");
    expect(screen.queryByRole("combobox", { name: "Playback speed" })).toBeNull();
  });

  it("shows the time left in the chapter and the book, faster at a higher speed", async () => {
    const long = "This sentence is long enough to take a while to say out loud, word by word, by the voice. ";
    await openUploaded({ chapters: [["One", Array.from({ length: 60 }, () => long.trim())], ["Two", Array.from({ length: 60 }, () => long.trim())]] });
    // 60 sentences of 90 characters at 14 a second: about 6 minutes a chapter.
    expect(screen.getByLabelText("Time left").textContent).toBe("6 min left in chapter · book 13 min");
    fireEvent.click(within(screen.getByRole("group", { name: "Playback speed" })).getByRole("button", { name: "2×" }));
    expect(screen.getByLabelText("Time left").textContent).toBe("3 min left in chapter · book 6 min");
  });

  it("carries on into the next chapter, then stops at the end of the book", async () => {
    await openUploaded({ chapters: [["One", ["First."]], ["Two", ["Second."]]] });
    await press("Play");
    await finishSpeaking(); // "One"
    await finishSpeaking(); // "First."
    await waitFor(() => expect(said()).toContain("Two"));
    expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1");
    await finishSpeaking();
    await finishSpeaking(); // "Second."
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(said().at(-1)).toBe("Second.");
  });

  it("marks the book finished at the end of the last chapter, and reading again unmarks it", async () => {
    const { id } = await openUploaded({ chapters: [["One", ["First."]], ["Two", ["Second."]]] });
    expect(loadShelf().reading[0].entry.sizes).toEqual([2, 2]); // known from opening the book
    await press("Play");
    await finishSpeaking(); // "One"
    await finishSpeaking(); // "First."
    await waitFor(() => expect(said()).toContain("Two"));
    expect(loadShelf().finished).toEqual([]);
    await finishSpeaking();
    await finishSpeaking(); // "Second."
    await waitFor(() => expect(loadShelf().finished.map((b) => b.entry.id)).toEqual([id]));

    await press("Play");
    await waitFor(() => expect(loadShelf().finished).toEqual([]));
  });

  it("notes the chapter sizes of a book added before sizes were kept", async () => {
    const { entry } = await addUpload(await epubFile());
    const doc = JSON.parse(localStorage.getItem("reel-radar-books")!);
    delete doc.items[0].entry.sizes;
    localStorage.setItem("reel-radar-books", JSON.stringify(doc));
    nav.params.id = entry.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    await waitFor(() => expect(loadShelf().reading[0].entry.sizes).toEqual([3, 3]));
  });

  it("counts the time played, and sends today's minutes to the Planner when you pause, if linked", async () => {
    localStorage.setItem("books-planner-link-v1", "1");
    await openUploaded();
    await press("Play");
    act(() => {
      for (let t = 1; t <= 90; t++) {
        FakeAudio.last.currentTime = t;
        FakeAudio.last.emit("timeupdate");
      }
    });
    await press("Pause");
    act(() => FakeAudio.last.emit("pause"));
    expect(Object.values(loadListening())).toEqual([90]);
    await waitFor(() => expect(loadDayLog(dayKey(new Date())).counts?.["books-listening"]).toBe(2));
  });

  // Whether the books doc is waiting to be pushed; cleared by hand so a test sees the next change queue it.
  const queued = () => JSON.parse(localStorage.getItem("reel-radar-sync:books") ?? "{}").dirty === true;
  const unqueue = () => localStorage.setItem("reel-radar-sync:books", JSON.stringify({ ...JSON.parse(localStorage.getItem("reel-radar-sync:books") ?? "{}"), dirty: false }));

  it("follows a pause or play from outside the page, and queues the place on that pause", async () => {
    const { id } = await openUploaded();
    await press("Play");
    await finishSpeaking();
    expect(loadPosition(id)).toMatchObject({ chapter: 0, sentence: 1 });
    // A clip ending pauses the element too: that is no pause of yours.
    FakeAudio.last.ended = true;
    act(() => FakeAudio.last.pause());
    FakeAudio.last.ended = false;
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    await act(async () => void (await FakeAudio.last.play()));
    unqueue();
    act(() => FakeAudio.last.pause()); // the lock screen, a headset button, Bluetooth dropping
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(queued()).toBe(true);
    const before = said().length;
    FakeAudio.last.paused = false; // the lock screen's play button
    await act(async () => {
      FakeAudio.last.emit("play");
      await tick();
    });
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(said().slice(before)).toEqual(["Mr. Rao kept the clock fast."]); // the sentence starts over
  });

  it("leaves one pause mark on the sentence for a pause from outside, none for your own Pause", async () => {
    await openUploaded();
    await press("Play");
    await press("Pause");
    expect(screen.getByRole("button", { name: "Marks" })).toBeTruthy();
    await press("Play");
    await finishSpeaking();
    act(() => FakeAudio.last.pause()); // the lock screen, a headset button, Bluetooth dropping
    await press("Play");
    act(() => FakeAudio.last.pause()); // the same sentence again: still one mark
    expect(screen.getByText("1 to sort")).toBeTruthy(); // in ⋯'s Marks row
    await press("Open Marks, 1 to sort");
    const toSort = screen.getByRole("tabpanel", { name: "To sort" });
    expect(within(toSort).getAllByText("Mr. Rao kept the clock fast.")).toHaveLength(1);
  });

  it("queues the place every few minutes while playing", async () => {
    const every = vi.spyOn(globalThis, "setInterval");
    try {
      await openUploaded();
      await press("Play");
      await finishSpeaking();
      const [commit] = every.mock.calls.find(([, ms]) => ms === 180_000)!;
      unqueue();
      act(() => (commit as () => void)());
      expect(queued()).toBe(true);
    } finally {
      every.mockRestore();
    }
  });

  it("saves the position after every sentence and resumes from it", async () => {
    const { id, unmount } = await openUploaded();
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    fireEvent.click(sentence("The rain began at the far end."));
    await waitFor(() => expect(loadPosition(id)).toMatchObject({ chapter: 1, sentence: 1 }));
    unmount();

    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    await waitFor(() => expect(sentence("The rain began at the far end.").getAttribute("aria-current")).toBe("true"));
    expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1");
  });

  it("starts at the beginning when the saved chapter no longer exists", async () => {
    const { id, unmount } = await openUploaded();
    savePosition(id, 9, 4);
    unmount();
    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    await waitFor(() => expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true"));
  });

  it("reads a very long sentence in smaller pieces, in order", async () => {
    const long = Array.from({ length: 80 }, (_, i) => `clause ${i} runs on for a while`).join(", ") + ".";
    await openUploaded({ chapters: [["", [long]]] });
    await press("Play");
    expect(said()).toHaveLength(1);
    expect(said()[0].length).toBeLessThanOrEqual(1000);
    await finishSpeaking();
    expect(said()).toHaveLength(2);
    await finishSpeaking();
    expect(said().join(" ")).toContain("clause 79");
  });

  it("shows the voice being downloaded the first time", async () => {
    let done!: () => void;
    const downloaded = new Promise<void>((r) => (done = r)); // every clip waits for the one download
    voice.download = (onProgress) => {
      onProgress({ loaded: 21e6, total: 65e6 });
      return downloaded;
    };
    await openUploaded();
    await press("Play");
    expect(screen.getByText("Downloading the voice: 21 of 65 MB")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Downloading the voice" })).toBeTruthy();
    voice.download = null;
    await act(async () => {
      done();
      await tick();
    });
    expect(said()).toEqual(["Chapter One"]);
    expect(screen.queryByText(/Downloading the voice/)).toBeNull();
  });

  it("says it is getting the voice ready until the first clip is made", async () => {
    let done!: () => void;
    const downloaded = new Promise<void>((r) => (done = r));
    voice.download = () => downloaded;
    await openUploaded();
    await press("Play");
    expect(screen.getByText("Getting the voice ready…")).toBeTruthy();
    await press("Pause");
    expect(screen.queryByText("Getting the voice ready…")).toBeNull();
    voice.download = null;
    await act(async () => {
      done();
      await tick();
    });
    expect(said()).toEqual([]); // paused meanwhile, so nothing plays
  });

  it("tries a failed sentence again, and stops with a message after repeated failures", async () => {
    skipDelay(500); // before each retry
    voice.fail = (text) => text === "Chapter One";
    await openUploaded();
    await press("Play");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The voice stopped (model crashed). Press Play to try again."));
    expect(made().filter((t) => t === "Chapter One")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();

    voice.fail = null;
    await press("Play");
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(said()).toEqual(["Chapter One"]));
  });

  it("forgets earlier failures once a sentence is read, and retries a clip that won't play", async () => {
    skipDelay(500); // before each retry
    let failures = 2;
    voice.fail = () => failures-- > 0;
    await openUploaded();
    await press("Play");
    await waitFor(() => expect(said()).toEqual(["Chapter One"]), { timeout: 3000 });
    await finishSpeaking();
    const plays = () => said().filter((t) => t === "Mr. Rao kept the clock fast.").length;
    for (const n of [2, 3]) {
      await act(async () => FakeAudio.last.onerror?.());
      await waitFor(() => expect(plays()).toBe(n), { timeout: 3000 });
    }
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    await act(async () => FakeAudio.last.onerror?.());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/couldn't be played/), { timeout: 3000 });
  });

  it("keeps reading when the app goes to the background", async () => {
    await openUploaded();
    await press("Play");
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    state.mockRestore();
  });

  it("offers the Phonon voices and speeds, uses them at once or from the next sentence, and remembers them", async () => {
    const { unmount } = await openUploaded();
    const voices = screen.getByLabelText("Voice") as HTMLSelectElement;
    expect([...voices.options].map((o) => o.textContent)).toEqual([
      "Default (US, female)",
      "Everly (US, female, soft)",
      "Hadley (US, female, kind)",
      "Trevor (US, male)",
      "Maeve (UK, female)",
      "Imogen (UK, female)",
      "Hugh (UK, male)",
    ]);
    expect(voices.value).toBe("vjFyp2BcCyTlUmYb");

    fireEvent.change(voices, { target: { value: "6PWnV0Nq4wu7RVBT" } });
    fireEvent.click(screen.getByRole("button", { name: "1.5×" }));
    expect(screen.getByRole("button", { name: "1.5×" }).getAttribute("aria-pressed")).toBe("true");
    await press("Play");
    expect(voice.made[0]).toMatchObject({ text: "Chapter One", voice: "6PWnV0Nq4wu7RVBT", own: null });
    expect(FakeAudio.last.played[0].rate).toBe(1.5);

    fireEvent.click(screen.getByRole("button", { name: "0.75×" })); // the speed changes at once
    expect(FakeAudio.last.playbackRate).toBe(0.75);
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "YyKcxPG7iIgS3jsK" } }); // the voice from the next sentence
    await finishSpeaking();
    expect(voice.made.find((m) => m.voice === "YyKcxPG7iIgS3jsK")?.text).toBe("Mr. Rao kept the clock fast.");
    unmount();

    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    expect((screen.getByLabelText("Voice") as HTMLSelectElement).value).toBe("YyKcxPG7iIgS3jsK");
    expect(screen.getByRole("button", { name: "0.75×" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("reads quoted speech in the dialogue voice (Hugh by default) and the rest in the narrator's", async () => {
    await openUploaded({ chapters: [["", ["“Just one loaf,” she said, smiling.", "He nodded."]]] });
    expect((screen.getByLabelText("Dialogue voice") as HTMLSelectElement).value).toBe("YyKcxPG7iIgS3jsK");
    await press("Play");
    expect(said()).toEqual(["Just one loaf,"]);
    expect(voice.made.slice(0, 3).map((m) => [m.text, m.voice])).toEqual([
      ["Just one loaf,", "YyKcxPG7iIgS3jsK"],
      ["she said, smiling.", "vjFyp2BcCyTlUmYb"],
      ["He nodded.", "vjFyp2BcCyTlUmYb"],
    ]);
    await finishSpeaking();
    expect(said()).toEqual(["Just one loaf,", "she said, smiling."]);
    expect(sentence("“Just one loaf,” she said, smiling.").getAttribute("aria-current")).toBe("true"); // one sentence, two voices
    await finishSpeaking();
    expect(said().at(-1)).toBe("He nodded.");
  });

  it("turns the dialogue voice off for this book only, from the ⋯ panel, and keeps it with the book", async () => {
    const { id } = await openUploaded({ chapters: [["", ["“Wait,” he said.", "“Stop,” she said."]]] });
    const sw = screen.getByRole("group", { name: "Dialogue voice for this book" });
    expect(within(sw).getByRole("button", { name: "On" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(sw).getByRole("button", { name: "Off" }));
    expect(dialogueOn(id)).toBe(false);
    expect(queuedBooks()).toBe(true);
    await press("Play");
    expect(voice.made[0]).toMatchObject({ text: "“Wait,” he said.", voice: "vjFyp2BcCyTlUmYb" });
    expect(loadVoicePrefs().dialogue).toBe("YyKcxPG7iIgS3jsK"); // the voice for quotes stays one setting
  });

  it("keeps a speech that runs over several sentences in the dialogue voice", async () => {
    await openUploaded({ chapters: [["", ["“I went home.", "Then I slept.” She laughed."]]] });
    await press("Play");
    expect(voice.made.map((m) => [m.text, m.voice === "YyKcxPG7iIgS3jsK" ? "dialogue" : "narrator"])).toEqual([
      ["I went home.", "dialogue"],
      ["Then I slept.", "dialogue"],
      ["She laughed.", "narrator"],
    ]);
  });

  it("reads everything in one voice when the dialogue voice is off or the same, and remembers it", async () => {
    const { unmount } = await openUploaded({ chapters: [["", ["“Wait,” he said."]]] });
    fireEvent.change(screen.getByLabelText("Dialogue voice"), { target: { value: "vjFyp2BcCyTlUmYb" } });
    await press("Play");
    expect(voice.made.map((m) => m.text)).toEqual(["“Wait,” he said."]);
    await press("Pause");
    fireEvent.change(screen.getByLabelText("Dialogue voice"), { target: { value: "" } });
    expect(loadVoicePrefs().dialogue).toBeNull();
    unmount();

    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    expect((screen.getByLabelText("Dialogue voice") as HTMLSelectElement).value).toBe("");
    await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
    voice.made = [];
    await press("Play");
    expect(voice.made[0]).toMatchObject({ text: "“Wait,” he said.", voice: "vjFyp2BcCyTlUmYb" });
  });

  it("picks model files in Voice settings, reads with them, and deletes downloaded voices", async () => {
    await openUploaded();
    const own = screen.getByRole("option", { name: "Your model files (pick them below)" }) as HTMLOptionElement;
    expect(own.disabled).toBe(true);
    const input = screen.getByLabelText("Pick model files");
    const file = (name: string) => new File(["x"], name);
    await act(async () => {
      fireEvent.change(input, { target: { files: [file("config.json")] } });
      await tick();
    });
    expect(screen.getByText(/Still needed/)).toBeTruthy();
    await act(async () => {
      fireEvent.change(input, { target: { files: [file("model.q8.gguf"), file("config.json"), file("tokenizer.json")] } });
      await tick();
    });
    expect(screen.getByText(/Saved on this device/)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("option", { name: "Your model files" }) as HTMLOptionElement).disabled).toBe(false));
    expect(loadVoicePrefs().model).toBe("own");
    await press("Play");
    expect(voice.made[0].own).toBe(voice.files);
    await press("Pause");

    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "31m" } });
    expect(loadVoicePrefs().model).toBe("31m");
    await press("Delete downloaded voices");
    expect(screen.getByText(/Downloaded voices deleted/)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("option", { name: "Your model files (pick them below)" }) as HTMLOptionElement).disabled).toBe(true));
  });

  it("falls back to Phonon 31M when the picked files are gone", async () => {
    localStorage.setItem("books-voice-v1", JSON.stringify({ model: "own", voice: "", rate: 1 }));
    await openUploaded();
    expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("31m");
    await press("Play");
    expect(voice.made[0]).toMatchObject({ voice: "", own: null });
  });

  it("scrolls the current sentence into view, even where scrollIntoView returns a Promise", async () => {
    const scroll = vi.fn(() => Promise.resolve());
    Element.prototype.scrollIntoView = scroll;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await openUploaded();
      await press("Play");
      await finishSpeaking();
      expect(scroll).toHaveBeenCalled();
      expect(errors.mock.calls.flat().join(" ")).not.toMatch(/useEffect must not return/);
    } finally {
      errors.mockRestore();
      // @ts-expect-error jsdom has no scrollIntoView
      delete Element.prototype.scrollIntoView;
    }
  });

  it("tells you to open Chrome when the browser can't run the voice", async () => {
    vi.stubGlobal("WebAssembly", undefined);
    await openUploaded();
    expect((await screen.findByRole("alert")).textContent).toMatch(/Open Books in Chrome/);
    await press("Play");
    expect(made()).toEqual([]);
  });
});

describe("Reading view", () => {
  // An IntersectionObserver a test drives: show(i) says sentence i is in the middle band of the screen.
  let io: { cb: (e: { target: Element; isIntersecting: boolean }[]) => void; els: Element[] } | null = null;
  beforeEach(() => {
    io = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        els: Element[] = [];
        constructor(public cb: (e: { target: Element; isIntersecting: boolean }[]) => void) {
          io = this;
        }
        observe(el: Element) {
          this.els.push(el);
        }
        disconnect() {}
      }
    );
  });
  const band = (shown: number[]) =>
    act(() => io!.cb(io!.els.map((target) => ({ target, isIntersecting: shown.includes(Number((target as HTMLElement).dataset.i)) }))));
  const scrollStops = async () => {
    await act(async () => {
      pass(750, () => window.dispatchEvent(new Event("scroll")));
      await tick();
    });
  };

  it("reads and listens on one page: the voice, recording and display settings sit together above the text", async () => {
    await openUploaded();
    expect(screen.queryByRole("button", { name: "Read" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Listen" })).toBeNull();
    expect(screen.getByLabelText("Voice")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Reading settings", hidden: true })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Recording", hidden: true })).toBeTruthy();
    expect(screen.getByLabelText("Chapter text").className).toContain("text-lg leading-relaxed font-serif");
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  });

  it("changes text size, spacing and font, and remembers them", async () => {
    await openUploaded();
    const smaller = screen.getByRole("button", { name: "Smaller text" }) as HTMLButtonElement;
    const larger = screen.getByRole("button", { name: "Larger text" }) as HTMLButtonElement;
    fireEvent.click(smaller);
    expect(smaller.disabled).toBe(true);
    for (let i = 0; i < 3; i++) fireEvent.click(larger);
    expect(larger.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Airy" }));
    fireEvent.click(screen.getByRole("button", { name: "Sans" }));
    expect(screen.getByLabelText("Chapter text").className).toContain("text-2xl leading-loose font-bfd");
    expect(screen.getByRole("button", { name: "Airy" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Narrow" }));
    fireEvent.click(screen.getByRole("button", { name: "Sepia" }));
    expect(screen.getByLabelText("Chapter text").parentElement!.className).toContain("bg-rd-sepia text-rd-sepia-ink max-w-[30rem]");
    expect(JSON.parse(localStorage.getItem("books-reading-v1")!)).toEqual({ size: 3, spacing: "airy", font: "sans", width: "narrow", theme: "sepia" });
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    fireEvent.click(screen.getByRole("button", { name: "Serif" }));
    expect(screen.getByLabelText("Chapter text").className).toContain("leading-normal font-serif");
  });

  // You scroll: a wheel, finger or key moves the page, then it stops.
  const youScroll = async (input: Event = new Event("wheel")) => {
    act(() => void window.dispatchEvent(input));
    await scrollStops();
  };
  const offered = () => screen.queryByRole("region", { name: "Scrolled away from your place" });

  it("offers the sentence you scroll to as Play from here, without moving your place", async () => {
    const { id } = await openUploaded();
    band([2]);
    await youScroll();
    expect(within(offered()!).getByText("Nobody argued.")).toBeTruthy();
    expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true");
    expect(loadPosition(id)).toMatchObject({ chapter: 0, sentence: 0 });
    await press("Play from here");
    expect(said()).toEqual(["Nobody argued."]);
    expect(offered()).toBeNull();
    await waitFor(() => expect(loadPosition(id)).toMatchObject({ chapter: 0, sentence: 2 }));
  });

  it("offers nothing when the page scrolls by itself, so opening a book never moves the place", async () => {
    const { id } = await openUploaded();
    band([2]);
    await scrollStops(); // the page scrolling by itself
    expect(offered()).toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
    await scrollStops(); // a key that doesn't scroll
    expect(offered()).toBeNull();
    expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true");
    expect(loadPosition(id)).toMatchObject({ chapter: 0, sentence: 0 });
    await youScroll(new KeyboardEvent("keydown", { key: "ArrowDown" }));
    expect(offered()).not.toBeNull();
  });

  it("offers nothing while your place is on screen or nothing is in the band", async () => {
    await openUploaded();
    band([0, 1]);
    await youScroll();
    expect(offered()).toBeNull();
    band([]);
    await youScroll();
    expect(offered()).toBeNull();
    band([1]);
    act(() => io!.cb([{ target: io!.els[1], isIntersecting: false }]));
    await youScroll();
    expect(offered()).toBeNull();
  });

  it("goes back to your place, and drops the offer when your place reaches it or the chapter changes", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      await openUploaded();
      band([2]);
      await youScroll();
      scroll.mockClear();
      await press("Back to my place");
      expect(offered()).toBeNull();
      expect(scroll).toHaveBeenCalledTimes(1);
      await youScroll();
      fireEvent.click(sentence("Nobody argued."));
      await waitFor(() => expect(offered()).toBeNull());
      band([0]);
      await youScroll();
      expect(offered()).not.toBeNull();
      fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
      await waitFor(() => expect(offered()).toBeNull());
    } finally {
      // @ts-expect-error jsdom has no scrollIntoView
      delete Element.prototype.scrollIntoView;
    }
  });

  it("stops following the voice while Play from here is offered", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      await openUploaded();
      await press("Play");
      band([2]);
      await youScroll();
      expect(offered()).not.toBeNull();
      scroll.mockClear();
      await finishSpeaking();
      expect(said()).toEqual(["Chapter One", "Mr. Rao kept the clock fast."]);
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      // @ts-expect-error jsdom has no scrollIntoView
      delete Element.prototype.scrollIntoView;
    }
  });

  it("goes on to the next chapter at the end of one, and marks the book finished at the end of the last", async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    const { id } = await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Next chapter: Chapter Two" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    await waitFor(() => expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1"));
    fireEvent.click(screen.getByRole("button", { name: "Mark as finished" }));
    expect(screen.getByText("Marked as finished. Well done!")).toBeTruthy();
    expect(loadShelf().finished.map((b) => b.entry.id)).toEqual([id]);
  });

  it("does without an IntersectionObserver", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    await openUploaded();
    await scrollStops();
    expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true");
  });
});

describe("Highlights, notes, bookmarks and the dictionary", () => {
  it("highlights a sentence with a note and bookmarks another, lists them, and keeps them for every device", async () => {
    const { id } = await openUploaded();
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    const actions = screen.getByRole("region", { name: "Sentence actions" });
    fireEvent.click(within(actions).getByRole("button", { name: "Highlight" }));
    expect(sentence("Mr. Rao kept the clock fast.").className).toContain("bg-gold/30");
    fireEvent.click(within(actions).getByRole("button", { name: "Add note" }));
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Why fast?" } });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    fireEvent.click(sentence("Nobody argued."));
    fireEvent.click(within(screen.getByRole("region", { name: "Sentence actions" })).getByRole("button", { name: "Bookmark" }));
    expect(screen.getByRole("button", { name: "Remove bookmark" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close sentence actions" }));
    expect(JSON.parse(localStorage.getItem("reel-radar-sync:books")!).dirty).toBe(true);
    expect(loadMarks(id).map((m) => [m.kind, m.sentence, m.note])).toEqual([
      ["highlight", 1, "Why fast?"],
      ["bookmark", 2, undefined],
    ]);

    await press("Marks");
    expect(screen.getByRole("tab", { name: "Bookmarks · 1" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Highlights · 1" }));
    expect(screen.getByRole("tabpanel", { name: "Highlights" }).textContent).toContain("Why fast?");
    await press("Play from: Mr. Rao kept the clock fast.");
    expect(sentence("Mr. Rao kept the clock fast.").getAttribute("aria-current")).toBe("true");
    await press("Pause");
    await press("Marks");
    fireEvent.click(screen.getByRole("button", { name: "Remove bookmark: Nobody argued." }));
    expect(loadMarks(id).map((m) => m.kind)).toEqual(["highlight"]);
    expect(screen.queryByRole("region", { name: "Sentence actions" })).toBeNull();
  });

  it("goes to a mark in another chapter, and exports the notes as Markdown", async () => {
    const { id } = await openUploaded();
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    fireEvent.click(await screen.findByRole("button", { name: "She closed her book." }));
    fireEvent.click(screen.getByRole("button", { name: "Highlight" }));
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "0" } });
    await waitFor(() => expect(sentence("Mr. Rao kept the clock fast.")).toBeTruthy());
    await press("Marks");
    fireEvent.click(screen.getByRole("tab", { name: "Highlights · 1" }));
    await press("Play from: She closed her book.");
    await waitFor(() => expect(sentence("She closed her book.").getAttribute("aria-current")).toBe("true"));
    await press("Pause");
    await press("Marks");

    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await press("Copy notes");
    expect(writeText.mock.calls[0][0]).toContain("## Chapter Two\n\n> She closed her book.");
    expect(screen.getByText("Copied.")).toBeTruthy();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Save notes as a file" }));
    expect(click).toHaveBeenCalled();
    expect(screen.getByText("Saved.")).toBeTruthy();
    click.mockRestore();
    expect(loadMarks(id)).toHaveLength(1);
  });

  it("looks up a word of the sentence", async () => {
    const api = routeFetch({
      "/api/v2/entries/en/clock": [{ word: "clock", phonetic: "/klɒk/", meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A device for telling the time." }] }] }],
      "/api/v2/entries/en/rao": () => new Response("[]", { status: 404 }),
    });
    await openUploaded();
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    fireEvent.click(screen.getByRole("button", { name: "Define" }));
    const words = screen.getByRole("group", { name: "Words" });
    expect(within(words).getAllByRole("button").map((b) => b.textContent)).toEqual(["Mr", "Rao", "kept", "the", "clock", "fast"]);
    fireEvent.click(within(words).getByRole("button", { name: "clock" }));
    expect(await screen.findByText("A device for telling the time.")).toBeTruthy();
    expect(api.mock.calls.some(([u]) => String(u) === "https://api.dictionaryapi.dev/api/v2/entries/en/clock")).toBe(true);
    fireEvent.click(within(words).getByRole("button", { name: "Rao" }));
    expect(await screen.findByText("No meaning found for “Rao”.")).toBeTruthy();
  });
});

describe("Sleep timer", () => {
  it("pauses when the minutes are up", async () => {
    await openUploaded();
    await press("Play");
    vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "Date"] });
    try {
      const timer = () => screen.getByRole("group", { name: "Sleep timer" });
      fireEvent.click(within(timer()).getByRole("button", { name: "15m" }));
      expect(screen.getByRole("status", { name: "Sleep timer running" }).textContent).toBe("15 min");
      act(() => void vi.advanceTimersByTime(60_000));
      expect(within(timer()).getByRole("button", { name: "14 min left" }).getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByRole("status", { name: "Sleep timer running" }).textContent).toBe("14 min");
      // Over the last 10 seconds the voice fades out and the pill counts seconds.
      act(() => void vi.advanceTimersByTime(14 * 60_000 - 5_000));
      expect(screen.getByRole("status", { name: "Sleep timer running" }).textContent).toBe("0:05 · fading");
      const audio = FakeAudio.last;
      expect(audio.volume).toBeGreaterThan(0.3);
      expect(audio.volume).toBeLessThan(0.7);
      act(() => void vi.advanceTimersByTime(5_000));
      expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
      expect(audio.volume).toBe(1);
      expect(within(timer()).getByRole("button", { name: "Off" }).getAttribute("aria-pressed")).toBe("true");
      expect(screen.queryByRole("status", { name: "Sleep timer running" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops at the end of the chapter instead of going on", async () => {
    await openUploaded();
    fireEvent.click(within(screen.getByRole("group", { name: "Sleep timer" })).getByRole("button", { name: "Ch. end" }));
    expect(screen.getByRole("status", { name: "Sleep timer running" }).textContent).toBe("Chapter end");
    const last = document.querySelectorAll("[data-i]").length - 1; // the last sentence of chapter one
    fireEvent.click(document.querySelector(`[data-i="${last}"]`)!);
    await press("Play");
    await finishSpeaking();
    await waitFor(() => expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1"));
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Sleep timer" })).getByRole("button", { name: "Off" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Keeping the screen on", () => {
  const sentinel = () => ({ release: vi.fn(() => Promise.resolve()) });
  afterEach(() => {
    // @ts-expect-error remove the fake wake lock
    delete navigator.wakeLock;
  });

  it("Car mode: keeps the screen on while open, large controls, Mark for later leaves a pause mark and keeps playing", async () => {
    const locks: ReturnType<typeof sentinel>[] = [];
    const request = vi.fn(async () => locks[locks.push(sentinel()) - 1]);
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    const { id } = await openUploaded();
    await press("Car mode");
    const car = screen.getByRole("dialog", { name: "Car mode" });
    await waitFor(() => expect(request).toHaveBeenCalledWith("screen"));
    const tap = (name: string | RegExp) =>
      act(async () => {
        fireEvent.click(within(car).getByRole("button", { name }));
        await tick();
      });
    await tap("Play");
    await finishSpeaking();
    expect(car.textContent).toContain("Chapter One");
    await tap(/^Mark for later/);
    expect(within(car).getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(within(car).getByRole("status").textContent).toBe("Marked: 1 to sort in Marks");
    expect(loadMarks(id)).toEqual([]);
    expect(screen.getByRole("button", { name: "Marks, 1 to sort" })).toBeTruthy();
    await tap("Back 3 sentences");
    expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true");
    await tap("Forward 3 sentences");
    await tap("Pause");
    expect(within(car).getByRole("button", { name: "Play" })).toBeTruthy();
    await tap("Exit");
    expect(screen.queryByRole("dialog", { name: "Car mode" })).toBeNull();
    await waitFor(() => expect(locks.at(-1)!.release).toHaveBeenCalled());
  });

  it("Car mode: speed, sleep timer, louder voice, and chapters that keep playing with a way back", async () => {
    await openUploaded({ chapters: [["One", ["First."]], ["Two", ["A.", "B.", "C.", "D.", "E.", "F.", "G.", "H."]]] });
    await press("Car mode");
    const car = screen.getByRole("dialog", { name: "Car mode" });
    const button = (name: string) => within(car).getByRole("button", { name }) as HTMLButtonElement;
    const tap = (name: string) =>
      act(async () => {
        fireEvent.click(button(name));
        await tick();
      });
    await tap("Faster");
    expect(within(car).getByRole("group", { name: "Speed" }).textContent).toContain("1.05×");
    await tap("Slower");
    await tap("Slower");
    expect(within(car).getByRole("group", { name: "Speed" }).textContent).toContain("0.95×");

    await tap("Sleep timer: Off");
    await tap("Sleep timer: 15 min");
    await tap("Sleep timer: 30 min");
    await tap("Sleep timer: Chapter end");
    expect(button("Sleep timer: Off")).toBeTruthy();

    await tap("Louder voice");
    expect(button("Louder voice").getAttribute("aria-pressed")).toBe("true");

    expect(button("Previous chapter").disabled).toBe(true);
    await tap("Play");
    await finishSpeaking(); // "One"
    await tap("Next chapter");
    await waitFor(() => expect(said().at(-1)).toBe("Two"));
    expect(button("Pause")).toBeTruthy();
    expect(button("Next chapter").disabled).toBe(true);
    await tap("Go back to where I was");
    await waitFor(() => expect(said().at(-1)).toBe("First."));
    expect(button("Pause")).toBeTruthy();
  });

  it("holds a screen lock only while playing, and asks again when the page comes back", async () => {
    const locks: ReturnType<typeof sentinel>[] = [];
    const request = vi.fn(async () => locks[locks.push(sentinel()) - 1]);
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    await openUploaded();
    expect(request).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith("screen"));
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(locks.at(-1)!.release).toHaveBeenCalled());
  });

  it("carries on listening when the phone refuses a lock or has no support", async () => {
    Object.defineProperty(navigator, "wakeLock", { value: { request: vi.fn(() => Promise.reject(new Error("low battery"))) }, configurable: true });
    await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(navigator.wakeLock.request).toHaveBeenCalled());
    await waitFor(() => expect(said()).toEqual(["Chapter One"]));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("lets go of a lock that arrives after playback stopped", async () => {
    const late = sentinel();
    let grant: (s: typeof late) => void = () => {};
    Object.defineProperty(navigator, "wakeLock", { value: { request: () => new Promise((r) => (grant = r)) }, configurable: true });
    await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await act(async () => grant(late));
    expect(late.release).toHaveBeenCalled();
  });
});

describe("Keeping your place across devices", () => {
  const META = "reel-radar-sync:books";
  const dirty = () => JSON.parse(localStorage.getItem(META) || "{}").dirty === true;
  const settle = () => localStorage.setItem(META, JSON.stringify({ dirty: false }));

  it("queues the place for syncing when you pause, not after every sentence", async () => {
    await openUploaded();
    await press("Play");
    settle();
    await finishSpeaking();
    await finishSpeaking();
    await waitFor(() => expect(loadPosition(nav.params.id)).toMatchObject({ sentence: 2 }));
    expect(dirty()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(dirty()).toBe(true));
  });

  it("queues the place when you change chapter", async () => {
    await openUploaded();
    settle();
    fireEvent.click(sentence("Nobody argued."));
    await waitFor(() => expect(loadPosition(nav.params.id)).toMatchObject({ sentence: 2 }));
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    await waitFor(() => expect(dirty()).toBe(true));
  });

  it("sends the place to the server when the page is hidden or closed", async () => {
    const fetch = routeFetch();
    await openUploaded();
    fireEvent.click(sentence("Nobody argued."));
    await waitFor(() => expect(loadPosition(nav.params.id)).toMatchObject({ sentence: 2 }));
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(requests(fetch, "/api/sync").some((r) => r.init?.method === "POST")).toBe(true));
    const posted = requests(fetch, "/api/sync").find((r) => r.init?.method === "POST")!;
    expect(JSON.parse(posted.init!.body as string)).toMatchObject({ key: "books" });
    state.mockRestore();

    fetch.mockClear();
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await waitFor(() => expect(requests(fetch, "/api/sync").some((r) => r.init?.method === "POST")).toBe(true));
  });

  it("sends the place when you leave the page", async () => {
    const fetch = routeFetch();
    const { unmount } = await openUploaded();
    fireEvent.click(sentence("Nobody argued."));
    await waitFor(() => expect(loadPosition(nav.params.id)).toMatchObject({ sentence: 2 }));
    fetch.mockClear();
    unmount();
    await waitFor(() => expect(requests(fetch, "/api/sync").some((r) => r.init?.method === "POST")).toBe(true));
  });

  const arrive = (position: { chapter: number; sentence: number }) => {
    const doc = JSON.parse(localStorage.getItem("reel-radar-books")!);
    doc.items[0] = { ...doc.items[0], position, updatedAt: Date.now() + 10_000 };
    localStorage.setItem("reel-radar-books", JSON.stringify(doc));
    act(() => void window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: ["books"] } })));
  };

  it("follows a newer place from another device, in this chapter or another", async () => {
    await openUploaded();
    arrive({ chapter: 0, sentence: 2 });
    await waitFor(() => expect(sentence("Nobody argued.").getAttribute("aria-current")).toBe("true"));
    arrive({ chapter: 1, sentence: 1 });
    await waitFor(() => expect(sentence("The rain began at the far end.").getAttribute("aria-current")).toBe("true"));
    expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1");
    arrive({ chapter: 1, sentence: 1 }); // already there: nothing to do
    expect(sentence("The rain began at the far end.").getAttribute("aria-current")).toBe("true");
  });

  it("doesn't move you while you are listening", async () => {
    await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    arrive({ chapter: 1, sentence: 1 });
    expect(sentence("Chapter One").getAttribute("aria-current")).toBe("true");
    expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("0");
  });
});

describe("LibriVox recordings", () => {
  const SECTIONS = [
    { title: "Chapters 1-3", url: "https://www.archive.org/download/pp/1.mp3", seconds: 1132 },
    { title: "Chapters 4-6", url: "https://www.archive.org/download/pp/2.mp3", seconds: 1500 },
    { title: "Chapters 7-9", url: "https://www.archive.org/download/pp/3.mp3", seconds: 900 },
  ];
  const FOUND = {
    id: "253", title: "Pride and Prejudice", authors: ["Jane Austen"], language: "English", duration: "13:06:44",
    seconds: 47204, readers: ["Chris Goringe", "Ann"], sectionCount: SECTIONS.length,
  };
  let play: ReturnType<typeof vi.fn>;
  let api: ReturnType<typeof routeFetch>;

  beforeEach(() => {
    play = vi.fn(() => Promise.resolve());
    HTMLMediaElement.prototype.play = play as unknown as () => Promise<void>;
    HTMLMediaElement.prototype.pause = vi.fn();
    api = routeFetch({
      "/api/books/librivox": (url: URL) => ({ recordings: url.searchParams.has("id") ? [{ ...FOUND, sections: SECTIONS }] : [FOUND] }),
    });
  });

  const audio = () => document.querySelector("audio") as HTMLAudioElement;
  const section = () => (screen.getByLabelText("Section") as HTMLSelectElement).value;

  async function chooseRecording() {
    const view = await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    fireEvent.click(await screen.findByRole("button", { name: /Choose Pride and Prejudice, read by Chris Goringe, Ann/ }));
    await screen.findByLabelText("Section");
    return view;
  }

  it("finds recordings for the book, shows who read them, and plays the one you choose", async () => {
    await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    await screen.findByText("Chris Goringe, Ann · 13 h 6 min · 3 sections");
    const search = requests(api, "/api/books/librivox")[0].url.searchParams;
    expect(search.get("title")).toBe("The Station Clock");
    expect(search.get("author")).toBe("A. Writer");

    fireEvent.click(screen.getByRole("button", { name: /Choose Pride and Prejudice/ }));
    await screen.findByLabelText("Section");
    expect(loadRecording(nav.params.id)).toEqual({ id: "253", title: "Pride and Prejudice" });
    expect(screen.getByRole("button", { name: "The recording" }).getAttribute("aria-pressed")).toBe("true");
    expect(audio().getAttribute("src")).toBe(SECTIONS[0].url);
    expect(screen.queryByLabelText("Chapter text")).toBeNull(); // the recording has no sentence timings
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
  });

  it("goes through the sections with the buttons, the list, and when one ends", async () => {
    await chooseRecording();
    expect((screen.getByRole("button", { name: "Previous section" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next section" }));
    expect(section()).toBe("1");
    expect(audio().getAttribute("src")).toBe(SECTIONS[1].url);
    await waitFor(() => expect(loadPosition(nav.params.id)).toMatchObject({ chapter: 1 }));

    fireEvent.change(screen.getByLabelText("Section"), { target: { value: "0" } });
    expect(audio().getAttribute("src")).toBe(SECTIONS[0].url);

    // Playing: the next section starts by itself when one ends, and the last one just stops.
    fireEvent.play(audio());
    fireEvent.ended(audio());
    expect(section()).toBe("1");
    await waitFor(() => expect(play).toHaveBeenCalled());
    fireEvent.ended(audio());
    expect(section()).toBe("2");
    expect((screen.getByRole("button", { name: "Next section" }) as HTMLButtonElement).disabled).toBe(true);
    play.mockClear();
    fireEvent.ended(audio());
    expect(section()).toBe("2");
    expect(play).not.toHaveBeenCalled();
  });

  it("doesn't start the next section by itself when you moved on while paused", async () => {
    await chooseRecording();
    fireEvent.click(screen.getByRole("button", { name: "Next section" }));
    expect(play).not.toHaveBeenCalled();
  });

  it("queues your place for syncing when you pause", async () => {
    await chooseRecording();
    localStorage.setItem("reel-radar-sync:books", JSON.stringify({ dirty: false }));
    fireEvent.click(screen.getByRole("button", { name: "Next section" }));
    fireEvent.pause(audio());
    await waitFor(() => expect(JSON.parse(localStorage.getItem("reel-radar-sync:books")!).dirty).toBe(true));
  });

  it("plays at the speed you pick, which is remembered", async () => {
    await chooseRecording();
    fireEvent.click(screen.getByRole("button", { name: "1.5×" }));
    expect(audio().playbackRate).toBe(1.5);
    expect(screen.getByRole("button", { name: "1.5×" }).getAttribute("aria-pressed")).toBe("true");
    expect(bookRate(nav.params.id)).toBe(1.5);
    fireEvent.click(screen.getByRole("button", { name: "Next section" }));
    expect(audio().playbackRate).toBe(1.5);
  });

  it("switches between the recording and reading aloud, keeping the chapter", async () => {
    await chooseRecording();
    fireEvent.change(screen.getByLabelText("Section"), { target: { value: "2" } }); // three sections, two chapters
    fireEvent.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(screen.getByLabelText("Chapter text")).toBeTruthy();
    await waitFor(() => expect((screen.getByLabelText("Chapter") as HTMLSelectElement).value).toBe("1"));

    fireEvent.click(screen.getByRole("button", { name: "The recording" }));
    await screen.findByLabelText("Section");
    expect(section()).toBe("1");
  });

  it("stops reading aloud when you switch to the recording", async () => {
    await openUploaded();
    await press("Play");
    const paused = FakeAudio.last.pause.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    fireEvent.click(await screen.findByRole("button", { name: /Choose Pride and Prejudice/ }));
    await screen.findByLabelText("Section");
    expect(FakeAudio.last.pause.mock.calls.length).toBeGreaterThan(paused);
    fireEvent.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy(); // paused, not playing
  });

  it("remembers the recording and how you listen, and can remove it", async () => {
    const { unmount } = await chooseRecording();
    unmount();
    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    await screen.findByLabelText("Section");

    fireEvent.click(screen.getByRole("button", { name: "Remove recording" }));
    expect(loadRecording(nav.params.id)).toBeNull();
    expect(screen.getByRole("button", { name: "Find a recording" })).toBeTruthy();
    expect(screen.getByLabelText("Chapter text")).toBeTruthy();
  });

  it("opens read aloud when you last listened that way", async () => {
    const { id, unmount } = await chooseRecording();
    fireEvent.click(screen.getByRole("button", { name: "Read aloud" }));
    unmount();
    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    expect(await screen.findByLabelText("Chapter text")).toBeTruthy();
    expect(screen.getByText("Pride and Prejudice")).toBeTruthy();
    expect(loadRecording(id)).not.toBeNull();
  });

  it("lets you change the recording", async () => {
    await chooseRecording();
    fireEvent.click(screen.getByRole("button", { name: "Change recording" }));
    await screen.findByRole("button", { name: /Choose Pride and Prejudice/ });
    expect(requests(api, "/api/books/librivox").filter((r) => r.url.searchParams.has("title"))).toHaveLength(2); // once to choose, once to change
  });

  it("says when there is no recording, and when LibriVox can't be reached", async () => {
    routeFetch({ "/api/books/librivox": { recordings: [] } });
    await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    await screen.findByText(/No recordings found/);

    routeFetch({ "/api/books/librivox": () => new Response(JSON.stringify({ error: "Couldn't reach LibriVox. Try again in a moment." }), { status: 502 }) });
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    await screen.findByText("Couldn't reach LibriVox. Try again in a moment.");
    expect(screen.queryByText(/No recordings found/)).toBeNull();
  });

  it("explains a recording that can't be loaded or played", async () => {
    await chooseRecording();
    fireEvent.error(audio());
    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't be played/);
  });

  it("explains a recording whose sections can't be loaded", async () => {
    routeFetch({
      "/api/books/librivox": (url: URL) => (url.searchParams.has("id") ? new Response("{}", { status: 502 }) : { recordings: [FOUND] }),
    });
    await openUploaded();
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    fireEvent.click(await screen.findByRole("button", { name: /Choose Pride and Prejudice/ }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn't reach LibriVox/);

    routeFetch({ "/api/books/librivox": (url: URL) => ({ recordings: url.searchParams.has("id") ? [] : [FOUND] }) });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/no audio/));

    routeFetch({ "/api/books/librivox": (url: URL) => ({ recordings: [{ ...FOUND, ...(url.searchParams.has("id") && { sections: SECTIONS }) }] }) });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByLabelText("Section");
  });

  it("stays within a recording that has fewer sections than the place saved", async () => {
    routeFetch({
      "/api/books/librivox": (url: URL) => ({ recordings: [{ ...FOUND, ...(url.searchParams.has("id") && { sections: [SECTIONS[0]] }) }] }),
    });
    const { id } = await openUploaded();
    savePosition(id, 1, 0);
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Find a recording" }));
    fireEvent.click(await screen.findByRole("button", { name: /Choose Pride and Prejudice/ }));
    await screen.findByLabelText("Section");
    expect(section()).toBe("0");
    await waitFor(() => expect(loadPosition(id)).toMatchObject({ chapter: 0 }));
  });

  it("shows a recording chosen on another device, and drops it when it is cleared there", async () => {
    const { id } = await openUploaded();
    expect(screen.getByRole("button", { name: "Find a recording" })).toBeTruthy();
    setRecording(id, { id: "253", title: "Pride and Prejudice" }); // as if it arrived by sync
    act(() => void window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: ["books"] } })));
    await screen.findByText("Pride and Prejudice");
    expect(screen.getByLabelText("Chapter text")).toBeTruthy(); // still read aloud here until you switch

    fireEvent.click(screen.getByRole("button", { name: "The recording" }));
    await screen.findByLabelText("Section");
    setRecording(id, null);
    act(() => void window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: ["books"] } })));
    await waitFor(() => expect(screen.getByRole("button", { name: "Find a recording" })).toBeTruthy());
    expect(screen.getByLabelText("Chapter text")).toBeTruthy();
  });
});

describe("Lock screen, car and media keys", () => {
  // The browser's media session: what it shows, and the buttons a test can press as the lock screen would.
  let session: { metadata: unknown; playbackState: string; handlers: Map<string, ((d?: object) => void) | null>; setActionHandler: (a: string, fn: ((d?: object) => void) | null) => void };
  beforeEach(() => {
    session = { metadata: null, playbackState: "none", handlers: new Map(), setActionHandler: (a, fn) => void session.handlers.set(a, fn) };
    Object.defineProperty(navigator, "mediaSession", { value: session, configurable: true });
    vi.stubGlobal(
      "MediaMetadata",
      class {
        constructor(init: object) {
          Object.assign(this, init);
        }
      }
    );
  });
  afterEach(() => {
    delete (navigator as { mediaSession?: unknown }).mediaSession;
  });
  const lockScreen = (action: string) =>
    act(async () => {
      session.handlers.get(action)?.();
      await tick();
    });
  const current = () => document.querySelector('[aria-current="true"]')?.textContent;

  it("shows the book and its chapter, and plays and pauses from the lock screen", async () => {
    await openUploaded();
    expect(session.metadata).toMatchObject({ title: "The Station Clock", artist: "A. Writer", album: "Chapter One" });
    await lockScreen("play");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(session.playbackState).toBe("playing");
    await lockScreen("pause");
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    expect(session.playbackState).toBe("paused");
  });

  it("marks a lock-screen pause, which can be kept as a bookmark or a highlight, or deleted", async () => {
    const { id } = await openUploaded();
    await lockScreen("play");
    await lockScreen("pause");
    const sort = async () => {
      await press("Marks, 1 to sort");
      return screen.getByRole("tabpanel", { name: "To sort" });
    };
    fireEvent.click(within(await sort()).getByRole("button", { name: "Keep as bookmark: Chapter One" }));
    expect(screen.getByRole("tab", { name: "To sort" })).toBeTruthy(); // no count left
    expect(loadMarks(id).map((m) => m.kind)).toEqual(["bookmark"]);
    await press("‹ Back to the book");
    await lockScreen("play");
    await lockScreen("pause");
    fireEvent.click(within(await sort()).getByRole("button", { name: "Keep as highlight: Chapter One" }));
    expect(loadMarks(id).map((m) => m.kind)).toEqual(["bookmark", "highlight"]);
    await press("‹ Back to the book");
    await lockScreen("play");
    await lockScreen("pause");
    fireEvent.click(within(await sort()).getByRole("button", { name: "Let go of pause mark: Chapter One" }));
    expect(screen.getByText(/Nothing to sort/)).toBeTruthy();
    expect(loadMarks(id)).toHaveLength(2);
  });

  it("moves 3 sentences back or forward with Previous and Next, into the next or previous chapter", async () => {
    await openUploaded();
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    await lockScreen("nexttrack");
    expect(current()).toBe("The rain began at the far end.");
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy(); // paused stays paused
    expect(session.metadata).toMatchObject({ album: "Chapter Two" });
    await lockScreen("previoustrack");
    expect(current()).toBe("Mr. Rao kept the clock fast.");
    await lockScreen("seekforward");
    expect(current()).toBe("The rain began at the far end.");
    await lockScreen("seekbackward");
    expect(current()).toBe("Mr. Rao kept the clock fast.");
  });

  it("keeps playing across a chapter when Next is pressed while playing", async () => {
    await openUploaded();
    await press("Play");
    await lockScreen("nexttrack");
    await waitFor(() => expect(said().at(-1)).toBe("Chapter Two"));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("plays and pauses with Space and moves 3 sentences with the arrow keys, but not while typing", async () => {
    await openUploaded();
    const key = (key: string, target: Element = document.body, extra = {}) =>
      act(async () => {
        fireEvent.keyDown(target, { key, ...extra });
        await tick();
      });
    await key(" ");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    await key(" ");
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    await key("ArrowRight");
    expect(current()).toBe("The rain began at the far end.");
    await key("ArrowLeft");
    expect(current()).toBe("Mr. Rao kept the clock fast.");
    // Not in a field, nor with a modifier (the browser's own shortcuts), nor Space on a button (it presses the button).
    const field = document.body.appendChild(document.createElement("input"));
    await key(" ", field);
    await key("ArrowRight", field);
    await key("ArrowRight", screen.getByLabelText("Chapter"));
    await key("ArrowRight", document.body, { altKey: true });
    await key(" ", screen.getByRole("button", { name: "Forward 3 sentences" }));
    field.remove();
    expect(current()).toBe("Mr. Rao kept the clock fast.");
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
  });

  it("works where the browser has no seek buttons or no MediaMetadata", async () => {
    session.setActionHandler = (a, fn) => {
      if (a.startsWith("seek")) throw new TypeError(`${a} is not supported`);
      session.handlers.set(a, fn);
    };
    vi.stubGlobal("MediaMetadata", undefined);
    await openUploaded();
    expect(session.metadata).toBeNull();
    expect(session.handlers.has("seekforward")).toBe(false);
    await lockScreen("play");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });
});

describe("Marks screen", () => {
  const mark = (text: string, kind: "Bookmark" | "Highlight") => {
    fireEvent.click(sentence(text));
    fireEvent.click(within(screen.getByRole("region", { name: "Sentence actions" })).getByRole("button", { name: kind }));
  };
  const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name: new RegExp(`^${name}`) }));
  const panel = () => screen.getByRole("tabpanel");

  it("opens from the top bar with the to-sort count, lists each kind newest first, and Back returns", async () => {
    await openUploaded();
    expect(screen.getByRole("button", { name: "Marks" })).toBeTruthy();
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() - 1000);
    mark("Mr. Rao kept the clock fast.", "Bookmark");
    now.mockRestore();
    mark("Nobody argued.", "Bookmark");
    mark("Nobody argued.", "Highlight");
    await press("Play");
    act(() => FakeAudio.last.pause()); // a pause from outside
    await press("Marks, 1 to sort");
    expect(screen.getByRole("tab", { name: "To sort · 1" }).getAttribute("aria-selected")).toBe("true");
    expect(within(panel()).getByText("Nobody argued.")).toBeTruthy();
    tab("Bookmarks");
    expect(within(panel()).getAllByRole("button", { name: /^Play from/ }).map((b) => b.getAttribute("aria-label"))).toEqual([
      "Play from: Nobody argued.",
      "Play from: Mr. Rao kept the clock fast.",
    ]);
    expect(panel().textContent).toContain("just now");
    tab("Highlights");
    expect(within(panel()).getAllByRole("button", { name: /^Play from/ })).toHaveLength(1);
    fireEvent.click(within(panel()).getByRole("button", { name: "Remove highlight: Nobody argued." }));
    expect(within(panel()).getByText("No highlights yet.")).toBeTruthy();
    tab("To sort");
    fireEvent.click(within(panel()).getByRole("button", { name: "Let go of pause mark: Nobody argued." }));
    expect(within(panel()).getByText(/Nothing to sort/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "‹ Back to the book" }));
    expect(screen.queryByRole("dialog", { name: "Marks" })).toBeNull();
  });

  it("plays at once from a bookmark in another chapter, from a pause mark, and from your place", async () => {
    await openUploaded();
    mark("Nobody argued.", "Bookmark");
    fireEvent.change(screen.getByLabelText("Chapter"), { target: { value: "1" } });
    await screen.findByRole("button", { name: "The rain began at the far end." });
    await press("Marks");
    await press("Play from: Nobody argued.");
    await waitFor(() => expect(said().at(-1)).toBe("Nobody argued."));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Marks" })).toBeNull();
    act(() => FakeAudio.last.pause());
    await press("Marks, 1 to sort");
    await press("Play here: Nobody argued.");
    // Sorting plays from two sentences before the mark, and the screen stays so you can decide.
    const heard = screen.getByRole("article", { name: "Hearing: Nobody argued." });
    await waitFor(() => expect(said().at(-1)).toBe("Chapter One"));
    expect(heard.textContent).toContain("Playing");
    expect(heard.textContent).toContain("Mr. Rao kept the clock fast.");
    expect(heard.textContent).toContain("Playing from 2 sentences before your mark");
    expect((within(heard).getByRole("button", { name: "Next mark ›" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("dialog", { name: "Marks" })).toBeTruthy();
    await press("Pause");
    expect(heard.textContent).toContain("just now"); // still the card, now paused
    await press("‹ Back to the book");
    await press("Marks, 1 to sort");
    expect(screen.getByRole("dialog", { name: "Marks" }).textContent).toContain("Your place · Chapter One");
    await press("Resume");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });
});

describe("Marks beside the text on a wide screen", () => {
  const stubWide = (on: boolean) =>
    vi.stubGlobal(
      "matchMedia",
      vi.fn((q: string) => ({ matches: on && q.includes("1280"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    );
  afterEach(() => vi.stubGlobal("matchMedia", undefined));

  it("shows the panel from 1280 px, sorts and plays from it, and remembers hiding it", async () => {
    stubWide(true);
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("scrollTo", vi.fn());
    const { id } = await openUploaded();
    expect(screen.queryByRole("complementary", { name: "Marks beside the text" })).toBeNull(); // closed until asked for
    await press("Marks");
    expect(localStorage.getItem("books-marks-panel-v1")).toBe("1");
    const panel = screen.getByRole("complementary", { name: "Marks beside the text" });
    await press("Play");
    act(() => FakeAudio.last.pause()); // a pause from outside
    fireEvent.click(within(panel).getByRole("button", { name: "Keep as bookmark: Chapter One" }));
    expect(loadMarks(id).map((m) => m.kind)).toEqual(["bookmark"]);
    fireEvent.click(within(panel).getByRole("tab", { name: "Bookmarks · 1" }));
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Play from: Chapter One" }));
      await tick();
    });
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Hide marks ›" }));
    expect(screen.queryByRole("complementary", { name: "Marks beside the text" })).toBeNull();
    expect(localStorage.getItem("books-marks-panel-v1")).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "Marks" }));
    expect(screen.getByRole("complementary", { name: "Marks beside the text" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Marks" })).toBeNull();
  });

  it("keeps a shown panel shown on the next visit", async () => {
    stubWide(true);
    vi.stubGlobal("Audio", FakeAudio);
    localStorage.setItem("books-marks-panel-v1", "1");
    await openUploaded();
    expect(await screen.findByRole("complementary", { name: "Marks beside the text" })).toBeTruthy();
    expect(screen.queryByRole("complementary", { name: "Marks in this chapter" })).toBeNull();
  });

  it("puts this chapter's marks in the margin while the panel is closed, and one leads to its sentence", async () => {
    stubWide(true);
    const { id } = await openUploaded();
    act(() => {
      saveMark(id, { kind: "bookmark", chapter: 0, sentence: 2, text: "Nobody argued." });
      saveMark(id, { kind: "highlight", chapter: 0, sentence: 1, text: "Mr. Rao kept the clock fast.", note: "Why fast?" });
      saveMark(id, { kind: "highlight", chapter: 1, sentence: 0, text: "Elsewhere" });
    });
    cleanup();
    render(<BookPage />);
    const margin = await screen.findByRole("complementary", { name: "Marks in this chapter" });
    await waitFor(() => expect(within(margin).getAllByRole("button")).toHaveLength(2));
    expect(within(margin).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Note: Why fast?, on: Mr. Rao kept the clock fast.", "Bookmark, on: Nobody argued."]);
    fireEvent.click(within(margin).getByRole("button", { name: /^Bookmark, on/ }));
    await waitFor(() => expect(sentence("Nobody argued.").getAttribute("aria-current")).toBe("true"));
  });

  it("has no panel on a narrower screen", async () => {
    stubWide(false);
    vi.stubGlobal("Audio", FakeAudio);
    await openUploaded();
    expect(screen.queryByRole("complementary", { name: "Marks beside the text" })).toBeNull();
  });
});

describe("The book page on a laptop", () => {
  afterEach(() => vi.stubGlobal("matchMedia", undefined));

  it("lists the chapters beside the text and names the book in the player", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((q: string) => ({ matches: q.includes("1024"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    );
    await openUploaded();
    const chapters = await screen.findByRole("navigation", { name: "Chapters" });
    expect(within(chapters).getByRole("button", { name: "Go to Chapter One" }).getAttribute("aria-current")).toBe("true");
    const second = within(chapters).getAllByRole("button")[1];
    await act(async () => {
      fireEvent.click(second);
      await tick();
    });
    expect(second.getAttribute("aria-current")).toBe("true");
    expect(screen.getByLabelText("Chapter text").textContent).toContain("She closed her book.");
    expect(screen.getAllByText("The Station Clock").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Chapter 2 of 2").length).toBeGreaterThan(0);
    await press("Play");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("shows no chapter names on a phone", async () => {
    await openUploaded();
    expect(screen.queryByRole("navigation", { name: "Chapters" })).toBeNull();
  });
});

describe("Opened from the library", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("starts listening with ?listen=1 and clears the address", async () => {
    window.history.replaceState(null, "", "/books/x?listen=1");
    await openUploaded();
    await waitFor(() => expect(said()).toEqual(["Chapter One"]));
    expect(window.location.search).toBe("");
    await finishSpeaking();
    expect(screen.queryByRole("button", { name: "Start listening" })).toBeNull();
  });

  it("shows a big Play when the voice can't start by itself", async () => {
    window.history.replaceState(null, "", "/books/x?listen=1");
    voice.fail = (text) => text === "Chapter One";
    await openUploaded();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("The voice stopped"));
    voice.fail = null;
    await press("Start listening");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start listening" })).toBeNull();
  });

  it("opens Marks with ?marks=1", async () => {
    window.history.replaceState(null, "", "/books/x?marks=1");
    await openUploaded();
    expect(await screen.findByRole("dialog", { name: "Marks" })).toBeTruthy();
  });
});
