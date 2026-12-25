// @vitest-environment jsdom
// The book page: recent places, what Previous and Next do (and the beep), leaving links and citations unread,
// a speed for each book, the louder voice, and Say it like for all books.
import { IDBFactory } from "fake-indexeddb";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addUpload, loadVoicePrefs } from "@/lib/books/books";
import { bookRate, loadPauseMarks, sayingsFor } from "@/lib/books/booksDoc";
import { loadRecent } from "@/lib/books/recentPlaces";
import { epubFile } from "@/test/epub";
import { routeFetch } from "@/test/pages";
import { FakeAudio, resetVoice, voice } from "@/test/bookPlayer";
import { beep, louder } from "@/lib/books/loudness";

const nav = vi.hoisted(() => ({ params: { id: "" } as Record<string, string> }));
vi.mock("next/navigation", () => ({ useParams: () => nav.params }));
vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices());

vi.mock("@/lib/books/loudness", () => ({ beep: vi.fn(), louder: vi.fn(async (b: Blob & { said: string }) => Object.assign(new Blob(["x"]), { said: `LOUD ${b.said}` })) }));

import BookPage from "./page";

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const tick = () => new Promise((r) => setTimeout(r, 0));
const doing = (fn: () => void) =>
  act(async () => {
    fn();
    await tick();
  });
const press = (name: string | RegExp) => doing(() => fireEvent.click(screen.getByRole("button", { name })));
const said = () => FakeAudio.last.played.map((p) => p.text);
const current = () => document.querySelector('[aria-current="true"]')?.textContent;
const handlers = new Map<string, (() => void) | null>();
const lockScreen = (action: string) => doing(() => handlers.get(action)?.());
const inGroup = (group: string, name: string) => within(screen.getByRole("group", { name: group })).getByRole("button", { name });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  routeFetch();
  resetVoice();
  vi.mocked(beep).mockClear();
  vi.mocked(louder).mockClear();
  handlers.clear();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("MediaMetadata", class {});
  Object.defineProperty(navigator, "mediaSession", { value: { setActionHandler: (a: string, fn: (() => void) | null) => void handlers.set(a, fn) }, configurable: true });
  URL.createObjectURL = (b: Blob) => `blob:${(b as Blob & { said?: string }).said ?? ""}`;
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  delete (navigator as { mediaSession?: unknown }).mediaSession;
  vi.restoreAllMocks();
});

const BOOK: [string, string[]][] = [
  ["Part One", ["Alpha came first. Bravo came next. Charlie came third."]],
  ["Part Two", ["Foxtrot opened it. Golf closed it."]],
];
async function open(chapters = BOOK) {
  const { entry } = await addUpload(await epubFile({ chapters }));
  nav.params.id = entry.id;
  render(<BookPage />);
  await screen.findByRole("heading", { name: entry.title });
  await waitFor(() => expect(current()).toBeTruthy());
  return entry.id;
}

