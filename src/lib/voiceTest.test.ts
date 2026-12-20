import { describe, expect, it } from "vitest";
import { gpuName, judge, sortModelFiles, PHONON_CDN, PHONON_PATH, PHONON_SETUPS, PHONON_VOICES, seconds, Timing } from "./voiceTest";

const row = (makeMs: number, audioMs: number, waitMs = 0): Timing => ({ text: "x", makeMs, audioMs, waitMs });

describe("judge", () => {
  it("has nothing to say without sentences", () => {
    expect(judge([])).toBeNull();
  });

  it("calls a voice good when it keeps well ahead with no gaps, leaving out the warm-up", () => {
    const v = judge([row(5000, 1000, 5000), row(1000, 3000), row(1000, 2000, 100)])!;
    expect(v.level).toBe("good");
    expect(v.speed).toBeCloseTo(2.5);
    expect(v.startMs).toBe(5000);
    expect(v.gaps).toBe(0);
    expect(v.summary).toMatch(/Fast enough: .*2\.5×/);
  });

  it("is borderline when it only just keeps up, counting the gaps", () => {
    const v = judge([row(500, 1000, 500), row(1000, 1100, 400)])!;
    expect(v.level).toBe("borderline");
    expect(v.gaps).toBe(1);
    expect(v.gapMs).toBe(400);
    expect(v.summary).toMatch(/Expect 1 gap on/);
    expect(judge([row(1, 1), row(1000, 1100, 400), row(1000, 1100, 300)])!.summary).toMatch(/2 gaps/);
  });

  it("is borderline when fast but with a gap", () => {
    expect(judge([row(1, 1), row(1000, 3000, 600)])!.level).toBe("borderline");
  });

  it("is too slow below reading speed", () => {
    const v = judge([row(6000, 700, 6000), row(4000, 2000, 1500)])!;
    expect(v.level).toBe("slow");
    expect(v.summary).toMatch(/Too slow: .*0\.5×/);
  });

  it("judges a single sentence on itself, and an instant one as infinitely fast", () => {
    expect(judge([row(500, 1000, 500)])!.speed).toBe(2);
    expect(judge([row(0, 1000)])!.summary).toMatch(/∞×/);
  });
});

it("formats seconds", () => {
  expect(seconds(1234)).toBe("1.2 s");
});

it("names a graphics chip from what the browser reports", () => {
  expect(gpuName({ vendor: "qualcomm", architecture: "adreno-7xx" })).toBe("qualcomm adreno-7xx");
  expect(gpuName({ vendor: "arm" })).toBe("arm");
  expect(gpuName({ description: "Mali-G68" })).toBe("Mali-G68");
  expect(gpuName(undefined)).toBe("unknown chip");
});

it("offers Phonon's default voice first, each voice and setup once, from one pinned package", () => {
  expect(PHONON_VOICES[0].id).toBe("");
  expect(new Set(PHONON_VOICES.map((v) => v.id)).size).toBe(PHONON_VOICES.length);
  expect(PHONON_SETUPS.map((s) => s.id)).toEqual(["cpu", "webgpu"]);
  expect(PHONON_PATH).toBe("/vendor/phonon-tts/");
  expect(PHONON_CDN).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/npm\/phonon-tts@\d+\.\d+\.\d+\/$/);
});

describe("sortModelFiles", () => {
  const f = (name: string) => ({ name });
  it("finds the weights, config, tokenizer and voice by name, also as a phone's second copy", () => {
    const sorted = sortModelFiles([f("tokenizer (1).json"), f("model.q8.gguf"), f("Config.json"), f("default-voice.safetensors")]);
    expect(sorted.missing).toEqual([]);
    expect(sorted.files).toEqual({ weights: f("model.q8.gguf"), config: f("Config.json"), tokenizer: f("tokenizer (1).json"), voice: f("default-voice.safetensors") });
  });

  it("works without a voice file and names what is missing", () => {
    expect(sortModelFiles([f("model.q8.gguf"), f("config.json"), f("tokenizer.json")]).files).toEqual({
      weights: f("model.q8.gguf"),
      config: f("config.json"),
      tokenizer: f("tokenizer.json"),
    });
    expect(sortModelFiles([f("tokenizer_config.json"), f("README.md")])).toEqual({ files: null, missing: ["model.q8.gguf", "config.json", "tokenizer.json"] });
  });
});
