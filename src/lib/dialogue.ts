// Splits sentences into narration and quoted speech, so the player can read speech in a second voice
// (pure; no "use client"). Quotes are “curly” or "straight" double quotes, or ‘single’ quotes (common in
// British books). A ’ inside a word (don’t) or after an s (the boys’ books, when no single quote is
// open) is an apostrophe, not a quote. A speech that runs over several sentences stays open into the
// next sentence; a stray quote that never closes stops counting after QUIET_LIMIT sentences without one.

export type Quote = "double" | "single" | null;
export type Part = { text: string; quoted: boolean };

const QUIET_LIMIT = 4;
const LETTER = /[\p{L}\p{N}]/u;
const QUOTE_CHARS = /[“”"‘’]/;

// A ‘ opens a quote at the start or after a space or opening punctuation; anywhere else it's odd text.
const opensSingle = (prev: string) => prev === "" || /[\s([{—–-]/.test(prev);
// A ’ closes a single quote unless a letter follows it (don’t, o’clock).
const closesSingle = (next: string) => !LETTER.test(next);

export function splitDialogue(text: string, open: Quote = null): { parts: Part[]; end: Quote } {
  const raw: Part[] = [];
  let quote = open;
  let buf = "";
  const flush = () => {
    raw.push({ text: buf, quoted: quote !== null });
    buf = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const prev = text[i - 1] ?? "";
    const next = text[i + 1] ?? "";
    if (c === "“" && quote === null) {
      flush();
      quote = "double";
    } else if ((c === "”" || c === '"') && quote === "double") {
      flush();
      quote = null;
    } else if (c === '"' && quote === null) {
      flush();
      quote = "double";
    } else if (c === "‘" && quote === null && opensSingle(prev)) {
      flush();
      quote = "single";
    } else if (c === "’" && quote === "single" && closesSingle(next)) {
      flush();
      quote = null;
    } else if (c === "“" || c === "”" || (c === "‘" && quote !== null) || (c === "’" && quote === "double" && closesSingle(next))) {
      // A stray mark, or a ‘quote’ inside speech: not spoken, and it changes nothing.
    } else {
      buf += c;
    }
  }
  flush();
  // Speak only pieces with words; punctuation left between quotes (", " or ".") is dropped.
  const parts = raw.map((p) => ({ ...p, text: p.text.trim() })).filter((p) => LETTER.test(p.text));
  return { parts, end: quote };
}

// Whether each sentence of a chapter starts inside a quote, carried on from the sentences before it.
export function quoteStarts(sentences: string[]): Quote[] {
  const starts: Quote[] = [];
  let open: Quote = null;
  let quiet = 0;
  for (const s of sentences) {
    starts.push(open);
    const hasQuote = QUOTE_CHARS.test(s);
    open = splitDialogue(s, open).end;
    quiet = hasQuote ? 0 : quiet + 1;
    if (open && quiet >= QUIET_LIMIT) open = null;
  }
  return starts;
}
