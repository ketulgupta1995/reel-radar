// The sentences of an EPUB as they were numbered before 2026-12-22 (one chapter per file, the innermost
// blocks only, note numbers left in). Places and marks saved then point into this numbering, so it is read
// once more to find where they are now (books.ts updatePlaces, bookPlaces.ts). Don't improve it: a change
// here would misplace them.
import { clean, openPackage, parseHtml } from "./epubFile";
import { splitSentences } from "./sentences";

const BLOCKS = "p,h1,h2,h3,h4,h5,h6,li,blockquote,dt,dd,pre,figcaption,td,th";

export async function oldEpubSentences(bytes: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const { spine, read } = await openPackage(bytes);
  const chapters: string[][] = [];
  for (const path of spine) {
    const html = await read(path);
    if (!html) continue;
    const doc = parseHtml(html);
    doc.querySelectorAll("script,style,nav").forEach((el) => el.remove());
    const body = doc.body ?? doc.documentElement;
    const blocks = Array.from(body.querySelectorAll(BLOCKS)).filter((el) => !el.querySelector(BLOCKS));
    const sentences = blocks.map((el) => clean(el.textContent)).filter(Boolean).flatMap(splitSentences);
    if (sentences.length) chapters.push(sentences);
  }
  return chapters;
}
