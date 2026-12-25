import { describe, expect, it } from "vitest";
import { HEADING_PAUSE_MS, PARAGRAPH_PAUSE_MS, paragraphsOf, pausesOf } from "./paragraphs";
import { withSilence } from "./wavSilence";

const chapter = { title: "One", sentences: ["One", "A.", "B.", "C."], paragraphs: [0, 1, 3], headings: [0] };

describe("paragraphs", () => {
  it("groups a chapter's sentences and pauses after each group, longer after a heading", () => {
    expect(paragraphsOf(chapter)).toEqual([
      { from: 0, to: 1, heading: true },
      { from: 1, to: 3, heading: false },
      { from: 3, to: 4, heading: false },
    ]);
    expect(pausesOf(chapter)).toEqual([HEADING_PAUSE_MS, 0, PARAGRAPH_PAUSE_MS, PARAGRAPH_PAUSE_MS]);
  });

  it("is one paragraph without pauses when a chapter doesn't say, and nothing without a chapter", () => {
    expect(paragraphsOf({ title: "", sentences: ["A.", "B."] })).toEqual([{ from: 0, to: 2, heading: false }]);
    expect(pausesOf({ title: "", sentences: ["A.", "B."] })).toEqual([0, 0]);
    expect([paragraphsOf(undefined), pausesOf(undefined)]).toEqual([[], []]);
  });
});

function wav(samples: number[], bits = 16): Blob {
  const data = samples.length * 2;
  const v = new DataView(new ArrayBuffer(44 + data));
  const put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, "RIFF");
  v.setUint32(4, 36 + data, true);
  put(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 1000, true);
  v.setUint32(28, 2000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, bits, true);
  put(36, "data");
  v.setUint32(40, data, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
  return new Blob([v.buffer], { type: "audio/wav" });
}

describe("withSilence", () => {
  it("adds silence to the end of a WAV clip and corrects its lengths", async () => {
    const out = await withSilence(wav([5, 6]), 10); // 1000 samples a second: 10 samples
    const v = new DataView(await out.arrayBuffer());
    expect([out.size, out.type]).toEqual([44 + 4 + 20, "audio/wav"]);
    expect([v.getUint32(4, true), v.getUint32(40, true)]).toEqual([out.size - 8, 24]);
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([5, 6, 0]);
  });

  it("leaves alone a clip it can't add to, or with nothing to add", async () => {
    const cut = wav([5, 6]).slice(0, 46);
    const text = new Blob(["x".repeat(60)]);
    const eight = wav([5, 6], 8);
    expect(await withSilence(cut, 10)).toBe(cut);
    expect(await withSilence(text, 10)).toBe(text);
    expect(await withSilence(eight, 10)).toBe(eight);
    const clip = wav([5]);
    expect(await withSilence(clip, 0)).toBe(clip);
  });
});
