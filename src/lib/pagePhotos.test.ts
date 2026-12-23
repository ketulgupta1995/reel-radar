import { describe, expect, it, vi } from "vitest";
import { ReadPage, Reader, inOrder, pageParagraphs, photosNote, readPhotos, withPages } from "./pagePhotos";

// A page as the reader gives it: paragraphs of lines, 40 px apart.
const page = (paragraphs: string[][], confidence = 90): ReadPage => {
  let y = 0;
  return { confidence, blocks: [{ paragraphs: paragraphs.map((lines) => ({ lines: lines.map((text) => ({ text: `${text}\n`, confidence, bbox: { y0: (y += 40), y1: y + 30 } })) })) }] };
};
const photos = (n: number) => Array.from({ length: n }, (_, i) => new Blob([String(i)]));
const never = new AbortController().signal;

describe("pageParagraphs", () => {
  it("joins lines and cut words, across pages too, and drops page numbers and specks", () => {
    const pages = [page([["The clock had always run fast, and the conver-", "sation turned to"], ["| ~"], ["12"]]), page([["| the baker. ~"], ["He was not pleased."], ["13"]])];
    expect(pageParagraphs(pages)).toEqual(["The clock had always run fast, and the conversation turned to the baker.", "He was not pleased."]);
  });

  it("drops a header repeated over the pages", () => {
    const pages = ["One", "Two", "Three"].map((w, i) => page([[`THE CLOCK TOWER ${i + 10}`], [`${w} a.`, "b.", "c.", `${w} d.`, `${w} e.`]]));
    expect(pageParagraphs(pages)).toEqual(["One a. b. c. One d. One e.", "Two a. b. c. Two d. Two e.", "Three a. b. c. Three d. Three e."]);
  });

  it("gives nothing for a page without text", () => {
    expect(pageParagraphs([{ confidence: 0, blocks: null }])).toEqual([]);
  });
});

describe("readPhotos", () => {
  it("reads in turn, naming pages that were hard to read or couldn't be opened", async () => {
    const read = vi.fn<Reader["read"]>().mockResolvedValueOnce(page([["One."]])).mockRejectedValueOnce(new Error("HEIC")).mockResolvedValueOnce(page([["Thr3e."]], 40));
    const stop = vi.fn();
    const seen: number[] = [];
    const result = await readPhotos(photos(3), (p) => seen.push(p), never, async () => ({ read, stop }));
    expect(result).toEqual({ paragraphs: ["One.", "Thr3e."], read: 2, hard: [3], failed: [2] });
    expect(seen).toEqual([1, 2, 3]);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("keeps the finished pages when stopped, without waiting for the page being read", async () => {
    const control = new AbortController();
    const stop = vi.fn();
    const read = vi.fn<Reader["read"]>().mockResolvedValueOnce(page([["One."]])).mockReturnValue(new Promise(() => {}));
    const result = await readPhotos(photos(3), (p) => p === 2 && control.abort(), control.signal, async () => ({ read, stop }));
    expect(result).toMatchObject({ paragraphs: ["One."], read: 1 });
    expect(stop).toHaveBeenCalledOnce();
  });

  it("closes a reader that opens after it was stopped", async () => {
    const control = new AbortController();
    const stop = vi.fn();
    let opened = (_: Reader) => {};
    const reading = readPhotos(photos(1), () => {}, control.signal, () => new Promise<Reader>((resolve) => (opened = resolve)));
    control.abort();
    expect(await reading).toMatchObject({ read: 0 });
    opened({ read: vi.fn(), stop });
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  });

  it("fails when the reader can't start", async () => {
    await expect(readPhotos(photos(1), () => {}, never, () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
  });
});

it("puts photos in the order they were numbered, and leaves equal names alone", () => {
  expect(inOrder([{ name: "IMG_10.jpg" }, { name: "IMG_9.jpg" }]).map((p) => p.name)).toEqual(["IMG_9.jpg", "IMG_10.jpg"]);
  const same = [{ name: "image.jpg", n: 1 }, { name: "image.jpg", n: 2 }];
  expect(inOrder(same)).toEqual(same);
});

it("adds pages after the text already there", () => {
  expect(withPages("", ["One."], false)).toBe("One.");
  expect(withPages("It went", ["on and on."], true)).toBe("It went on and on.");
  expect(withPages("My notes", ["Chapter one."], false)).toBe("My notes\n\nChapter one.");
});

it("says how the reading went", () => {
  const all = { paragraphs: ["x"], read: 4, hard: [], failed: [] };
  expect(photosNote(all, 4)).toBe("Read 4 of 4 pages. Check the text, then tap Add text.");
  expect(photosNote({ ...all, read: 3, hard: [1, 2, 3], failed: [4] }, 4)).toBe(
    "Read 3 of 4 pages. Check the text, then tap Add text. Pages 1, 2 and 3 were hard to read: check closely, or retake in better light. Page 4 couldn't be read. Try JPEG or PNG photos."
  );
  expect(photosNote({ paragraphs: [], read: 0, hard: [], failed: [] }, 1)).toBe("No text was read.");
});
