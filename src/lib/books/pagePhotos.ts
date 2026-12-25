"use client";

// Photos of printed pages to text for Books, on this device: tesseract.js (its engine and the English data
// come from jsDelivr on first use and the browser keeps them). The photos are never sent or stored.
import { attach, joinPages, stripPageFurniture, type PdfLine } from "./pdfText";

export type ReadWord = { text: string; confidence: number };
export type ReadLine = { text: string; bbox: { y0: number; y1: number }; words: ReadWord[] };
export type ReadPage = { confidence: number; blocks: { paragraphs: { lines: ReadLine[] }[] }[] | null };
/** How a photo is used: quarter turns clockwise, then the part to keep, as edges from 0 to 1 of the turned photo. */
export type Crop = { left: number; top: number; right: number; bottom: number };
export type View = { turn: number; crop: Crop };
export type Reader = { read(photo: Blob, view: View): Promise<ReadPage>; stop(): void };

export const WHOLE: Crop = { left: 0, top: 0, right: 1, bottom: 1 };
const MAX_SIDE = 3000; // px: enough for small print on a whole page, and within a phone's canvas limits
const PREVIEW_SIDE = 1600;
const HARD_BELOW = 70; // Tesseract's own certainty for a page, out of 100
const DOUBT_BELOW = 70; // and for a word

/** The part to keep after one more quarter turn clockwise. */
export const turnCrop = (c: Crop): Crop => ({ left: 1 - c.bottom, top: c.left, right: 1 - c.top, bottom: c.right });

/** The kept part of a photo, upright (its EXIF data, then `turn`) and no larger than `maxSide`. */
async function draw(photo: Blob, { turn, crop }: View, maxSide: number, filter = "none"): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(photo);
  const [w, h] = turn % 2 ? [image.height, image.width] : [image.width, image.height];
  const keptW = (crop.right - crop.left) * w;
  const keptH = (crop.bottom - crop.top) * h;
  const scale = Math.min(1, maxSide / Math.max(keptW, keptH));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(keptW * scale));
  canvas.height = Math.max(1, Math.round(keptH * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.filter = filter;
  ctx.scale(scale, scale);
  ctx.translate(w / 2 - crop.left * w, h / 2 - crop.top * h);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.drawImage(image, -image.width / 2, -image.height / 2);
  image.close();
  return canvas;
}

/** A small copy of the whole photo to show (a blob URL). Rejects when this browser can't open the photo. */
export async function previewOf(photo: Blob, turn: number): Promise<string> {
  const canvas = await draw(photo, { turn, crop: WHOLE }, PREVIEW_SIDE);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
  if (!blob) throw new Error("The photo couldn't be drawn.");
  return URL.createObjectURL(blob);
}

export async function openReader(): Promise<Reader> {
  const { createWorker, OEM } = (await import("tesseract.js")).default;
  // createWorker never settles when the language data can't be fetched; only errorHandler hears of it.
  const worker = await new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve, reject) => {
    createWorker("eng", OEM.LSTM_ONLY, { errorHandler: reject }).then(resolve, reject);
  });
  // Sauvola: black or white is decided from each spot's surroundings, so a shadow doesn't swallow the text.
  await worker.setParameters({ thresholding_method: "2" } as Parameters<typeof worker.setParameters>[0]);
  return {
    // Where the grey filter isn't supported, the engine does it.
    read: async (photo, view) => (await worker.recognize(await draw(photo, view, MAX_SIDE, "grayscale(1)"), { rotateAuto: true }, { blocks: true, text: false })).data,
    stop: () => void worker.terminate(),
  };
}

