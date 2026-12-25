// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { addEntry, saveMark, saveSaying } from "@/lib/books/booksDoc";
import { routeFetch } from "@/test/pages";
import { FakeAudio, resetVoice, voice } from "@/test/bookPlayer";

vi.mock("next/navigation", () => ({ usePathname: () => "/books/highlights" }));
vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices());

import HighlightsPage from "./page";
import BooksLayout from "../layout";

const entry = (id: string, title: string) => ({ id, title, author: "A. Writer", source: "upload" as const, hash: id.repeat(4), addedAt: 1 });
const tick = () => new Promise((r) => setTimeout(r, 0));
const said = () => FakeAudio.last?.played.map((p) => p.text) ?? [];

beforeEach(() => {
  routeFetch();
  resetVoice();
  vi.stubGlobal("Audio", FakeAudio);
  URL.createObjectURL = (b: Blob) => `blob:${(b as Blob & { said?: string }).said ?? ""}`;
  URL.revokeObjectURL = () => {};
});
afterEach(() => vi.unstubAllGlobals());

// Two books with highlights (one with a note), a bookmark that isn't one, in this order of time.
function seed() {
  addEntry(entry("aaaa000000000000", "The Station Clock"));
  addEntry(entry("bbbb000000000000", "Rain Town"));
  const at = (ms: number, fn: () => void) => {
    const now = vi.spyOn(Date, "now").mockReturnValue(ms);
    fn();
    now.mockRestore();
  };
  const t = Date.now();
  at(t - 3 * 60 * 60_000, () => saveMark("aaaa000000000000", { kind: "highlight", chapter: 1, sentence: 4, text: "Mr. Rao kept the clock fast." }));
  at(t - 2 * 60 * 60_000, () => saveMark("bbbb000000000000", { kind: "highlight", chapter: 0, sentence: 2, text: "The rain began.", note: "Lovely start" }));
  at(t - 60 * 60_000, () => saveMark("aaaa000000000000", { kind: "highlight", chapter: 0, sentence: 1, text: "Nobody argued." }));
  saveMark("aaaa000000000000", { kind: "bookmark", chapter: 0, sentence: 3, text: "Not a highlight." });
}

describe("Highlights", () => {
  it("marks the link of a highlight saved in the old numbering, except in a PDF", async () => {
    addEntry(entry("aaaa000000000000", "The Station Clock"));
    addEntry({ ...entry("bbbb000000000000", "A scan"), format: "pdf" });
    const doc = JSON.parse(localStorage.getItem("reel-radar-books")!);
    for (const i of doc.items) i.marks = [{ id: "highlight:0:1", kind: "highlight", chapter: 0, sentence: 1, text: i.entry.title, at: Date.now() }];
    localStorage.setItem("reel-radar-books", JSON.stringify(doc));
    render(<HighlightsPage />);
    const links = within(await screen.findByRole("list", { name: "Your highlights" })).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href")).sort()).toEqual(["/books/aaaa000000000000?at=0:1&old=1", "/books/bbbb000000000000?at=0:1"]);
  });

  it("lists every book's highlights newest first, each opening its book at that sentence, with a book filter", async () => {
    seed();
    render(<HighlightsPage />);
    const list = await screen.findByRole("list", { name: "Your highlights" });
    const links = within(list).getAllByRole("link");
    expect(links.map((l) => l.querySelector(".font-serif")!.textContent)).toEqual(["Nobody argued.", "The rain began.", "Mr. Rao kept the clock fast."]);
    expect(links[0].getAttribute("href")).toBe("/books/aaaa000000000000?at=0:1");
    expect(links[0].textContent).toContain("The Station Clock · Ch. 1");
    expect(links[0].textContent).toContain("1 h ago");
    expect(links[1].textContent).toContain("Lovely start");
    expect(screen.queryByText("Not a highlight.")).toBeNull();

    fireEvent.change(screen.getByLabelText("Book"), { target: { value: "bbbb000000000000" } });
    expect(within(list).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("option", { name: "All books · 3" })).toBeTruthy();
  });

  it("says there are none yet", async () => {
    render(<HighlightsPage />);
    expect(await screen.findByText(/No highlights yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Listen to all/ })).toBeNull();
  });

  it("listens to all the highlights shown, in order, said your way, and stops", async () => {
    seed();
    saveSaying("aaaa000000000000", "Rao", "Rau");
    localStorage.setItem("books-voice-v1", JSON.stringify({ rate: 1.5 }));
    render(<HighlightsPage />);
    await screen.findByRole("list", { name: "Your highlights" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Listen to all" }));
      await tick();
    });
    await waitFor(() => expect(said()).toEqual(["Nobody argued."]));
    expect(FakeAudio.last.playbackRate).toBe(1.5);
    expect(screen.getByRole("button", { name: "Stop · 1 of 3" })).toBeTruthy();
    expect(within(screen.getByRole("list")).getAllByRole("link")[0].getAttribute("aria-current")).toBe("true");
    await act(async () => {
      FakeAudio.last.onended?.();
      await tick();
    });
    await waitFor(() => expect(said()).toEqual(["Nobody argued.", "The rain began."]));
    await act(async () => {
      FakeAudio.last.onended?.();
      await tick();
    });
    await waitFor(() => expect(said().at(-1)).toBe("Mr. Rau kept the clock fast."));
    await act(async () => {
      FakeAudio.last.onended?.();
      await tick();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Listen to all" })).toBeTruthy());

    // Stop in the middle.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Listen to all" }));
      await tick();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: /^Stop/ })).toBeTruthy());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Stop/ }));
      await tick();
    });
    expect(FakeAudio.last.pause).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Listen to all" })).toBeTruthy();
  });

  it("says when the voice can't start", async () => {
    seed();
    voice.fail = () => true;
    render(<HighlightsPage />);
    await screen.findByRole("list", { name: "Your highlights" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Listen to all" }));
      await tick();
    });
    expect(await screen.findByText("The voice couldn't start (model crashed).")).toBeTruthy();
  });

  it("saves or copies the highlights shown as one Markdown file, by book and in reading order", async () => {
    seed();
    render(<HighlightsPage />);
    await screen.findByRole("list", { name: "Your highlights" });
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await tick();
    });
    expect(writeText.mock.calls[0][0]).toBe(
      "# Highlights\n\n## The Station Clock\n*A. Writer*\n\n> Nobody argued.\n\n> Mr. Rao kept the clock fast.\n\n## Rain Town\n*A. Writer*\n\n> The rain began.\n\nLovely start\n"
    );
    expect(screen.getByRole("status").textContent).toBe("Copied.");
    let name = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    fireEvent.change(screen.getByLabelText("Book"), { target: { value: "bbbb000000000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save all as one file" }));
    expect(name).toBe("Rain-Town-highlights.md");
    fireEvent.change(screen.getByLabelText("Book"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save all as one file" }));
    expect(name).toBe("highlights.md");
    click.mockRestore();
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => Promise.reject(new Error("no")) }, configurable: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await tick();
    });
    expect(screen.getByRole("status").textContent).toBe("Couldn't copy here. Use Save all as one file.");
  });

  it("is a tab of the Books frame", async () => {
    render(
      <BooksLayout>
        <HighlightsPage />
      </BooksLayout>
    );
    const tabs = screen.getAllByRole("link", { name: /Highlights/ });
    expect(tabs.every((l) => l.getAttribute("href") === "/books/highlights")).toBe(true);
    expect(tabs.some((l) => l.getAttribute("aria-current") === "page")).toBe(true);
  });
});
