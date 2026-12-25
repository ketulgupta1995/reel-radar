import { describe, expect, it } from "vitest";
import { CHARS_PER_SECOND, SECONDS_PER_SENTENCE, bookTimeLeft, formatLeft, secondsFor, sizesTimeLeft } from "./timeLeft";

describe("secondsFor and bookTimeLeft", () => {
  const s = (n: number) => "x".repeat(n - 1); // n characters with the space after it
  it("counts the characters from a sentence to the end, faster at a higher speed", () => {
    expect(secondsFor([s(14), s(28)])).toBe(3);
    expect(secondsFor([s(14), s(28)], 1)).toBe(2);
    expect(secondsFor([s(14), s(28)], -4, 2)).toBe(1.5);
    expect(secondsFor([s(28)], 0, 0)).toBe(28 / CHARS_PER_SECOND); // a bad speed counts as 1×
  });
  it("adds the later chapters for the book", () => {
    const chapters = [{ sentences: [s(14), s(14)] }, { sentences: [s(28)] }, { sentences: [s(14)] }];
    expect(bookTimeLeft(chapters, { chapter: 0, sentence: 1 })).toEqual({ chapter: 1, book: 4 });
    expect(bookTimeLeft(chapters, { chapter: 2, sentence: 0 }, 2)).toEqual({ chapter: 0.5, book: 0.5 });
    expect(bookTimeLeft(chapters, { chapter: 5, sentence: 0 })).toEqual({ chapter: 0, book: 0 });
  });
});

describe("sizesTimeLeft", () => {
  it("counts sentences when only the chapter sizes are known", () => {
    expect(sizesTimeLeft([10, 20], { chapter: 0, sentence: 4 })).toEqual({ chapter: 6 * SECONDS_PER_SENTENCE, book: 26 * SECONDS_PER_SENTENCE });
    expect(sizesTimeLeft([10, 20], { chapter: 1, sentence: 30 }, 2)).toEqual({ chapter: 0, book: 0 });
  });
  it("knows nothing without sizes or past them", () => {
    expect(sizesTimeLeft(undefined, { chapter: 0, sentence: 0 })).toBeNull();
    expect(sizesTimeLeft([], { chapter: 0, sentence: 0 })).toBeNull();
    expect(sizesTimeLeft([3], { chapter: 1, sentence: 0 })).toBeNull();
  });
});

describe("formatLeft", () => {
  it("says minutes, then hours and minutes", () => {
    expect(formatLeft(20)).toBe("under a minute");
    expect(formatLeft(45 * 60)).toBe("45 min");
    expect(formatLeft(120 * 60)).toBe("2 h");
    expect(formatLeft((9 * 60 + 40) * 60)).toBe("9 h 40");
  });
});
