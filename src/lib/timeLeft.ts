// How long is left to listen, at the speed you listen at. The voice reads about CHARS_PER_SECOND
// characters a second at 1×; where only sentence counts are known (the library), a sentence counts as
// SECONDS_PER_SENTENCE. Estimates, shown as "about".
export const CHARS_PER_SECOND = 14;
export const SECONDS_PER_SENTENCE = 6;

const rated = (seconds: number, rate: number) => seconds / (rate > 0 ? rate : 1);

/** Seconds to read `sentences` from index `from` to the end. */
export function secondsFor(sentences: string[], from = 0, rate = 1): number {
  let chars = 0;
  for (let i = Math.max(0, from); i < sentences.length; i++) chars += sentences[i].length + 1;
  return rated(chars / CHARS_PER_SECOND, rate);
}

/** Seconds left in the chapter and in the whole book, from a place in a book that is open. */
export function bookTimeLeft(chapters: { sentences: string[] }[], place: { chapter: number; sentence: number }, rate = 1): { chapter: number; book: number } {
  const chapter = secondsFor(chapters[place.chapter]?.sentences ?? [], place.sentence, rate);
  let book = chapter;
  for (let c = place.chapter + 1; c < chapters.length; c++) book += secondsFor(chapters[c].sentences, 0, rate);
  return { chapter, book };
}

/** The same from sentence counts only (the library): seconds left in the chapter and the book. */
export function sizesTimeLeft(sizes: number[] | undefined, place: { chapter: number; sentence: number }, rate = 1): { chapter: number; book: number } | null {
  if (!sizes?.length || place.chapter >= sizes.length) return null;
  const inChapter = Math.max(0, sizes[place.chapter] - place.sentence);
  const later = sizes.slice(place.chapter + 1).reduce((a, b) => a + b, 0);
  return { chapter: rated(inChapter * SECONDS_PER_SENTENCE, rate), book: rated((inChapter + later) * SECONDS_PER_SENTENCE, rate) };
}

/** "45 min", "9 h 40", "2 h", "under a minute". */
export function formatLeft(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m}` : `${h} h`;
}
