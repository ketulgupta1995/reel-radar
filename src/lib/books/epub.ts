// Reads an EPUB in the browser into chapters of sentences (pure apart from DOMParser; no "use client").
// The file's own contents list names the chapters (epubContents.ts); epubText.ts finds the paragraphs,
// headings and notes in each content file.
//
// A saved place is a chapter and sentence number, so a change to which text is read, or to where chapters
// start, moves every saved place and mark. If one is needed, places must be moved with it, as books.ts
// updatePlaces does for the numbering used before 2026-12-22 (epubOld.ts).
import { contentsOf } from "./epubContents";
import { EpubError, PICTURE_TYPES, clean, openPackage, parseHtml, resolve, tags, xml } from "./epubFile";
import { Block, FilePicture, noteTargets, noteText, readFile } from "./epubText";
import { splitSentences } from "./sentences";

export { EpubError } from "./epubFile";

export type Picture = {
  path: string; // inside the EPUB; bookPictures() reads it
  alt: string; // the book's own description, often ""
  before: number; // the paragraph it comes before; the number of paragraphs = after the last
  size?: { width: number; height: number }; // in ems, when the book sizes it to the text
  inline?: boolean; // it sat among a paragraph's words
};
export type Chapter = {
  title: string;
  sentences: string[];
  paragraphs?: number[]; // the first sentence of each paragraph or heading; absent = one paragraph
  headings?: number[]; // those of them that are headings
  notes?: Record<number, string[]>; // the notes marked in a sentence, whose numbers are not read aloud
  pictures?: Picture[]; // in reading order; never read aloud
};
export type ParsedBook = {
  title: string;
  author: string;
  chapters: Chapter[];
  start?: number; // the chapter a new book opens at, past its title and copyright pages; absent = the first
  warning?: string; // shown with the book, not an error
};

const OPENING = "Opening pages";
const MAX_OPENING = 60; // sentences; more unlisted text than this before the first chapter is not just a title page
const MAX_REPEATS = 5; // a picture used more often than this is an ornament or an icon
const MAX_TITLE_PAGE = 5; // sentences in a chapter that is only a title or dedication
const FRONT = /^(?:cover(?: page| image)?|(?:half[- ]?)?title(?:[- ]?page)?|copyright.*|imprint|colophon|(?:table of )?contents|(?:also|other books|books) by .*|opening pages)$/i;

function toChapter(title: string, blocks: Block[], noteOf: (key: string) => string, pictures: Picture[]): Chapter {
  const out = { title, sentences: [] as string[], paragraphs: [] as number[], headings: [] as number[] };
  const notes: Record<number, string[]> = {};
  for (const block of blocks) {
    const first = out.sentences.length;
    const sentences = splitSentences(block.text);
    out.paragraphs.push(first);
    if (block.level) out.headings.push(first);
    out.sentences.push(...sentences);
    // A note belongs to the last sentence that starts before its number.
    let from = 0;
    const starts = sentences.map((s) => {
      const at = block.text.indexOf(s, from);
      from = at + s.length;
      return at;
    });
    for (const { at, key } of block.notes) {
      const text = noteOf(key);
      if (!text) continue;
      const i = first + Math.max(0, starts.filter((s) => s < at).length - 1);
      (notes[i] ??= []).push(text);
    }
  }
  return { ...out, ...(Object.keys(notes).length && { notes }), ...(pictures.length && { pictures }) };
}

