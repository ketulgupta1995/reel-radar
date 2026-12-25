// @vitest-environment jsdom
// Pictures in the reader: where they show, enlarging one, and what is read aloud around them.
import { IDBFactory } from "fake-indexeddb";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addUpload, savePosition } from "@/lib/books/books";
import { epubFile } from "@/test/epub";
import { routeFetch } from "@/test/pages";
import { FakeAudio, resetVoice, voice } from "@/test/bookPlayer";

const nav = vi.hoisted(() => ({ params: { id: "" } as Record<string, string> }));
vi.mock("next/navigation", () => ({ useParams: () => nav.params }));
vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices());

import BookPage from "./page";

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

// jsdom never loads images: this one does, unless its address says it is broken.
let size = { width: 800, height: 600 };
class FakeImage {
  onload?: () => void;
  onerror?: () => void;
  naturalWidth = size.width;
  naturalHeight = size.height;
  set src(url: string) {
    setTimeout(() => (url.includes("image/gif") ? this.onerror?.() : this.onload?.()), 0);
  }
}
const revoked: string[] = [];

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
  resetVoice();
  size = { width: 800, height: 600 };
  revoked.length = 0;
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("scrollTo", vi.fn());
  let n = 0;
  URL.createObjectURL = (b: Blob) => `blob:${(b as Blob & { said?: string }).said ?? `${b.type}#${++n}`}`;
  URL.revokeObjectURL = (u: string) => void revoked.push(u);
});

const book = (img: string, extra: Record<string, string>) => ({ bodies: [`<h2>One</h2><p>Before it.</p>${img}<p>After it.</p>`, "<h2>Two</h2><p>No pictures.</p>"], extra });
const MAP = book(`<img src="m.png" alt="Map of Italy"/>`, { "OEBPS/text/m.png": "x" });

async function open(options: Parameters<typeof epubFile>[0], sentence?: number) {
  const { entry } = await addUpload(await epubFile(options));
  if (sentence !== undefined) savePosition(entry.id, 0, sentence);
  nav.params.id = entry.id;
  const view = render(<BookPage />);
  await waitFor(() => expect(document.querySelector('[aria-current="true"]')).not.toBeNull());
  return view;
}
const text = () => screen.getByRole("group", { name: "Chapter text" });
const enlarge = () => within(text()).findByRole("button", { name: "Enlarge picture: Map of Italy" });

describe("Pictures", () => {
  it("shows a picture between its paragraphs and never reads its description", async () => {
    await open(MAP);
    await enlarge();
    expect([...text().children].map((el) => el.tagName)).toEqual(["H2", "P", "FIGURE", "P"]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Play" })));
    await waitFor(() => expect(voice.made.map((m) => m.text)).toEqual(["One", "Before it.", "After it."]));
  });

  it("goes back to your place once a picture above it has arrived", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    await open(MAP, 2);
    await enlarge();
    await waitFor(() => expect(scrolled.mock.contexts.at(-1)).toHaveProperty("textContent", "After it."));
    expect(scrolled.mock.lastCall).toEqual([{ block: "center" }]);
  });

  it("enlarges one, zooms, keeps the reader's keys quiet, and closes on Escape", async () => {
    await open(MAP);
    const opener = await enlarge();
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Picture: Map of Italy" });
    expect(document.activeElement?.textContent).toBe("Close");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zoom in" }));
    fireEvent.click(within(dialog).getByRole("img"));
    expect(within(dialog).getByRole("button", { name: "Zoom in" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "b" });
    expect(screen.queryByText("Bookmarked")).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives an SVG a data: address, so scripts in it can't run as this app", async () => {
    await open(book(`<img src="d.svg" alt="Map of Italy"/>`, { "OEBPS/text/d.svg": "<svg/>" }));
    expect((await enlarge()).querySelector("img")?.src).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it("says when a picture can't be shown, and leaves out spacers", async () => {
    const view = await open(book(`<img src="b.gif" alt="A broken one"/>`, { "OEBPS/text/b.gif": "x" }));
    await screen.findByText("A picture here couldn't be shown: A broken one");
    view.unmount();
    size = { width: 400, height: 1 };
    await open(MAP);
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(text().querySelector("figure")).toBeNull();
  });

  it("leaves out symbols and decorated letters from inside a sentence, but keeps a full-size picture there", async () => {
    const among = (alt: string) => ({ ...MAP, bodies: [`<p>The sum <img src="m.png" alt="${alt}"/> is small.</p>`] });
    size = { width: 40, height: 20 };
    const symbol = await open(among("one half"));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(text().querySelector("figure")).toBeNull();
    symbol.unmount();
    const drawn = await open({ bodies: [`<p>The sum <img src="d.svg" alt="one half"/> is small.</p>`], extra: { "OEBPS/text/d.svg": "<svg/>" } });
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(text().querySelector("figure")).toBeNull();
    drawn.unmount();
    size = { width: 300, height: 150 }; // what a browser makes of an SVG with no size of its own
    const equations = await open({
      bodies: [`<p>So <img src="d.svg" style="width: 4ex; height: 2ex" alt="d x"/> is small.</p><div><img src="d.svg" style="width: 16ex; height: 2ex" alt="y equals x"/></div>`],
      extra: { "OEBPS/text/d.svg": "<svg/>" },
    });
    expect((await within(text()).findByRole("button", { name: "Enlarge picture: y equals x" })).querySelector("img")!.style.width).toBe("8em");
    expect(text().querySelectorAll("figure")).toHaveLength(1);
    equations.unmount();
    size = { width: 800, height: 600 };
    const letter = await open(among("T"));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(text().querySelector("figure")).toBeNull();
    letter.unmount();
    await open(among("Map of Italy"));
    await enlarge();
  });

  it("frees the pictures when the chapter changes", async () => {
    await open(MAP);
    const src = (await enlarge()).querySelector("img")!.src;
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Next chapter: Two" })));
    expect(revoked).toContain(src);
    expect(text().querySelector("figure")).toBeNull();
  });
});
