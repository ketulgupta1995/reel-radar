// Finds a place from one numbering of a book's sentences in another (pure; no "use client").
export type FoundPlace = { chapter: number; sentence: number; exact: boolean }; // exact: the sentence itself was found

const NEAR = 4; // sentences on each side compared, to tell apart sentences that are repeated in a book
const SEARCH = 200; // how far to look for a neighbour, when the sentence itself is gone
const MIN_PART = 8; // letters; a shorter piece of a sentence says nothing

// Letters only, so a dropped note number or a space makes no difference.
const keyOf = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "") || s.trim();

export function placeMover(from: string[][], to: string[][]): (place: { chapter: number; sentence: number }) => FoundPlace {
  const oldKeys = from.flat().map(keyOf);
  const newKeys = to.flat().map(keyOf);
  const where = new Map<string, number[]>();
  newKeys.forEach((k, i) => {
    const at = where.get(k);
    if (at) at.push(i);
    else where.set(k, [i]);
  });
  const placeAt = (index: number, exact: boolean): FoundPlace => {
    let left = Math.max(0, Math.min(newKeys.length - 1, index));
    let chapter = 0;
    while (chapter < to.length - 1 && left >= to[chapter].length) left -= to[chapter++].length;
    return { chapter, sentence: left, exact };
  };
  const expected = (g: number) => (g / Math.max(1, oldKeys.length)) * newKeys.length;
  // Of the candidates, the one whose neighbours match best, then the nearest.
  const best = (g: number, candidates: number[]): number | undefined => {
    let found: number | undefined;
    let top = -1;
    for (const h of candidates) {
      let score = 0;
      for (let k = -NEAR; k <= NEAR; k++) if (k && oldKeys[g + k] !== undefined && oldKeys[g + k] === newKeys[h + k]) score++;
      if (score > top || (score === top && Math.abs(h - expected(g)) < Math.abs(found! - expected(g)))) [found, top] = [h, score];
    }
    return found;
  };
  const same = (g: number) => best(g, where.get(oldKeys[g]) ?? []);
  // The sentence is cut differently now: it starts with a new one, or is part of one.
  const part = (g: number) => {
    const key = oldKeys[g];
    if (key.length < MIN_PART) return undefined;
    const candidates: number[] = [];
    newKeys.forEach((k, i) => {
      if ((k.length >= MIN_PART && key.startsWith(k)) || k.includes(key)) candidates.push(i);
    });
    return best(g, candidates);
  };

  return ({ chapter, sentence }) => {
    if (!oldKeys.length || !from[chapter]) return placeAt(0, false);
    const g = from.slice(0, chapter).reduce((n, c) => n + c.length, 0) + Math.min(sentence, from[chapter].length - 1);
    const found = same(g) ?? part(g);
    if (found !== undefined) return placeAt(found, true);
    // The sentence is gone (a note, say): the nearest one before it that is still there, else after it.
    for (let k = 1; k <= SEARCH; k++) {
      const before = g - k >= 0 ? same(g - k) : undefined;
      if (before !== undefined) return placeAt(before, false);
      const after = g + k < oldKeys.length ? same(g + k) : undefined;
      if (after !== undefined) return placeAt(after, false);
    }
    return placeAt(Math.round(expected(g)), false);
  };
}
