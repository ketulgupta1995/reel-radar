// How far through a book a place is (pure). `sizes` is the number of sentences in each chapter.

export type Progress = { chapter: number; chapters: number; percent: number | null };

export function bookProgress(sizes: number[] | undefined, place: { chapter: number; sentence: number }): Progress {
  const chapters = sizes?.length ?? 0;
  const total = sizes?.reduce((a, b) => a + b, 0) ?? 0;
  if (!sizes || !total) return { chapter: place.chapter + 1, chapters, percent: null };
  const chapter = Math.min(place.chapter, chapters - 1);
  const before = sizes.slice(0, chapter).reduce((a, b) => a + b, 0);
  const read = before + Math.min(place.sentence, sizes[chapter]);
  return { chapter: chapter + 1, chapters, percent: Math.min(100, Math.floor((read / total) * 100)) };
}

// "Chapter 7 of 22 · 32%", or less when the book's size isn't known yet.
export function progressLabel(p: Progress): string {
  const chapter = p.chapters ? `Chapter ${p.chapter} of ${p.chapters}` : `Chapter ${p.chapter}`;
  return p.percent === null ? chapter : `${chapter} · ${p.percent}%`;
}
