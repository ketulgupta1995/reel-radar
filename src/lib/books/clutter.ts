// What the voice leaves out of a sentence: web links, note numbers such as [12] and author-year
// citations such as (Smith, 2019). Only the spoken text changes; the screen keeps the book's (pure).

const LINK = /\s*(?:\bhttps?:\/\/|(?<![\w@.])www\.|\bdoi:\s*10\.)[^\s<>]+/gi;
const LINK_END = /[.,;:!?"'”’)\]}…]+$/; // the sentence's own punctuation after a link
// [12], [1, 3], [4–6], [note 2], [citation needed]. Three digits at most, so a year in brackets stays.
const NUMBERS = /\s*\[(?:(?:note\s+)?\d{1,3}(?:\s*[,;–-]\s*\d{1,3})*|citation needed)\]/gi;
const PARENS = /\s*\(([^()]{4,200})\)/g;
const NAME = String.raw`(?:(?:van|von|de|der|den|la|le|di|da)\s+)*\p{Lu}[\p{L}’'.-]*(?:\s+\p{Lu}[\p{L}’'.-]*){0,2}`;
const YEAR = String.raw`(?:\d{4}[a-z]?|n\.d\.)`;
// One source: names, then a comma (or "et al.") and a year, perhaps with pages.
const SOURCE = new RegExp(
  String.raw`^(?:(?:see also|see|e\.g\.|cf\.),?\s+)?${NAME}(?:(?:,\s*|\s+(?:and|&)\s+|,\s*(?:and|&)\s+)${NAME})*(?:\s+et al\.?,?|,)\s+${YEAR}(?:,\s*${YEAR})*(?:(?:,\s*|:\s*)(?:pp?\.\s*)?\d+(?:\s*[–-]\s*\d+)?)?$`,
  "u"
);
const MONTH = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December),/;
const isCitation = (inside: string) => !MONTH.test(inside) && inside.split(";").every((s) => SOURCE.test(s.trim()));

const WORD = /[\p{L}\p{N}]/u;

/** `text` without its links and citations; "" when nothing else was in it. */
export function withoutClutter(text: string): string {
  const out = text
    .replace(LINK, (m) => m.match(LINK_END)?.[0] ?? "")
    .replace(NUMBERS, "")
    .replace(PARENS, (m, inside: string) => (isCitation(inside) ? "" : m))
    .replace(/\s*(?:\(\s*\)|<\s*>)/g, ""); // brackets left empty by a link
  if (out === text) return text;
  return WORD.test(out) ? out.trim() : "";
}
