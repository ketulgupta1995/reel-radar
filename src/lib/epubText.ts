// The text of one EPUB content file as paragraphs and headings, without its note numbers (pure; no "use
// client"). Every bit of text is kept, in whatever element it sits, except scripts, styles, <nav> lists,
// page numbers, and notes: a note's number is dropped from the sentence and the note itself is offered
// with it instead (`notes`).
import { clean, linkTarget } from "./epubFile";

export type Block = {
  text: string;
  level: number; // 1-6 for a heading, 0 for a paragraph
  notes: { at: number; key: string }[]; // notes marked in the text: how far into it, and "file#id" of the note
};
export type FileText = { blocks: Block[]; ids: Map<string, number> }; // the block each id is in or before

const SKIP = new Set(["script", "style", "nav", "head", "template", "svg"]);
const BLOCK = new Set(
  "address article aside blockquote body caption center dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr html li main ol p pre section summary table tbody td tfoot th thead tr ul".split(" ")
);
const NOTE = ""; // stands for a dropped note number while a block is being read
const LINE = " "; // stands for <br>; two in a row end a paragraph

// "12", "[3]", "*", "iv", "a", or several: "1, 2".
const ONE = String.raw`[[({]*(?:\d{1,4}|[ivxlc]{1,6}|[a-z]|[*†‡§¶#]{1,4})[\])}.:]*`;
const NUMBER = new RegExp(`^${ONE}(?:[\\s,;–-]+${ONE})*$`, "i");
const NOTE_LINK = /(?:^|[^a-z])(?:fn|ftn|foot(?:note)?|endnote|note)s?[-_.:]?\d/i;
const NOTE_CLASS = /note|(?:^|[\s_-])fn/i;
const NOTE_BODY = /(?:^|\s)(?:doc-)?(?:footnote|endnote|rearnote)s?(?:\s|$)/;
const NOTE_BODY_CLASS = /(?:^|[\s_-])(?:footnote|endnote)(?:[\s_-]|$)/i; // older files, Project Gutenberg's among them
const NOTE_REF = /(?:^|\s)(?:doc-)?noteref(?:\s|$)/;
const PAGE = /(?:^|\s)(?:doc-)?pagebreak(?:\s|$)/;
const BACK = /^[↩↑←⏎^︎️\s]+$/;
// A raised number that isn't a link is a note only right after a word or punctuation: x², km² and
// verse numbers stay.
const AFTER_WORD = /(?:\p{L}{3}|[.,;:!?”’"'»])$/u;
const RAISED = /(?<=\p{L}{3}|[.,;:!?”’"'»])[⁰¹²³⁴-⁹]+/gu;

const typesOf = (el: Element) => `${el.getAttribute("epub:type") ?? ""} ${el.getAttribute("role") ?? ""}`;
const isElement = (n: Node): n is Element => n.nodeType === 1;
const isBlock = (n: Node | null): boolean => !!n && isElement(n) && BLOCK.has(n.localName);
const idOf = (el: Element) => el.getAttribute("id") ?? (el.localName === "a" ? el.getAttribute("name") : null);

// Nothing but an opening bracket comes before `el` in its paragraph: the number a note starts with, not a
// reference to one.
function opensBlock(el: Element): boolean {
  for (let n: Node = el; ; n = n.parentNode!) {
    for (let p = n.previousSibling; p; p = p.previousSibling) {
      if (isBlock(p)) return true;
      if (clean(p.textContent).replace(/[[(]/g, "")) return false;
    }
    if (!n.parentNode || isBlock(n.parentNode)) return true;
  }
}

function isNoteLink(a: Element): boolean {
  const href = a.getAttribute("href");
  const text = clean(a.textContent);
  if (!href || !NUMBER.test(text)) return false;
  if (NOTE_REF.test(typesOf(a))) return true;
  const hash = href.indexOf("#");
  if (hash < 0) return false;
  const looksRaised = !!a.closest("sup") || !!a.querySelector("sup") || text.startsWith("[") || /\[\s*$/.test(a.previousSibling?.textContent ?? "");
  return (looksRaised || NOTE_LINK.test(href.slice(hash + 1)) || NOTE_CLASS.test(a.getAttribute("class") ?? "")) && !opensBlock(a);
}

const keyOf = (path: string, a: Element) => {
  const to = linkTarget(path, a.getAttribute("href") ?? "");
  return `${to.path}#${to.id}`;
};

const bodyOf = (doc: Document): Element => doc.body ?? doc.documentElement;

/** The notes ("file#id") this file's note numbers lead to. */
export const noteTargets = (doc: Document, path: string): string[] =>
  Array.from(bodyOf(doc).querySelectorAll("a[href]"))
    .filter(isNoteLink)
    .map((a) => keyOf(path, a));

/** Reads a content file. `targets` are the notes the whole book refers to: only those are left out. */
export function readFile(doc: Document, path: string, targets: Set<string>): FileText {
  const blocks: Block[] = [];
  const ids = new Map<string, number>();
  let buf = "";
  let keys: string[] = [];

  const flush = (level: number) => {
    const raw = buf.replace(RAISED, "").replace(new RegExp(`[[(]\\s*(${NOTE}+)\\s*[\\])]`, "g"), "$1");
    const pending = keys;
    buf = "";
    keys = [];
    for (const part of raw.split(new RegExp(`${LINE}\\s*${LINE}`))) {
      const pieces = part.split(NOTE);
      const mine = pending.splice(0, pieces.length - 1);
      const text = clean(pieces.join(""));
      if (!text) continue;
      const notes = mine.map((key, i) => ({ key, at: clean(pieces.slice(0, i + 1).join("")).length }));
      blocks.push({ text, level, notes });
    }
  };
  const dropNumber = (a: Element) => {
    buf += NOTE;
    keys.push(keyOf(path, a));
  };
  // Left out only when something in the text leads to it; a class alone must also hold just that one note.
  const isNote = (el: Element) => {
    const typed = NOTE_BODY.test(typesOf(el));
    if (!typed && !NOTE_BODY_CLASS.test(el.getAttribute("class") ?? "")) return false;
    const found = [el, ...Array.from(el.querySelectorAll("[id],a[name]"))].filter((e) => targets.has(`${path}#${idOf(e)}`)).length;
    return typed ? found > 0 : found === 1;
  };

  const walk = (el: Element, level: number) => {
    const name = el.localName;
    if (SKIP.has(name) || el.hasAttribute("hidden")) return;
    const block = BLOCK.has(name);
    if (block) flush(level);
    const id = idOf(el);
    if (id && !ids.has(id)) ids.set(id, blocks.length);
    if (PAGE.test(typesOf(el)) || isNote(el)) return;
    if (name === "br") return void (buf += LINE);
    if (name === "a") {
      if (isNoteLink(el)) return dropNumber(el);
      if (BACK.test(el.textContent ?? "") && el.textContent?.trim()) return; // "back to the text"
    }
    if (name === "sup") {
      const text = clean(el.textContent);
      const links = Array.from(el.querySelectorAll("a[href]")).filter(isNoteLink);
      if (links.length && NUMBER.test(text)) return links.forEach(dropNumber);
      if (!el.querySelector("a") && /^(?:[\d,\s]{1,7}|[*†‡§]{1,4})$/.test(text) && AFTER_WORD.test(buf)) return;
    }
    const inner = /^h[1-6]$/.test(name) ? Number(name[1]) : level;
    for (const n of Array.from(el.childNodes)) {
      if (isElement(n)) walk(n, inner);
      else if (n.nodeType === 3 || n.nodeType === 4) buf += (n.nodeValue ?? "").split(NOTE).join("");
    }
    if (block) flush(inner);
  };
  walk(bodyOf(doc), 0);
  flush(0);
  return { blocks, ids };
}

const MAX_NOTE = 2000;

/** The text of the note with this id, without its own number and "back" link; "" when there is none. */
export function noteText(doc: Document, id: string): string {
  const target = Array.from(bodyOf(doc).querySelectorAll("[id],a[name]")).find((el) => idOf(el) === id);
  if (!target) return "";
  let note: Element | null = null;
  for (let el: Element | null = target; el && !note; el = el.parentElement) if (/(?:^|\s)(?:doc-)?(?:footnote|endnote|rearnote)(?:\s|$)/.test(typesOf(el)) || (isBlock(el) && NOTE_BODY_CLASS.test(el.getAttribute("class") ?? ""))) note = el;
  note ??= target.closest("li,p,dd,td,aside,blockquote") ?? (clean(target.textContent) ? target : target.nextElementSibling);
  if (!note) return "";
  const copy = note.cloneNode(true) as Element;
  copy.querySelectorAll("a").forEach((a) => BACK.test(a.textContent ?? "") && a.remove());
  copy.querySelectorAll("p,li,div,br").forEach((el) => el.before(" "));
  return clean(copy.textContent)
    .replace(/^[[(]?(?:\d{1,4}|[*†‡§]{1,4})[\])]?[.:]?\s+/, "")
    .slice(0, MAX_NOTE);
}
