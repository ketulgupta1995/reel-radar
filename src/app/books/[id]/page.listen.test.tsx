// @vitest-environment jsdom
// The book page's listening helpers: time left, picking up after a break, the extra keys, the mini
// player, Say it like, opening at a sentence, the article queue and the lock screen's artwork.
import { IDBFactory } from "fake-indexeddb";
import { act, fireEvent, render, screen, waitFor, configure, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addBook, addUpload, loadVoicePrefs, savePosition } from "@/lib/books/books";
import { loadPauseMarks, loadSayings, loadShelf } from "@/lib/books/booksDoc";
import { articleEpub } from "@/lib/books/articles";
import { epubFile } from "@/test/epub";
import { routeFetch } from "@/test/pages";
import { FakeAudio, resetVoice, voice } from "@/test/bookPlayer";

const nav = vi.hoisted(() => ({ params: { id: "" } as Record<string, string> }));
vi.mock("next/navigation", () => ({ useParams: () => nav.params }));
vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices());

import BookPage, { BREAK_MS } from "./page";

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const tick = () => new Promise((r) => setTimeout(r, 0));
const said = () => FakeAudio.last?.played.map((p) => p.text) ?? [];
const made = () => voice.made.map((m) => m.text);
const finishSpeaking = () =>
  act(async () => {
    FakeAudio.last.onended?.();
    await tick();
  });
const press = (name: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
    await tick();
  });
const key = (k: string, target: Element | Window = document.body) =>
  act(async () => {
    fireEvent.keyDown(target, { key: k });
    await tick();
  });
const current = () => document.querySelector('[aria-current="true"]')?.textContent;
const sentence = (text: string) => screen.getByRole("button", { name: text });

// Five sentences after the heading, so a pick-up three back has room.
const LONG: [string, string[]][] = [
  ["Part One", ["Alpha came first. Bravo came next. Charlie came third. Delta came fourth. Echo came last."]],
  ["Part Two", ["Foxtrot opened it."]],
];

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
  resetVoice();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("scrollTo", vi.fn());
  URL.createObjectURL = (b: Blob) => `blob:${(b as Blob & { said?: string }).said ?? ""}`;
  URL.revokeObjectURL = () => {};
});
afterEach(() => window.history.replaceState(null, "", "/"));

/** Adds a book (optionally with a place saved `ago` ms back) and opens its page. */
async function open(options?: Parameters<typeof epubFile>[0], place?: { chapter: number; sentence: number; ago: number }) {
  const { entry } = await addUpload(await epubFile(options));
  if (place) {
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() - place.ago);
    savePosition(entry.id, place.chapter, place.sentence);
    now.mockRestore();
  }
  nav.params.id = entry.id;
  const view = render(<BookPage />);
  await screen.findByRole("heading", { name: entry.title });
  await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
  return { id: entry.id, ...view };
}