export async function parseEpub(bytes: ArrayBuffer | Uint8Array): Promise<ParsedBook> {
  const pkg = await openPackage(bytes);
  const docs = new Map<string, Document>();
  for (const path of pkg.spine) {
    const html = docs.has(path) ? undefined : await pkg.read(path);
    if (html) docs.set(path, parseHtml(html));
  }
  const targets = new Set([...docs].flatMap(([path, doc]) => noteTargets(doc, path)));
  const texts = new Map<string, string>();
  const noteOf = (key: string) => {
    let text = texts.get(key);
    if (text === undefined) {
      const hash = key.indexOf("#");
      const doc = docs.get(key.slice(0, hash));
      texts.set(key, (text = doc ? noteText(doc, key.slice(hash + 1)) : ""));
    }
    return text;
  };

  // The whole book as one list of blocks, and where each file starts in it.
  const blocks: Block[] = [];
  const pictures: FilePicture[] = [];
  const files = [...docs].map(([path, doc]): FileBlocks => {
    const { blocks: own, ids, pictures: shown, picturesBefore } = readFile(doc, path, targets);
    const from = blocks.length;
    const picture = pictures.length;
    for (const b of own) blocks.push(b);
    for (const p of shown) pictures.push({ ...p, at: p.at + from });
    return { path, ids, from, to: blocks.length, picture, picturesBefore };
  });
  if (!blocks.length) throw new EpubError("invalid", "No readable text was found in that EPUB.");

  const uses = new Map<string, number>();
  for (const { path } of pictures) uses.set(path, (uses.get(path) ?? 0) + 1);
  const showable = (p: FilePicture) => uses.get(p.path)! <= MAX_REPEATS && pkg.pictureType(p.path) !== null;

  const chapters: Chapter[] = [];
  let starts = chapterStarts(blocks, files, pictures, await contentsOf(pkg));
  if (starts && starts[0].at > 0) starts.unshift({ title: OPENING, at: 0, picture: 0 });
  // No contents list: each file is a chapter, named by its first heading.
  starts ??= files
    .filter(({ from, to }) => from < to)
    .map(({ from, to, picture }, i) => ({ title: blocks.slice(from, to).find((b) => b.level > 0 && b.level <= 3)?.text || `Section ${i + 1}`, at: from, picture }));
  starts.forEach(({ title, at, picture }, i) => {
    const next = starts[i + 1];
    const own = blocks.slice(at, next?.at);
    const shown = pictures
      .slice(i ? picture : 0, next?.picture)
      .filter(showable)
      .map(({ path, alt, inline, size, at: before }) => ({ path, alt, before: Math.min(Math.max(before - at, 0), own.length), ...(size && { size }), ...(inline && { inline }) }));
    chapters.push(toChapter(title, own, noteOf, shown));
  });

  // The title page, copyright page and the like that a book opens with are one chapter, and a new book
  // starts after them.
  const bookTitle = clean(tags(pkg.opf, "title")[0]?.textContent) || "Untitled";
  const isFront = ({ title, sentences }: Chapter) =>
    title === OPENING ? sentences.length <= MAX_OPENING : FRONT.test(title) || (sentences.length <= MAX_TITLE_PAGE && bookTitle.toLowerCase().startsWith(title.toLowerCase().replace(/[;:,.]+$/, "")));
  let front = 0;
  for (let i = 0; i < chapters.length - 1; i++) {
    if (isFront(chapters[i])) front = i + 1;
    else if (chapters[i].sentences.length > MAX_TITLE_PAGE) break; // a subtitle or dedication may sit between them
  }
  if (front > 1) chapters.splice(0, front, joined(OPENING, chapters.slice(0, front)));

  return {
    title: bookTitle,
    author: clean(tags(pkg.opf, "creator")[0]?.textContent) || "Unknown author",
    chapters,
    ...(front && { start: 1 }),
  };
}

function joined(title: string, parts: Chapter[]): Chapter {
  const out = { title, sentences: [] as string[], paragraphs: [] as number[], headings: [] as number[], notes: {} as Record<number, string[]>, pictures: [] as Picture[] };
  for (const c of parts) {
    const by = out.sentences.length;
    out.pictures.push(...(c.pictures ?? []).map((p) => ({ ...p, before: p.before + out.paragraphs.length })));
    out.sentences.push(...c.sentences);
    out.paragraphs.push(...(c.paragraphs ?? [0]).map((i) => i + by));
    out.headings.push(...(c.headings ?? []).map((i) => i + by));
    for (const [i, notes] of Object.entries(c.notes ?? {})) out.notes[Number(i) + by] = notes;
  }
  const { notes, pictures, ...rest } = out;
  return { ...rest, ...(Object.keys(notes).length && { notes }), ...(pictures.length && { pictures }) };
}

