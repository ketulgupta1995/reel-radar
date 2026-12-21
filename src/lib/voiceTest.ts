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
