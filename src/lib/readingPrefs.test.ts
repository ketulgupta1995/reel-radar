// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { DEFAULT_READING, loadReadingPrefs, loadView, readingClass, saveReadingPrefs, saveView } from "./readingPrefs";

describe("reading prefs", () => {
  it("default to medium serif text with normal spacing, and remember a choice", () => {
    expect(loadReadingPrefs()).toEqual(DEFAULT_READING);
    saveReadingPrefs({ size: 3, spacing: "airy", font: "sans" });
    expect(loadReadingPrefs()).toEqual({ size: 3, spacing: "airy", font: "sans" });
    expect(readingClass(loadReadingPrefs())).toBe("text-2xl leading-loose font-bfd");
    expect(readingClass(DEFAULT_READING)).toBe("text-lg leading-relaxed font-serif");
  });

  it("ignore damaged or unknown values", () => {
    localStorage.setItem("books-reading-v1", "{oops");
    expect(loadReadingPrefs()).toEqual(DEFAULT_READING);
    localStorage.setItem("books-reading-v1", '{"size":9,"spacing":"wide","font":"comic"}');
    expect(loadReadingPrefs()).toEqual(DEFAULT_READING);
  });

  it("remember the view a book opens in", () => {
    expect(loadView()).toBe("listen");
    saveView("read");
    expect(loadView()).toBe("read");
    saveView("listen");
    expect(loadView()).toBe("listen");
  });
});
