import { describe, expect, it } from "vitest";
import { bookProgress, progressLabel } from "./bookProgress";

describe("bookProgress", () => {
  it("counts the sentences read before the place, out of the whole book", () => {
    expect(bookProgress([10, 20, 70], { chapter: 0, sentence: 0 })).toEqual({ chapter: 1, chapters: 3, percent: 0 });
    expect(bookProgress([10, 20, 70], { chapter: 1, sentence: 5 })).toEqual({ chapter: 2, chapters: 3, percent: 15 });
    expect(bookProgress([10, 20, 70], { chapter: 2, sentence: 69 })).toEqual({ chapter: 3, chapters: 3, percent: 99 });
  });

  it("keeps a place past the end of the book inside it", () => {
    expect(bookProgress([10, 10], { chapter: 9, sentence: 99 })).toEqual({ chapter: 2, chapters: 2, percent: 100 });
  });

  it("gives only the chapter when the book's size isn't known", () => {
    expect(bookProgress(undefined, { chapter: 3, sentence: 2 })).toEqual({ chapter: 4, chapters: 0, percent: null });
    expect(bookProgress([0, 0], { chapter: 1, sentence: 0 })).toEqual({ chapter: 2, chapters: 2, percent: null });
  });
});

it("writes the progress line", () => {
  expect(progressLabel({ chapter: 7, chapters: 22, percent: 32 })).toBe("Chapter 7 of 22 · 32%");
  expect(progressLabel({ chapter: 2, chapters: 2, percent: null })).toBe("Chapter 2 of 2");
  expect(progressLabel({ chapter: 4, chapters: 0, percent: null })).toBe("Chapter 4");
});
