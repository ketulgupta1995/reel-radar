// The on-device voice test (/books/voice-test): which voices to try and how to judge the timings (pure).
// The model runs in the browser and downloads from Hugging Face, never from our own server. (Kokoro and
// Piper were tried here first and dropped: Kokoro was far too slow on the owner's phone.)

export type VoiceOption = { id: string; label: string };

// Phonon (Gradium, 31M parameters, Apache 2.0): one 65 MB model; each voice is a small extra file from
// the gradium/phonon-voices catalogue ("" = the model's own default voice).
export const PHONON_VOICES: VoiceOption[] = [
  { id: "", label: "Default (US, female)" },
  { id: "vjFyp2BcCyTlUmYb", label: "Everly (US, female, soft)" },
  { id: "bXwrkHhURL1VFJdG", label: "Hadley (US, female, kind)" },
  { id: "0zLApsZfVLLNaEGl", label: "Trevor (US, male)" },
  { id: "6PWnV0Nq4wu7RVBT", label: "Maeve (UK, female)" },
  { id: "gDT1nz7Ie36ZhL-C", label: "Imogen (UK, female)" },
  { id: "YyKcxPG7iIgS3jsK", label: "Hugh (UK, male)" },
];
// Phonon starts workers from its own address, which browsers allow only from this site, so `proxy.ts`
// serves its package at PHONON_PATH from PHONON_CDN (one pinned version).
export const PHONON_PATH = "/vendor/phonon-tts/";
export const PHONON_CDN = "https://cdn.jsdelivr.net/npm/phonon-tts@0.10.0/";
export const PHONON_SETUPS = [
  { id: "cpu", label: "Phone processor (about 65 MB)" },
  { id: "webgpu", label: "Graphics chip (about 65 MB)" },
] as const;
export type PhononDevice = (typeof PHONON_SETUPS)[number]["id"];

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
export type GpuInfo = { name: string } | null;
export const gpuName = (info: { vendor?: string; architecture?: string; description?: string } | undefined) =>
  [info?.vendor, info?.architecture].filter(Boolean).join(" ") || info?.description || "unknown chip";

// A Phonon model the owner downloaded (the December 2026 13.3M and 6.8M English models are gated on
// Hugging Face, so the page can't fetch them) and picked on the phone. Sorted by file name; a phone may
// save a second copy as "config (1).json", so names are matched loosely.
export type ModelFiles<F> = { weights: F; config: F; tokenizer: F; voice?: F };
export type Sorted<F> = { files: ModelFiles<F> | null; missing: string[] };

export function sortModelFiles<F extends { name: string }>(picked: F[]): Sorted<F> {
  const find = (re: RegExp) => picked.find((f) => re.test(f.name.toLowerCase()));
  const weights = find(/\.gguf$/);
  const config = find(/^config\b.*\.json$/);
  const tokenizer = find(/^tokenizer\b.*\.json$/);
  const voice = find(/\.safetensors$/);
  const missing = [!weights && "model.q8.gguf", !config && "config.json", !tokenizer && "tokenizer.json"].filter(Boolean) as string[];
  return { files: weights && config && tokenizer ? { weights, config, tokenizer, ...(voice ? { voice } : {}) } : null, missing };
}
