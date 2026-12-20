// The on-device voice test (/books/voice-test): which voices to try and how to judge the timings (pure).
// The models run in the browser and download from Hugging Face, never from our own server.

export type Engine = "kokoro" | "piper";
export type VoiceOption = { id: string; label: string };

export const KOKORO_VOICES: VoiceOption[] = [
  { id: "af_heart", label: "Heart (US, female)" },
  { id: "af_bella", label: "Bella (US, female)" },
  { id: "bf_emma", label: "Emma (UK, female)" },
  { id: "am_michael", label: "Michael (US, male)" },
  { id: "am_fenrir", label: "Fenrir (US, male)" },
  { id: "bm_george", label: "George (UK, male)" },
];

// Kokoro is one model with every voice; how it runs decides the download. The graphics chip versions
// marked `f16` need half-precision support ("shader-f16"), which is often what makes a phone's chip fast.
export const KOKORO_SETUPS = [
  { id: "wasm-q8", device: "wasm", dtype: "q8", f16: false, label: "Phone processor, small model (about 92 MB)" },
  { id: "webgpu-q8", device: "webgpu", dtype: "q8", f16: false, label: "Graphics chip, small model (about 92 MB)" },
  { id: "webgpu-q4f16", device: "webgpu", dtype: "q4f16", f16: true, label: "Graphics chip, compact half precision (about 155 MB)" },
  { id: "webgpu-fp16", device: "webgpu", dtype: "fp16", f16: true, label: "Graphics chip, half precision (about 163 MB)" },
  { id: "webgpu-fp32", device: "webgpu", dtype: "fp32", f16: false, label: "Graphics chip, full model (about 326 MB)" },
] as const;
export type KokoroSetup = (typeof KOKORO_SETUPS)[number];

// Piper downloads one model per voice.
export const PIPER_VOICES: VoiceOption[] = [
  { id: "en_US-hfc_female-medium", label: "HFC (US, female), about 63 MB" },
  { id: "en_US-lessac-medium", label: "Lessac (US, female), about 63 MB" },
  { id: "en_GB-alba-medium", label: "Alba (UK, female), about 63 MB" },
  { id: "en_GB-cori-high", label: "Cori (UK, female), higher quality, about 114 MB" },
  { id: "en_US-ryan-high", label: "Ryan (US, male), higher quality, about 114 MB" },
];

export const SAMPLE_TEXT =
  "It was a bright cold day in late autumn, and the market was already crowded when Meera arrived. " +
  "She had promised herself she would buy only vegetables, but the smell of fresh bread changed her mind. " +
  "“Just one loaf,” she said, smiling at the baker, who had heard that promise many times before. " +
  "By the time she reached home, her bag held bread, two oranges, a jar of honey and, somehow, a small blue teapot. " +
  "She laughed, put the kettle on, and decided that some promises are better broken.";

// One sentence: how long it took to make, how long it lasts, and how long the listener waited for it
// (the first sentence's wait is the start-up time; any later wait is a gap in the reading).
export type Timing = { text: string; makeMs: number; audioMs: number; waitMs: number };

export type Verdict = {
  level: "good" | "borderline" | "slow";
  speed: number; // seconds of speech made per second of work; above 1 keeps up
  startMs: number;
  gapMs: number; // total silence after the first sentence
  gaps: number;
  summary: string;
};

const GAP_MS = 250; // shorter pauses sound like normal breathing between sentences

export function judge(rows: Timing[]): Verdict | null {
  if (!rows.length) return null;
  // The first sentence carries a one-off warm-up (reported as startMs), so the speed leaves it out.
  const steady = rows.length > 1 ? rows.slice(1) : rows;
  const make = steady.reduce((s, r) => s + r.makeMs, 0);
  const audio = steady.reduce((s, r) => s + r.audioMs, 0);
  const speed = make > 0 ? audio / make : Infinity;
  const later = rows.slice(1).filter((r) => r.waitMs > GAP_MS);
  const gapMs = later.reduce((s, r) => s + r.waitMs, 0);
  const startMs = rows[0].waitMs;
  const level = speed >= 1.3 && !later.length ? "good" : speed >= 1 ? "borderline" : "slow";
  const x = speed === Infinity ? "∞" : speed.toFixed(1);
  const summary =
    level === "good"
      ? `Fast enough: it makes speech ${x}× faster than it is read, with no gaps.`
      : level === "borderline"
      ? `Only just keeps up (${x}×). Expect ${later.length} gap${later.length === 1 ? "" : "s"} on longer or harder sentences.`
      : `Too slow: it makes speech at ${x}× reading speed, so there would be pauses between sentences.`;
  return { level, speed, startMs, gapMs, gaps: later.length, summary };
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

// What the browser says about the graphics chip (read in the page after the first render).
export type GpuInfo = { name: string; f16: boolean } | null;
export const gpuName = (info: { vendor?: string; architecture?: string; description?: string } | undefined) =>
  [info?.vendor, info?.architecture].filter(Boolean).join(" ") || info?.description || "unknown chip";