// A page's edge or a shadow is read as a lone "|" or "~" beside the text.
const tidy = (text: string) => text.replace(/(^|\s)[|¦~_\\]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();

type Line = PdfLine & { paragraph: number };

/** The paragraphs of each page, without page numbers and headers repeated over the pages. A page not read has none. */
export function pageTexts(pages: (ReadPage | null | undefined)[]): string[][] {
  const lines = pages.map((page) => {
    let paragraph = 0;
    return (page?.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) => {
        paragraph++;
        return p.lines
          .map((l): Line => ({ text: tidy(l.text), y: -l.bbox.y0, height: l.bbox.y1 - l.bbox.y0, paragraph }))
          .filter((l) => /[\p{L}\p{N}]/u.test(l.text)); // specks and rules
      })
    );
  });
  return stripPageFurniture(lines).map((page) => {
    const out: string[] = [];
    page.forEach((line, i) => {
      if (page[i - 1]?.paragraph === line.paragraph) out[out.length - 1] = attach(out[out.length - 1], line.text);
      else out.push(line.text);
    });
    return out;
  });
}

/** One text from the pages' texts (paragraphs apart by a blank line); a sentence runs on over a page break. */
export const joinTexts = (texts: string[]): string =>
  joinPages(texts.map((t) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean))).join("\n\n");

export const isHard = (page: ReadPage) => page.confidence < HARD_BELOW;

// A page's words in order, a word cut at a line's end made whole as attach() does in the text.
function wordsOf(page: ReadPage): ReadWord[] {
  const out: ReadWord[] = [];
  for (const { lines } of (page.blocks ?? []).flatMap((b) => b.paragraphs)) {
    lines.forEach((line, i) =>
      line.words.forEach(({ text, confidence }, j) => {
        const last = out[out.length - 1];
        const whole = i > 0 && j === 0 && last ? attach(last.text, text) : " ";
        if (whole.includes(" ")) out.push({ text, confidence });
        else out[out.length - 1] = { text: whole, confidence: Math.min(last.confidence, confidence) };
      })
    );
  }
  return out;
}

const LOOK_AHEAD = 40; // words: past a dropped header

/** The text in pieces, the words the reader wasn't sure of marked. Words are followed in order, so only the doubtful
 * "the" is marked, not every one; words you typed are never marked. */
export function markDoubts(text: string, page: ReadPage): { text: string; doubt: boolean }[] {
  const words = wordsOf(page);
  const pieces = text.split(/(\s+)/);
  const out: { text: string; doubt: boolean }[] = [];
  let at = 0;
  pieces.forEach((piece, i) => {
    let doubt = false;
    if (piece.trim()) {
      const next = pieces[i + 2];
      for (let j = at; j < Math.min(words.length, at + LOOK_AHEAD); j++) {
        // Skipping words needs the one after to match too, or a common word would jump ahead.
        if (words[j].text !== piece || (j > at && next && words[j + 1]?.text !== next)) continue;
        doubt = words[j].confidence < DOUBT_BELOW;
        at = j + 1;
        break;
      }
    }
    const last = out[out.length - 1];
    if (last && last.doubt === doubt) last.text += piece;
    else out.push({ text: piece, doubt });
  });
  return out;
}

/** Phones number their photos as they are taken, but a picker may hand them over in another order. */
export const inOrder = <F extends { name: string }>(photos: F[]): F[] => [...photos].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

export type Job = { id: number; photo: Blob; view: View };

/** Read photos one by one: `onStart` as each begins, `onRead` with its page, or null when it couldn't be read.
 * Stopping ends it at once. Rejects only when the reader can't start. */
export async function readPages(jobs: Job[], onStart: (id: number) => void, onRead: (id: number, page: ReadPage | null) => void, signal: AbortSignal, open = openReader): Promise<void> {
  // A stopped engine never answers, so stopping can't wait for it.
  const stopped = new Promise<"stopped">((resolve) => signal.addEventListener("abort", () => resolve("stopped"), { once: true }));
  const opening = open();
  opening.catch(() => {}); // when stopped first, nobody is left to hear it fail
  const reader = await Promise.race([opening, stopped]);
  if (reader === "stopped") return void opening.then((r) => r.stop(), () => {});
  try {
    for (const { id, photo, view } of jobs) {
      if (signal.aborted) return;
      onStart(id);
      const page = await Promise.race([reader.read(photo, view).catch(() => null), stopped]);
      if (page === "stopped") return;
      onRead(id, page);
    }
  } finally {
    reader.stop();
  }
}