describe("Picking up after a break", () => {
  it("starts 3 sentences before a place left over 10 minutes ago, says so, and My exact place goes back", async () => {
    await open({ chapters: LONG }, { chapter: 0, sentence: 5, ago: 20 * 60_000 });
    expect(current()).toBe("Echo came last.");
    await press("Play");
    expect(current()).toBe("Bravo came next.");
    const notice = screen.getByRole("status", { name: "Picked up after a break" });
    expect(notice.textContent).toContain("Started 3 sentences back");
    expect(notice.textContent).toContain("You stopped here 20 minutes ago");
    await act(async () => {
      fireEvent.click(within(notice).getByRole("button", { name: "My exact place" }));
      await tick();
    });
    expect(current()).toBe("Echo came last.");
    expect(screen.queryByRole("status", { name: "Picked up after a break" })).toBeNull();
    // Only once per break: pausing and playing again carries on where it is.
    await press("Pause");
    await press("Play");
    expect(current()).toBe("Echo came last.");
  });

  it("drops the notice once the voice reaches your place", async () => {
    await open({ chapters: LONG }, { chapter: 0, sentence: 4, ago: 2 * 60 * 60_000 });
    await press("Play");
    expect(current()).toBe("Alpha came first.");
    expect(screen.getByRole("status", { name: "Picked up after a break" }).textContent).toContain("2 hours ago");
    await finishSpeaking();
    await finishSpeaking();
    await finishSpeaking();
    await waitFor(() => expect(current()).toBe("Delta came fourth."));
    expect(screen.queryByRole("status", { name: "Picked up after a break" })).toBeNull();
  });

  it("plays from the place itself after a short break, or at the start of a chapter", async () => {
    await open({ chapters: LONG }, { chapter: 0, sentence: 5, ago: BREAK_MS - 60_000 });
    await press("Play");
    expect(current()).toBe("Echo came last.");
    expect(screen.queryByRole("status", { name: "Picked up after a break" })).toBeNull();
  });

  it("counts a stop on this page as the break's start", async () => {
    await open({ chapters: LONG });
    fireEvent.click(sentence("Delta came fourth."));
    await press("Play");
    await press("Pause");
    const later = Date.now() + BREAK_MS + 60_000;
    const now = vi.spyOn(Date, "now").mockReturnValue(later);
    await press("Play");
    now.mockRestore();
    expect(current()).toBe("Alpha came first.");
    expect(screen.getByRole("status", { name: "Picked up after a break" }).textContent).toContain("11 minutes ago");
  });
});

describe("Keys and the key hint", () => {
  it("M marks for later without pausing, [ and ] change the speed, and the hint goes for good with Got it", async () => {
    const { id, unmount } = await open();
    await press("Play");
    await key("m");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(screen.getByText("Marked for later")).toBeTruthy();
    expect(loadPauseMarks(id)).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Marks, 1 to sort" })).toBeTruthy();
    await key("]");
    expect(loadVoicePrefs().rate).toBe(1.25);
    await key("[");
    await key("[");
    await key("[");
    expect(loadVoicePrefs().rate).toBe(0.75); // stops at the slowest
    await key("p"); // no mini player in this browser: nothing happens
    const hint = screen.getByLabelText("Keyboard shortcuts");
    expect(hint.textContent).toContain("mark for later");
    expect(hint.textContent).toContain("slower / faster");
    expect(hint.textContent).not.toContain("mini player");
    fireEvent.click(within(hint).getByRole("button", { name: "Got it" }));
    expect(screen.queryByLabelText("Keyboard shortcuts")).toBeNull();
    expect(localStorage.getItem("books-keys-hint-v1")).toBe("0");
    unmount();
    render(<BookPage />);
    await screen.findByRole("heading", { name: "The Station Clock" });
    expect(screen.queryByLabelText("Keyboard shortcuts")).toBeNull();
  });
});