/** Reads an EPUB's pictures (`Picture.path`); one that is missing, too big or not a picture is null. */
export async function epubPictures(bytes: ArrayBuffer | Uint8Array): Promise<(path: string) => Promise<Blob | null>> {
  return (await openPackage(bytes)).picture;
}

type FileBlocks = {
  path: string;
  ids: Map<string, number>;
  from: number;
  to: number;
  picture: number; // the book's pictures before this file
  picturesBefore: Map<string, number>; // and, in this file, before each id
};
type Start = { title: string; at: number; picture: number }; // the first block and the first picture

// Where the contents list's chapters start, in reading order; null when it names fewer than two places.
// A file the list leaves out carries on the chapter before it, unless it opens with a main heading.
// A picture between two chapters ends the first, unless it is in the second's heading, after the place the
// list names, or in the second's file.
function chapterStarts(blocks: Block[], files: FileBlocks[], pictures: FilePicture[], entries: { title: string; path: string; id: string }[]): Start[] | null {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const found = entries.flatMap(({ title, path, id }) => {
    const file = byPath.get(path);
    if (!file) return [];
    const at = id ? file.ids.get(id) : 0;
    return [{ title, file, at: file.from + (at ?? 0), picture: file.picture + (file.picturesBefore.get(id) ?? 0), known: at !== undefined }];
  });
  const named = new Set(found.map((e) => e.at));
  const starts = new Map<number, { title: string; picture: number }>();
  for (const { title, file, at: target, picture, known } of found) {
    let at = target;
    // An id placed after the chapter's heading: the heading belongs to the chapter too.
    while (at > file.from && blocks[at - 1].level && !named.has(at - 1)) at--;
    const inside = pictures.findIndex((p) => p.at > at || (p.at === at && p.lead));
    const other = starts.get(at);
    const from = Math.min(picture, inside < 0 ? pictures.length : inside, other?.picture ?? Infinity);
    starts.set(at, { title: known || !other ? title : other.title, picture: from }); // of two at one place, the later (inner) one names it
  }
  if (starts.size < 2) return null;
  const first = Math.min(...starts.keys());
  for (const { from, to, picture } of files) {
    const level = blocks[from]?.level;
    if (from > first && from < to && !starts.has(from) && level && level <= 2) starts.set(from, { title: blocks[from].text, picture });
  }
  // A start past the last block (a listed file with only a picture at the end) has nothing to read.
  return [...starts].map(([at, s]) => ({ ...s, at })).filter((s) => s.at < blocks.length).sort((a, b) => a.at - b.at);
}

export const MAX_COVER_BYTES = 2_000_000;

/** The EPUB's cover image (never an SVG: the file is untrusted; EPUB 3 `cover-image`, else EPUB 2 `<meta name="cover">`), or null. */
export async function epubCover(bytes: ArrayBuffer | Uint8Array): Promise<Blob | null> {
  try {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(bytes);
    const container = await zip.file("META-INF/container.xml")?.async("string");
    const opfPath = container && tags(xml(container), "rootfile")[0]?.getAttribute("full-path");
    const opfText = opfPath && (await zip.file(opfPath)?.async("string"));
    if (!opfPath || !opfText) return null;
    const opf = xml(opfText);
    const items = tags(opf, "item");
    const metaId = tags(opf, "meta").find((m) => m.getAttribute("name") === "cover")?.getAttribute("content");
    const item = items.find((i) => (i.getAttribute("properties") ?? "").split(/\s+/).includes("cover-image")) ?? items.find((i) => i.getAttribute("id") === metaId);
    const type = item?.getAttribute("media-type") ?? "";
    const href = item?.getAttribute("href");
    const file = href && PICTURE_TYPES.includes(type) ? zip.file(resolve(opfPath, href)) : null;
    if (!file) return null;
    const data = await file.async("uint8array");
    return data.byteLength && data.byteLength <= MAX_COVER_BYTES ? new Blob([data as BlobPart], { type }) : null;
  } catch {
    return null;
  }
}