describe("Recent places", () => {
  it("offers the way back after a chapter jump, and carries on playing there", async () => {
    await open();
    await press("Play");
    await press(/^Next chapter: /);
    expect(current()).toBe("Part Two");
    await press("Go back");
    expect(current()).toBe("Part One");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("lists the place left by a tap, once for jumps close together, and goes back to it", async () => {
    const id = await open();
    expect(screen.getByText(/the one you left is kept here/)).toBeTruthy();
    await press("Bravo came next.");
    expect(screen.queryByRole("button", { name: "Go back" })).toBeNull(); // near: listed, not announced
    await press("Charlie came third.");
    const list = screen.getByRole("list", { name: "Recent places" });
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    await doing(() => fireEvent.click(within(list).getByRole("button", { name: /Part One/ })));
    expect(current()).toBe("Part One");
    expect(loadRecent(id)).toMatchObject([{ chapter: 0, sentence: 3 }]); // and back again is possible
  });
});

describe("Car and headphone buttons", () => {
  it("Previous can mark for later without pausing, and seeking still skips", async () => {
    const id = await open();
    await doing(() => fireEvent.click(inGroup("Previous button", "Mark")));
    await press("Play");
    await lockScreen("previoustrack");
    expect(loadPauseMarks(id)).toHaveLength(1);
    expect(beep).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(current()).toBe("Part One");
    await lockScreen("seekforward");
    expect(current()).toBe("Charlie came third.");
  });

  it("Next can go to the next chapter, playing on, and does nothing at the last", async () => {
    await open();
    await doing(() => fireEvent.click(inGroup("Next button", "Chapter")));
    await press("Play");
    await lockScreen("nexttrack");
    await waitFor(() => expect(said().at(-1)).toBe("Part Two"));
    await lockScreen("nexttrack");
    expect(current()).toBe("Part Two");
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });
});

it("beeps for Car mode's Mark for later too", async () => {
  const id = await open();
  await press("Car mode");
  await press(/^Mark for later/);
  expect(loadPauseMarks(id)).toHaveLength(1);
  expect(beep).toHaveBeenCalledTimes(1);
});

it("makes the voice louder only when switched on, from the next sentence and without making it again", async () => {
  await open();
  await press("Play");
  expect(said()).toEqual(["Part One"]);
  await press("Louder voice: off");
  expect(loadVoicePrefs().loud).toBe(true);
  await doing(() => FakeAudio.last.onended?.());
  await waitFor(() => expect(said().at(-1)).toBe("LOUD Alpha came first."));
  expect(voice.made.filter((m) => m.text === "Alpha came first.")).toHaveLength(1);
  await press("Louder voice: on");
  await doing(() => FakeAudio.last.onended?.());
  await waitFor(() => expect(said().at(-1)).toBe("Bravo came next."));
});

it("says a word your way in all books, taking over from this book's own, and removes it everywhere", async () => {
  const id = await open();
  const box = screen.getByRole("region", { name: "Say it like" });
  const add = async (say: string) => {
    fireEvent.change(within(box).getByLabelText("Word in the book"), { target: { value: "Alpha" } });
    fireEvent.change(within(box).getByLabelText("Say it as"), { target: { value: say } });
    await doing(() => fireEvent.click(within(box).getByRole("button", { name: "Add" })));
  };
  await add("Al-fa");
  await doing(() => fireEvent.click(within(box).getByRole("button", { name: "All books" })));
  await add("Alfa");
  expect(box.textContent).toContain("as “Alfa” in all books.");
  expect(sayingsFor(id)).toEqual([{ word: "Alpha", say: "Alfa", all: true }]);
  expect(sayingsFor("another")).toEqual([{ word: "Alpha", say: "Alfa", all: true }]);
  await press("Alpha came first.");
  await press("Play");
  await waitFor(() => expect(said().at(-1)).toBe("Alfa came first."));
  await press("Stop saying Alpha differently");
  expect(sayingsFor("another")).toEqual([]);
});

describe("Links and citations", () => {
  const CLUTTERED: [string, string[]][] = [["Part One", ["It works (Smith, 2019).", "https://example.com/a", "The end."]]];
  const listen = async () => {
    await press("Play");
    for (let i = 0; i < 3; i++) await doing(() => FakeAudio.last.onended?.());
  };
  it("are not read aloud, and a line that is only a link is passed over", async () => {
    await open(CLUTTERED);
    await listen();
    expect(said()).toEqual(["Part One", "It works.", "The end."]);
    expect(screen.getByRole("button", { name: "It works (Smith, 2019)." })).toBeTruthy(); // still on the page
  });
  it("are read when switched off", async () => {
    await open(CLUTTERED);
    await doing(() => fireEvent.click(inGroup("Skip links and citations", "Off")));
    await listen();
    expect(said()).toEqual(["Part One", "It works (Smith, 2019).", "https://example.com/a", "The end."]);
  });
});

it("changes this book's speed in small steps, and can make it the usual one", async () => {
  const id = await open();
  await press("A little faster");
  await press("A little faster");
  expect(bookRate(id)).toBe(1.1);
  expect(loadVoicePrefs().rate).toBe(1); // other books keep theirs
  expect(FakeAudio.last.playbackRate).toBe(1.1);
  await press("Use 1.1× for them too");
  expect(loadVoicePrefs().rate).toBe(1.1);
  expect(screen.queryByText(/without their own speed/)).toBeNull();
  await press("A little slower");
  expect(screen.getByRole("group", { name: "Playback speed" }).textContent).toContain("1.05×");
});
