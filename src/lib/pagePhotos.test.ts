import { describe, expect, it, vi } from "vitest";
import { Job, ReadPage, Reader, WHOLE, inOrder, isHard, joinTexts, markDoubts, pageTexts, readPages, turnCrop } from "./pagePhotos";

// A page as the reader gives it: paragraphs of lines, 40 px apart. A word written "?word" is a doubtful one.
const page = (paragraphs: string[][], confidence = 90): ReadPage => {
  let y = 0;
  const line = (marked: string) => ({
    text: `${marked.replace(/\?(?=\S)/g, "")}\n`,
    bbox: { y0: (y += 40), y1: y + 30 },
    words: marked.split(" ").map((w) => ({ text: w.replace(/^\?/, ""), confidence: w.startsWith("?") ? 30 : 95 })),
  });
  return { confidence, blocks: [{ paragraphs: paragraphs.map((lines) => ({ lines: lines.map(line) })) }] };
};
const joined = (pages: (ReadPage | null | undefined)[]) => joinTexts(pageTexts(pages).map((t) => t.join("\n\n")));

describe("page text", () => {
  it("joins lines and cut words, across pages too, and drops page numbers and specks", () => {
    const pages = [page([["The clock had always run fast, and the conver-", "sation turned to"], ["| ~"], ["12"]]), page([["| the baker. ~"], ["He was not pleased."], ["13"]])];
    expect(pageTexts(pages)).toEqual([["The clock had always run fast, and the conversation turned to"], ["the baker.", "He was not pleased."]]);
    expect(joined(pages)).toBe("The clock had always run fast, and the conversation turned to the baker.\n\nHe was not pleased.");
  });

  it("drops a header repeated over the pages", () => {
    const pages = ["One", "Two", "Three"].map((w, i) => page([[`THE CLOCK TOWER ${i + 10}`], [`${w} a.`, "b.", "c.", `${w} d.`, `${w} e.`]]));
    expect(pageTexts(pages)).toEqual([["One a. b. c. One d. One e."], ["Two a. b. c. Two d. Two e."], ["Three a. b. c. Three d. Three e."]]);
  });

  it("keeps a place for pages without text and leaves them out of the whole", () => {
    const pages = [page([["One."]]), { confidence: 0, blocks: null }, null, undefined, page([["Two."]])];
    expect(pageTexts(pages)).toEqual([["One."], [], [], [], ["Two."]]);
    expect(joined(pages)).toBe("One.\n\nTwo.");
  });

  it("knows a badly read page", () => {
    expect([isHard(page([], 40)), isHard(page([], 90))]).toEqual([true, false]);
  });
});

describe("markDoubts", () => {
  const doubtful = (text: string, from: ReadPage) => markDoubts(text, from).filter((p) => p.doubt).map((p) => p.text);

  it("marks the doubtful occurrence of a word only, and gives the whole text back", () => {
    const p = page([["the cat and ?the dog", "saw a ?conver-", "sation there"]]);
    const text = pageTexts([p])[0].join("\n\n");
    expect(markDoubts(text, p)).toEqual([
      { text: "the cat and ", doubt: false },
      { text: "the", doubt: true },
      { text: " dog saw a ", doubt: false },
      { text: "conversation", doubt: true },
      { text: " there", doubt: false },
    ]);
  });

  it("keeps its place past a dropped header and a word you corrected", () => {
    const p = page([["THE CLOCK TOWER"], ["the ?c1ock ran ?fast all day"]]);
    expect(doubtful("the clock ran fast all day", p)).toEqual(["fast"]);
  });
});

it("turns the kept part with the photo", () => {
  const crop = { left: 0.1, top: 0.2, right: 0.6, bottom: 0.9 };
  const turned = turnCrop(crop);
  expect(turned.left).toBeCloseTo(0.1);
  expect(turned).toMatchObject({ top: 0.1, right: 0.8, bottom: 0.6 });
  expect(turnCrop(WHOLE)).toEqual(WHOLE);
});

describe("readPages", () => {
  const jobs = (n: number): Job[] => Array.from({ length: n }, (_, i) => ({ id: i + 1, photo: new Blob([String(i)]), view: { turn: i, crop: WHOLE } }));
  const never = new AbortController().signal;
  const one = page([["One."]]);

  it("reads in turn with each photo's crop, and carries on past one that can't be read", async () => {
    const read = vi.fn<Reader["read"]>().mockResolvedValueOnce(one).mockRejectedValueOnce(new Error("broken")).mockResolvedValueOnce(one);
    const stop = vi.fn();
    const log: unknown[] = [];
    await readPages(jobs(3), (id) => log.push(id), (id, p) => log.push([id, p]), never, async () => ({ read, stop }));
    expect(log).toEqual([1, [1, one], 2, [2, null], 3, [3, one]]);
    expect(read.mock.calls.map(([, view]) => view.turn)).toEqual([0, 1, 2]);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("stops without waiting for the page being read", async () => {
    const control = new AbortController();
    const stop = vi.fn();
    const onRead = vi.fn();
    const read = vi.fn<Reader["read"]>().mockResolvedValueOnce(one).mockReturnValue(new Promise(() => {}));
    await readPages(jobs(3), (id) => id === 2 && control.abort(), onRead, control.signal, async () => ({ read, stop }));
    expect(onRead).toHaveBeenCalledExactlyOnceWith(1, one);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("closes a reader that opens after it was stopped", async () => {
    const control = new AbortController();
    const stop = vi.fn();
    let opened = (_: Reader) => {};
    const reading = readPages(jobs(1), vi.fn(), vi.fn(), control.signal, () => new Promise<Reader>((resolve) => (opened = resolve)));
    control.abort();
    await reading;
    opened({ read: vi.fn(), stop });
    await vi.waitFor(() => expect(stop).toHaveBeenCalledOnce());
  });

  it("fails when the reader can't start", async () => {
    await expect(readPages(jobs(1), vi.fn(), vi.fn(), never, () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
  });
});

it("puts photos in the order they were numbered, and leaves equal names alone", () => {
  expect(inOrder([{ name: "IMG_10.jpg" }, { name: "IMG_9.jpg" }]).map((p) => p.name)).toEqual(["IMG_9.jpg", "IMG_10.jpg"]);
  const same = [{ name: "image.jpg", n: 1 }, { name: "image.jpg", n: 2 }];
  expect(inOrder(same)).toEqual(same);
});
