// How the book text looks, kept on this device (localStorage "books-reading-v1"). Read only after the first render.
// There is one book page for reading and listening together, so these apply whether the voice plays or not.

export const TEXT_SIZES = ["text-base", "text-lg", "text-xl", "text-2xl"] as const; // 16, 18, 20, 24 px
export const SPACINGS = { compact: "leading-normal", normal: "leading-relaxed", airy: "leading-loose" } as const;
// How wide the column of text is: narrow leaves wide margins.
export const WIDTHS = { narrow: "max-w-[30rem]", medium: "max-w-[38rem]", wide: "max-w-none" } as const;
// The page colours behind the text. "app" is the app's own dark look.
export const THEMES = {
  app: "bg-bf-bg text-bf-ink/90",
  sepia: "bg-rd-sepia text-rd-sepia-ink",
  paper: "bg-rd-paper text-rd-paper-ink",
  night: "bg-rd-night text-rd-night-ink",
} as const;
export type Spacing = keyof typeof SPACINGS;
export type Width = keyof typeof WIDTHS;
export type Theme = keyof typeof THEMES;
export type ReadingFont = "serif" | "sans";
export type ReadingPrefs = { size: number; spacing: Spacing; font: ReadingFont; width: Width; theme: Theme };

const PREFS_KEY = "books-reading-v1";
export const DEFAULT_READING: ReadingPrefs = { size: 1, spacing: "normal", font: "serif", width: "wide", theme: "app" };

export function loadReadingPrefs(): ReadingPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return {
      size: Number.isInteger(p?.size) && p.size >= 0 && p.size < TEXT_SIZES.length ? p.size : DEFAULT_READING.size,
      spacing: p?.spacing in SPACINGS ? p.spacing : DEFAULT_READING.spacing,
      font: p?.font === "sans" ? "sans" : "serif",
      width: p?.width in WIDTHS ? p.width : DEFAULT_READING.width,
      theme: p?.theme in THEMES ? p.theme : DEFAULT_READING.theme,
    };
  } catch {
    return DEFAULT_READING;
  }
}
export const saveReadingPrefs = (prefs: ReadingPrefs) => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

// The classes for the chapter text.
export const readingClass = (p: ReadingPrefs) => `${TEXT_SIZES[p.size]} ${SPACINGS[p.spacing]} ${p.font === "serif" ? "font-serif" : "font-bfd"}`;
// The classes for the page the text sits on: its colours and width.
export const pageClass = (p: ReadingPrefs) => `${THEMES[p.theme]} ${WIDTHS[p.width]}`;
