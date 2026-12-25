import { afterEach, describe, expect, it, vi } from "vitest";
import { lookUpWord, readDefinition, wordsOf } from "./dictionary";

afterEach(() => vi.unstubAllGlobals());

describe("dictionary", () => {
  it("picks the words of a sentence once each", () => {
    expect(wordsOf("“It’s the clock,” said Mr. Rao — the well-kept clock, a 1920s one.")).toEqual(["It’s", "the", "clock", "said", "Mr", "Rao", "well-kept", "one"]);
    expect(wordsOf("1, 2, 3!")).toEqual([]);
  });

  it("keeps up to two meanings per part of speech and four in all", () => {
    const defs = (n: number) => Array.from({ length: n }, (_, i) => ({ definition: `d${i}` }));
    const found = readDefinition("run", [
      { word: "run", phonetic: "/rʌn/", meanings: [{ partOfSpeech: "verb", definitions: defs(5) }, { partOfSpeech: "noun", definitions: defs(3) }] },
      { meanings: [{ partOfSpeech: "adjective", definitions: defs(2) }] },
    ]);
    expect(found).toEqual({ word: "run", phonetic: "/rʌn/", senses: [{ part: "verb", meaning: "d0" }, { part: "verb", meaning: "d1" }, { part: "noun", meaning: "d0" }, { part: "noun", meaning: "d1" }] });
    expect(readDefinition("x", [])).toBeNull();
    expect(readDefinition("x", "nope" as never)).toBeNull();
    expect(readDefinition("x", [{ meanings: [{ definitions: [{ definition: "y" }] }] }])).toEqual({ word: "x", senses: [{ part: "", meaning: "y" }] });
  });

  it("asks the Free Dictionary API, plainly spelled, and tells unknown words from failures", async () => {
    const fetch = vi.fn(async (url: string) => (url.endsWith("/clock") ? new Response(JSON.stringify([{ word: "clock", meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A timepiece." }] }] }])) : new Response("[]", { status: 404 })));
    vi.stubGlobal("fetch", fetch);
    expect((await lookUpWord("Clock’s"))?.senses[0].meaning).toBe("A timepiece.");
    expect(fetch.mock.calls[0][0]).toBe("https://api.dictionaryapi.dev/api/v2/entries/en/clock");
    expect(await lookUpWord("zzq")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    await expect(lookUpWord("clock")).rejects.toThrow(/Try again later/);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await expect(lookUpWord("clock")).rejects.toThrow(/Check your connection/);
  });
});
