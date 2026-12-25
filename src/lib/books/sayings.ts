// "Say it like": words the voice says your way in one book or in all of them (a name it gets wrong, read as you spell it
// out). Applied to each sentence before it is turned into audio; the text on screen is not changed.
export type Saying = { word: string; say: string };
export type ScopedSaying = Saying & { all?: true }; // all: for every book, not only this one

export const MAX_SAYINGS = 100;
export const MAX_SAYING = 60;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `text` with every whole-word match of a saying (any letter case) replaced by how to say it. Longer words first. */
export function applySayings(text: string, sayings: Saying[]): string {
  let out = text;
  for (const { word, say } of [...sayings].sort((a, b) => b.word.length - a.word.length)) {
    if (!word.trim()) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(word.trim())}(?![\\p{L}\\p{N}])`, "giu"), say);
  }
  return out;
}

/** A short fingerprint of a book's sayings, so audio made before a change is made again. */
export const sayingsKey = (sayings: Saying[]) =>
  sayings
    .map((s) => `${s.word.toLowerCase()}=${s.say}`)
    .sort()
    .join(";");

/** A word and its saying, trimmed and cut to size; null when either is empty. */
export function cleanSaying(word: string, say: string): Saying | null {
  const w = word.trim().slice(0, MAX_SAYING);
  const s = say.trim().slice(0, MAX_SAYING);
  return w && s ? { word: w, say: s } : null;
}
