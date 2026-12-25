// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { beep, beepClip, louder } from "./loudness";

/** A 16-bit clip like the voice's, holding `samples`. */
async function clip(samples: number[], change?: (v: DataView) => void): Promise<Blob> {
  const v = new DataView((await beepClip().arrayBuffer()).slice(0, 44 + samples.length * 2));
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
  change?.(v);
  return new Blob([v.buffer as ArrayBuffer], { type: "audio/wav" });
}
const samplesOf = async (b: Blob) => [...new Int16Array((await b.arrayBuffer()).slice(44))];

describe("louder", () => {
  it("raises quiet sound a good deal, keeps silence silent, and never wraps round at the top", async () => {
    const out = await louder(await clip([0, 1000, -1000, 20000, 32767, -32768]));
    const [zero, low, minus, high, top, bottom] = await samplesOf(out);
    expect(zero).toBe(0);
    expect(low).toBeCloseTo(2200, -1);
    expect(minus).toBe(-low);
    expect(high).toBeGreaterThan(20000);
    expect(top).toBeGreaterThan(high);
    expect(bottom).toBeLessThan(-high);
    expect(out.type).toBe("audio/wav");
  });
  it("leaves alone a clip it doesn't know", async () => {
    const eight = await clip([1, 2], (v) => v.setUint16(34, 8, true));
    const text = new Blob(["x".repeat(60)]);
    const empty = new Blob([]);
    expect(await louder(eight)).toBe(eight);
    expect(await louder(text)).toBe(text);
    expect(await louder(empty)).toBe(empty);
  });
});

describe("beep", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is a short sound that starts and ends softly", async () => {
    const samples = await samplesOf(beepClip());
    expect(samples).toHaveLength(2560);
    expect(samples[0]).toBe(0);
    expect(Math.max(...samples)).toBeGreaterThan(15000);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(100);
  });
  it("plays each time on one element, and a refusal is let go", () => {
    vi.stubGlobal("Audio", undefined);
    expect(() => beep()).not.toThrow();
    const play = vi.fn(async () => {
      throw new Error("not allowed");
    });
    const made = vi.fn();
    vi.stubGlobal(
      "Audio",
      class {
        currentTime = 5;
        play = play;
        constructor() {
          made();
        }
      }
    );
    URL.createObjectURL = () => "blob:beep";
    beep();
    beep();
    expect(play).toHaveBeenCalledTimes(2);
    expect(made).toHaveBeenCalledTimes(1);
  });
});
