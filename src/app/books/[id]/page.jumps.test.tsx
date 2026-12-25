// @vitest-environment jsdom
// The book page: recent places, what Previous and Next do, leaving links and citations unread, and fine speeds.
import { IDBFactory } from "fake-indexeddb";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addUpload, loadVoicePrefs } from "@/lib/books/books";
import { loadPauseMarks } from "@/lib/books/booksDoc";
import { loadRecent } from "@/lib/books/recentPlaces";
import { epubFile } from "@/test/epub";
import { routeFetch } from "@/test/pages";
import { FakeAudio, resetVoice } from "@/test/bookPlayer";

const nav = vi.hoisted(() => ({ params: { id: "" } as Record<string, string> }));
vi.mock("next/navigation", () => ({ useParams: () => nav.params }));
vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices());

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

it("changes the speed in small steps", async () => {
  await open();
  await press("A little faster");
  await press("A little faster");
  expect(loadVoicePrefs().rate).toBe(1.1);
  expect(FakeAudio.last.playbackRate).toBe(1.1);
  await press("A little slower");
  expect(screen.getByRole("group", { name: "Playback speed" }).textContent).toContain("1.05×");
});
