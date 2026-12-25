// A chapter's sentences grouped back into its paragraphs and headings (pure; no "use client").
import type { Chapter } from "./epub";

export type Paragraph = { from: number; to: number; heading: boolean }; // sentences from..to-1

export function paragraphsOf(chapter: Chapter | undefined): Paragraph[] {
  if (!chapter?.sentences.length) return [];
  const starts = chapter.paragraphs?.length ? chapter.paragraphs : [0];
  const headings = new Set(chapter.headings);
  return starts.map((from, i) => ({ from, to: starts[i + 1] ?? chapter.sentences.length, heading: headings.has(from) }));
}

export const PARAGRAPH_PAUSE_MS = 350;
export const HEADING_PAUSE_MS = 700;

/** The silence the voice leaves after each sentence: a breath between paragraphs, longer after a heading. */
export function pausesOf(chapter: Chapter | undefined): number[] {
  const out = new Array<number>(chapter?.sentences.length ?? 0).fill(0);
  if (!chapter?.paragraphs) return out;
  for (const { to, heading } of paragraphsOf(chapter)) out[to - 1] = heading ? HEADING_PAUSE_MS : PARAGRAPH_PAUSE_MS;
  return out;
}
