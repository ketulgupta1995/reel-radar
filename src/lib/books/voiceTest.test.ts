import { describe, expect, it } from "vitest";
import { sortModelFiles, PHONON_CDN, PHONON_PATH, PHONON_SETUPS, PHONON_VOICES } from "./voiceTest";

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