describe("Mini player", () => {
  // Document Picture-in-Picture: a window with its own document, which the page fills.
  const fakeWindow = () => {
    const doc = document.implementation.createHTMLDocument("mini");
    const listeners = new Map<string, Set<(e: Event) => void>>();
    const win = {
      document: doc,
      close: vi.fn(),
      addEventListener: (e: string, fn: (e: Event) => void) => void listeners.set(e, (listeners.get(e) ?? new Set()).add(fn)),
      removeEventListener: (e: string, fn: (e: Event) => void) => void listeners.get(e)?.delete(fn),
      fire: (e: string, init?: object) => listeners.get(e)?.forEach((fn) => fn(Object.assign(new Event(e), init))),
    };
    return win;
  };
  afterEach(() => {
    delete (window as { documentPictureInPicture?: unknown }).documentPictureInPicture;
  });

  it("pops out a small window with the sentence and the main buttons, follows keys there, and goes back to the tab", async () => {
    const win = fakeWindow();
    const requestWindow = vi.fn(async () => win as unknown as Window);
    // The page's styles go into the window: rules from our own sheets, a link for one from another site.
    const sheets = [
      { cssRules: [{ cssText: ".bf { color: gold; }" }], href: null },
      { get cssRules(): never { throw new Error("cross-origin"); }, href: "https://fonts.example/a.css" },
      { get cssRules(): never { throw new Error("cross-origin"); }, href: null },
    ];
    const styleSheets = vi.spyOn(document, "styleSheets", "get").mockReturnValue(sheets as unknown as StyleSheetList);
    Object.defineProperty(window, "documentPictureInPicture", { value: { requestWindow }, configurable: true });
    const { id } = await open();
    expect(screen.getByLabelText("Keyboard shortcuts").textContent).toContain("mini player");
    await press(/^Pop out player/);
    expect(requestWindow).toHaveBeenCalledWith({ width: 340, height: 210 });
    // The window's document has no window of its own, so role queries can't run there.
    const mini = win.document.body.querySelector<HTMLElement>('[aria-label="Mini player"]')!;
    expect(mini).not.toBeNull();
    const tap = (name: string) =>
      [...mini.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(mini.textContent).toContain("The Station Clock");
    expect(mini.textContent).toContain("Chapter One · under a minute left · 1×");
    expect(mini.textContent).toContain("Chapter One"); // the sentence
    expect(win.document.body.dataset.theme).toBe("dark");
    expect(win.document.head.querySelector("style")!.textContent).toBe(".bf { color: gold; }");
    expect(win.document.head.querySelector("link")!.getAttribute("href")).toBe("https://fonts.example/a.css");
    expect(win.document.head.querySelectorAll("link")).toHaveLength(1);
    styleSheets.mockRestore();
    expect(screen.getByRole("button", { name: /^Pop out player/ }).textContent).toContain("Open");

    await act(async () => {
      tap("Play");
      await tick();
    });
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    await act(async () => {
      tap("Mark for later");
      await tick();
    });
    expect(loadPauseMarks(id)).toHaveLength(1);
    await act(async () => {
      tap("Forward 3 sentences");
      tap("Back 3 sentences");
      tap("Bookmark this sentence");
      await tick();
    });
    // Keys pressed in the small window work as they do on the page.
    await act(async () => {
      win.fire("keydown", { key: " " });
      await tick();
    });
    expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
    await act(async () => {
      tap("Back to tab");
      await tick();
    });
    expect(win.close).toHaveBeenCalled();
    expect(win.document.body.querySelector('[aria-label="Mini player"]')).toBeNull();

    // P opens it again; closing the window from its own frame forgets it.
    await key("p");
    expect(requestWindow).toHaveBeenCalledTimes(2);
    await act(async () => {
      win.fire("pagehide");
      await tick();
    });
    expect(screen.getByRole("button", { name: /^Pop out player/ }).textContent).toContain("Small window on top");
  });
});

describe("Say it like", () => {
  it("adds a word said your way for this book, reads it so, hears it, and removes it", async () => {
    const { id } = await open();
    const box = screen.getByRole("region", { name: "Say it like" });
    fireEvent.click(within(box).getByRole("button", { name: "Add" }));
    expect(box.textContent).toContain("Fill in both: the word and how to say it.");
    fireEvent.change(within(box).getByLabelText("Word in the book"), { target: { value: "Rao" } });
    fireEvent.change(within(box).getByLabelText("Say it as"), { target: { value: "Rau" } });
    const before = FakeAudio.last;
    await act(async () => {
      fireEvent.click(within(box).getByRole("button", { name: "Hear it" }));
      await tick();
    });
    expect(made().at(-1)).toBe("Rau");
    expect(FakeAudio.last).not.toBe(before);
    expect(FakeAudio.last.played.map((p) => p.text)).toEqual(["Rau"]);
    FakeAudio.last = before; // the book's own element
    fireEvent.click(within(box).getByRole("button", { name: "Add" }));
    expect(box.textContent).toContain("The voice now says “Rao” as “Rau”.");
    expect(loadSayings(id)).toEqual([{ word: "Rao", say: "Rau" }]);
    expect(JSON.parse(localStorage.getItem("reel-radar-sync:books")!).dirty).toBe(true);
    const list = within(box).getByRole("list", { name: "Words said your way" });
    expect(list.textContent).toContain("Rao→Rau");

    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    await press("Play");
    await waitFor(() => expect(said().at(-1)).toBe("Mr. Rau kept the clock fast."));
    expect(screen.getByRole("button", { name: "Mr. Rao kept the clock fast." })).toBeTruthy(); // the text stays

    await act(async () => {
      fireEvent.click(within(list).getByRole("button", { name: "Hear Rao" }));
      await tick();
    });
    expect(made().at(-1)).toBe("Rau");
    fireEvent.click(within(box).getByRole("button", { name: "Stop saying Rao differently" }));
    expect(loadSayings(id)).toEqual([]);
    expect(within(box).queryByRole("list")).toBeNull();
  });

  it("offers Say it differently for a word looked up, and fills it in", async () => {
    await open();
    fireEvent.click(sentence("Mr. Rao kept the clock fast."));
    fireEvent.click(screen.getByRole("button", { name: "Define" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Words" })).getByRole("button", { name: "Rao" }));
    await press("Say “Rao” differently");
    expect(screen.getByRole("button", { name: "More" }).getAttribute("aria-expanded")).toBe("true");
    expect((screen.getByLabelText("Word in the book") as HTMLInputElement).value).toBe("Rao");
    expect(screen.queryByRole("region", { name: "Sentence actions" })).toBeNull();
  });
});

describe("Opened at a sentence and the article queue", () => {
  it("opens at ?at=chapter:sentence (from Highlights) and plays there", async () => {
    window.history.replaceState(null, "", "/books/x?at=1:2");
    await open();
    await waitFor(() => expect(said()).toEqual(["She closed her book."]));
    expect(window.location.search).toBe("");
  });

  it("ignores an ?at= past the end of the book", async () => {
    window.history.replaceState(null, "", "/books/x?at=9:0");
    await open();
    await waitFor(() => expect(said()).toEqual(["Chapter One"]));
  });

  const article = async (n: number, title: string) => {
    const bytes = await articleEpub({ title, byline: "", site: "example.com", paragraphs: [`Line ${n} of it.`], url: `https://example.com/${n}` });
    return (await addBook(bytes, "article", `article:https://example.com/${n}`)).entry;
  };

  it("plays the next article in the queue when one ends, in the same page", async () => {
    const first = await article(1, "First piece");
    const second = await article(2, "Second piece");
    window.history.replaceState(null, "", `/books/${first.id}?queue=1`);
    nav.params.id = first.id;
    render(<BookPage />);
    await screen.findByRole("heading", { name: "First piece", level: 1 });
    expect(screen.getByText("Up next in your articles: Second piece")).toBeTruthy();
    await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
    await press("Play");
    await finishSpeaking();
    await finishSpeaking();
    await screen.findByRole("heading", { name: "Second piece", level: 1 });
    expect(window.location.pathname + window.location.search).toBe(`/books/${second.id}?queue=1`);
    await waitFor(() => expect(said().at(-1)).toBe("Second piece"));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(loadShelf().finished.map((b) => b.entry.id)).toEqual([first.id]);
    // The last one ends the queue.
    await finishSpeaking();
    await finishSpeaking();
    await waitFor(() => expect(screen.getByRole("button", { name: "Play" })).toBeTruthy());
    expect(screen.queryByText(/Up next in your articles/)).toBeNull();
  });
});

describe("Lock screen artwork", () => {
  let session: { metadata: { artwork?: { src: string; sizes: string; type: string }[] } | null; playbackState: string; setActionHandler: () => void };
  beforeEach(() => {
    session = { metadata: null, playbackState: "none", setActionHandler: () => {} };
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

  it("shows the book's cover on the lock screen", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    await open({ cover: { bytes: png, type: "image/png" } });
    await press("Play");
    await waitFor(() => expect(session.metadata?.artwork).toEqual([{ src: "blob:", sizes: "512x512", type: "image/png" }]));
  });

  it("has no artwork where a tile can't be drawn", async () => {
    await open();
    await press("Play");
    await waitFor(() => expect(session.metadata).not.toBeNull());
    expect(session.metadata?.artwork).toBeUndefined();
  });
});

describe("Sorting pause marks on the Marks screen", () => {
  it("hears a mark from before it, goes to the next one, and keeps, highlights or lets go from the card", async () => {
    const { id } = await open({ chapters: LONG });
    fireEvent.click(sentence("Charlie came third."));
    await press("Play");
    act(() => FakeAudio.last.pause()); // a pause from outside
    fireEvent.click(sentence("Echo came last."));
    await press("Play");
    act(() => FakeAudio.last.pause());
    await press("Marks, 2 to sort");
    await press("Play here: Charlie came third.");
    await waitFor(() => expect(current()).toBe("Alpha came first."));
    let card = screen.getByRole("article", { name: "Hearing: Charlie came third." });
    expect(card.textContent).toContain("Alpha came first.Bravo came next.Charlie came third.");
    await act(async () => {
      fireEvent.click(within(card).getByRole("button", { name: "Next mark ›" }));
      await tick();
    });
    await waitFor(() => expect(current()).toBe("Charlie came third."));
    card = screen.getByRole("article", { name: "Hearing: Echo came last." });
    fireEvent.click(within(card).getByRole("button", { name: "Keep as highlight: Echo came last." }));
    expect(screen.queryByRole("article", { name: /^Hearing/ })).toBeNull();
    await press("Play here: Charlie came third.");
    card = screen.getByRole("article", { name: "Hearing: Charlie came third." });
    expect((within(card).getByRole("button", { name: "Next mark ›" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(card).getByRole("button", { name: "Let go of pause mark: Charlie came third." }));
    expect(loadPauseMarks(id)).toEqual([]);
    expect(screen.getByText(/Nothing to sort/)).toBeTruthy();
  });

  it("keeps a mark being heard as a bookmark", async () => {
    await open({ chapters: LONG });
    fireEvent.click(sentence("Delta came fourth."));
    await press("Play");
    act(() => FakeAudio.last.pause());
    await press("Marks, 1 to sort");
    await press("Play here: Delta came fourth.");
    const card = screen.getByRole("article", { name: "Hearing: Delta came fourth." });
    fireEvent.click(within(card).getByRole("button", { name: "Keep as bookmark: Delta came fourth." }));
    fireEvent.click(screen.getByRole("tab", { name: "Bookmarks · 1" }));
    expect(screen.getByRole("button", { name: "Play from: Delta came fourth." })).toBeTruthy();
  });
});

describe("Paragraphs, notes and where a book starts", () => {
  const book = {
    bodies: ["<p>Copyright 1900.</p>", `<h2>One</h2><p>It rained. The war<a epub:type="noteref" href="#n">1</a> began.</p><p>It ended.</p><aside epub:type="footnote" id="n">1. Of 1914.</aside>`],
    nav: `<li><a href="text/ch0.xhtml">Copyright</a></li><li><a href="text/ch1.xhtml">One</a></li>`,
  };

  it("opens a new book past its copyright page, shows its paragraphs, and a sentence's note when it is tapped", async () => {
    await open(book);
    expect(current()).toBe("One");
    const text = screen.getByRole("group", { name: "Chapter text" });
    expect(within(text).getByRole("heading").textContent).toContain("One");
    expect([...text.querySelectorAll("p")].map((p) => p.querySelectorAll('[role="button"]').length)).toEqual([2, 1]);
    fireEvent.click(sentence("It rained."));
    expect(screen.queryByRole("group", { name: "Author's notes" })).toBeNull();
    await key("Enter", sentence("The war began.")); // a sentence answers the keyboard like a button
    expect(screen.getByRole("group", { name: "Author's notes" }).textContent).toBe("Of 1914.");
  });

  it("opens an old-numbered link from Highlights at the sentence it meant", async () => {
    window.history.replaceState(null, "", "/books/x?at=1:3&old=1"); // "It ended." in the old numbering
    await open(book);
    await waitFor(() => expect(said()).toEqual(["It ended."]));
  });
});
