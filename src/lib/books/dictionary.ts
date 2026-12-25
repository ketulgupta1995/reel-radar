// Word meanings for the book page, from the Free Dictionary API (dictionaryapi.dev: free, no key, allows
// cross-origin requests, so it is asked straight from the browser and costs no Vercel usage). English only.

export type Sense = { part: string; meaning: string };
export type Definition = { word: string; phonetic?: string; senses: Sense[] };

const API = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const MAX_SENSES = 4;
const PER_PART = 2;
const TIMEOUT_MS = 8000;

type Reply = { word?: string; phonetic?: string; meanings?: { partOfSpeech?: string; definitions?: { definition?: string }[] }[] }[];

/** The words of a sentence worth looking up: letters (with ' and -), once each, as written. */
export function wordsOf(sentence: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of sentence.match(/[\p{L}][\p{L}'’-]*[\p{L}]|[\p{L}]{2,}/gu) ?? []) {
    const key = w.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(w);
    }
  }
  return out;
}

/** A short reading of the API's reply: up to two meanings per part of speech, four in all. */
export function readDefinition(word: string, reply: Reply): Definition | null {
  const senses: Sense[] = [];
  for (const entry of Array.isArray(reply) ? reply : []) {
    for (const m of entry.meanings ?? []) {
      for (const d of (m.definitions ?? []).slice(0, PER_PART)) {
        if (d.definition && senses.length < MAX_SENSES) senses.push({ part: m.partOfSpeech ?? "", meaning: d.definition });
      }
    }
  }
  if (!senses.length) return null;
  const first = Array.isArray(reply) ? reply[0] : undefined;
  return { word: first?.word || word, ...(first?.phonetic && { phonetic: first.phonetic }), senses };
}

/** Look a word up. Null when the dictionary doesn't know it; throws when it can't be reached. */
export async function lookUpWord(word: string): Promise<Definition | null> {
  const clean = word.toLowerCase().replace(/[’']s$/, "").replace(/’/g, "'");
  let res: Response;
  try {
    res = await fetch(API + encodeURIComponent(clean), { signal: AbortSignal.timeout?.(TIMEOUT_MS) });
  } catch {
    throw new Error("The dictionary couldn't be reached. Check your connection.");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("The dictionary couldn't be reached. Try again later.");
  return readDefinition(clean, await res.json().catch(() => []));
}
