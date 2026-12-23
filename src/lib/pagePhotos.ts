"use client";

// Photos of printed pages to text for Books, on this device: tesseract.js (its engine and the English data
// come from jsDelivr on first use and the browser keeps them). The photos are never sent or stored.
import { attach, joinPages, stripPageFurniture, type PdfLine } from "./pdfText";

export type ReadLine = { text: string; confidence: number; bbox: { y0: number; y1: number } };
export type ReadPage = { confidence: number; blocks: { paragraphs: { lines: ReadLine[] }[] }[] | null };
export type Reader = { read(photo: Blob): Promise<ReadPage>; stop(): void };
/** `hard`: photos (from 1) that read badly or had no text; `failed`: ones that couldn't be opened. */
export type PhotoText = { paragraphs: string[]; read: number; hard: number[]; failed: number[] };

const MAX_SIDE = 3000; // px: enough for small print on a whole page, and within a phone's canvas limits
const HARD_BELOW = 70; // Tesseract's own certainty for a page, out of 100

/** The photo upright (as its EXIF data says), no larger than needed, in grey. */
async function prepare(photo: Blob): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(photo);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "grayscale(1)"; // ignored where it isn't supported; the engine then does it
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas;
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
    read: async (photo) => (await worker.recognize(await prepare(photo), { rotateAuto: true }, { blocks: true, text: false })).data,
    stop: () => void worker.terminate(),
  };
}

// A page's edge or a shadow is read as a lone "|" or "~" beside the text.
const tidy = (text: string) => text.replace(/(^|\s)[|¦~_\\]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();

type Line = PdfLine & { paragraph: number };

/** Paragraphs from pages in reading order, without page numbers and repeated headers. */
export function pageParagraphs(pages: ReadPage[]): string[] {
  const lines = pages.map((page) => {
    let paragraph = 0;
    return (page.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) => {
        paragraph++;
        return p.lines
          .map((l): Line => ({ text: tidy(l.text), y: -l.bbox.y0, height: l.bbox.y1 - l.bbox.y0, paragraph }))
          .filter((l) => /[\p{L}\p{N}]/u.test(l.text)); // specks and rules
      })
    );
  });
  return joinPages(
    stripPageFurniture(lines).map((page) => {
      const out: string[] = [];
      page.forEach((line, i) => {
        if (page[i - 1]?.paragraph === line.paragraph) out[out.length - 1] = attach(out[out.length - 1], line.text);
        else out.push(line.text);
      });
      return out;
    })
  );
}

/** Phones number their photos as they are taken, but a picker may hand them over in another order. */
export const inOrder = <F extends { name: string }>(photos: F[]): F[] => [...photos].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));

/** Read the photos one by one. On stop, the pages read so far are given back. Rejects only when the reader can't start. */
export async function readPhotos(photos: Blob[], onPage: (page: number) => void, signal: AbortSignal, open = openReader): Promise<PhotoText> {
  const pages: ReadPage[] = [];
  const hard: number[] = [];
  const failed: number[] = [];
  const stopped = new Promise<"stopped">((resolve) => signal.addEventListener("abort", () => resolve("stopped"), { once: true }));
  const opening = open();
  opening.catch(() => {}); // when stopped first, nobody is left to hear it fail
  const reader = await Promise.race([opening, stopped]);
  if (reader === "stopped") void opening.then((r) => r.stop(), () => {});
  else {
    try {
      for (let i = 0; i < photos.length && !signal.aborted; i++) {
        onPage(i + 1);
        try {
          // A stopped engine never answers, so stopping can't wait for it.
          const page = await Promise.race([reader.read(photos[i]), stopped]);
          if (page === "stopped") break;
          pages.push(page);
          if (page.confidence < HARD_BELOW || !pageParagraphs([page]).length) hard.push(i + 1);
        } catch {
          failed.push(i + 1);
        }
      }
    } finally {
      reader.stop();
    }
  }
  return { paragraphs: pageParagraphs(pages), read: pages.length, hard, failed };
}

/** The text box's contents with new pages after them. `carryOn`: the text there came from photos too, so a sentence may run on. */
export function withPages(text: string, paragraphs: string[], carryOn: boolean): string {
  const before = text.trim() ? text.trim().split(/\n\s*\n/) : [];
  return (carryOn ? joinPages([before, paragraphs]) : [...before, ...paragraphs]).join("\n\n");
}

const list = (pages: number[]) => (pages.length === 1 ? `Page ${pages[0]}` : `Pages ${pages.slice(0, -1).join(", ")} and ${pages[pages.length - 1]}`);

/** What to say once reading ends. */
export function photosNote({ paragraphs, read, hard, failed }: PhotoText, total: number): string {
  const parts = [];
  if (paragraphs.length) parts.push(`Read ${read} of ${total} ${total === 1 ? "page" : "pages"}. Check the text, then tap Add text.`);
  else parts.push("No text was read.");
  if (hard.length) parts.push(`${list(hard)} ${hard.length === 1 ? "was" : "were"} hard to read: check closely, or retake in better light.`);
  if (failed.length) parts.push(`${list(failed)} couldn't be read. Try JPEG or PNG photos.`);
  return parts.join(" ");
}
