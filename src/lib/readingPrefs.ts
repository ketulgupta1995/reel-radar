// How the reading view looks, kept on this device (localStorage "books-reading-v1"), and which view a
// book page opens in ("books-view-v1"). Read only after the first render.

export const TEXT_SIZES = ["text-base", "text-lg", "text-xl", "text-2xl"] as const; // 16, 18, 20, 24 px
export const SPACINGS = { compact: "leading-normal", normal: "leading-relaxed", airy: "leading-loose" } as const;
export type Spacing = keyof typeof SPACINGS;
export type ReadingFont = "serif" | "sans";
export type ReadingPrefs = { size: number; spacing: Spacing; font: ReadingFont };
export type BookView = "listen" | "read";

const PREFS_KEY = "books-reading-v1";
const VIEW_KEY = "books-view-v1";
export const DEFAULT_READING: ReadingPrefs = { size: 1, spacing: "normal", font: "serif" };

export function loadReadingPrefs(): ReadingPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return {
      size: Number.isInteger(p?.size) && p.size >= 0 && p.size < TEXT_SIZES.length ? p.size : DEFAULT_READING.size,
      spacing: p?.spacing in SPACINGS ? p.spacing : DEFAULT_READING.spacing,
      font: p?.font === "sans" ? "sans" : "serif",
    };
  } catch {
    return DEFAULT_READING;
  }
}
export const saveReadingPrefs = (prefs: ReadingPrefs) => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

export const loadView = (): BookView => (localStorage.getItem(VIEW_KEY) === "read" ? "read" : "listen");
export const saveView = (view: BookView) => localStorage.setItem(VIEW_KEY, view);

// The classes for the chapter text in the reading view.
export const readingClass = (p: ReadingPrefs) => `${TEXT_SIZES[p.size]} ${SPACINGS[p.spacing]} ${p.font === "serif" ? "font-serif" : "font-bfd"}`;
