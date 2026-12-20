// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { DEFAULT_READING, loadReadingPrefs, pageClass, readingClass, saveReadingPrefs } from "./readingPrefs";

describe("reading prefs", () => {
  it("default to medium serif text with normal spacing on the app's own page, and remember a choice", () => {
    expect(loadReadingPrefs()).toEqual(DEFAULT_READING);
    saveReadingPrefs({ size: 3, spacing: "airy", font: "sans", width: "narrow", theme: "sepia" });
    expect(loadReadingPrefs()).toEqual({ size: 3, spacing: "airy", font: "sans", width: "narrow", theme: "sepia" });
    expect(readingClass(loadReadingPrefs())).toBe("text-2xl leading-loose font-bfd");
    expect(pageClass(loadReadingPrefs())).toBe("bg-rd-sepia text-rd-sepia-ink max-w-[30rem]");
    expect(readingClass(DEFAULT_READING)).toBe("text-lg leading-relaxed font-serif");
    expect(pageClass(DEFAULT_READING)).toBe("bg-bf-s1 text-bf-ink/90 max-w-none");
  });

  it("ignore damaged or unknown values", () => {
    localStorage.setItem("books-reading-v1", "{oops");
    expect(loadReadingPrefs()).toEqual(DEFAULT_READING);
    localStorage.setItem("books-reading-v1", '{"size":9,"spacing":"wide","font":"comic","width":"huge","theme":"pink"}');
    expect(loadReadingPrefs()).toEqual(DEFAULT_READING);
  });

  it("keep the size, spacing and font saved before widths and themes existed", () => {
    localStorage.setItem("books-reading-v1", '{"size":2,"spacing":"compact","font":"sans"}');
    expect(loadReadingPrefs()).toEqual({ ...DEFAULT_READING, size: 2, spacing: "compact", font: "sans" });
  });
});
