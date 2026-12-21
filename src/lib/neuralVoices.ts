"use client";

// On-device speech for the Books player: Phonon (phonon-tts). Its package comes from
// jsDelivr through this site's address (`proxy.ts`, PHONON_PATH) and its model from Hugging Face, so
// nothing is bundled into the app. The browser keeps the model in Cache Storage.
import { PHONON_PATH, type ModelFiles, type PhononDevice } from "./voiceTest";

const PHONON_VOICE_URL = "https://huggingface.co/gradium/phonon-voices/resolve/main/voices";

export type Progress = { loaded: number; total: number };
// `info` says how it runs: the device, and on the processor how many threads.
export type Speaker = { make(text: string): Promise<Blob>; info: string };

// A variable URL kept away from the bundler, which would otherwise try to resolve it at build time.
type Importer = (url: string) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const importUrl = new Function("url", "return import(url)") as Importer;

// Adds up per-file progress events into one byte count.
function tally(onProgress: (p: Progress) => void) {
  const files = new Map<string, Progress>();
  return (file: string, loaded: number, total: number) => {
    files.set(file, { loaded, total });
    let l = 0;
    let t = 0;
    files.forEach((f) => ((l += f.loaded), (t += f.total)));
    onProgress({ loaded: l, total: t });
  };
}

type PhononTTS = {
  device: string;
  threads: number;
  voices: string[];
  addVoice(name: string, url: string): Promise<void>;
  synthWav(text: string, opts: { voice?: string }): Promise<Blob>;
};
const phonons = new Map<string, Promise<PhononTTS>>(); // one model per device and source, shared by its voices

// With `own`, the model comes from files picked on this phone (blob URLs, never cached again by the
// library); without, it is Phonon 31M from Hugging Face. `load` is only replaced in tests.
export async function loadPhonon(
  device: PhononDevice,
  voiceId: string,
  onProgress: (p: Progress) => void,
  own?: ModelFiles<Blob> | null,
  load = importUrl
): Promise<Speaker> {
  const key = `${device}:${own ? "own" : "31m"}`;
  let ready = phonons.get(key);
  if (!ready) {
    const add = tally(onProgress);
    const url = (b: Blob) => URL.createObjectURL(b);
    const model = own && {
      weights: { q8: url(own.weights) },
      config: url(own.config),
      tokenizer: url(own.tokenizer),
      ...(own.voice ? { voices: { default: url(own.voice) } } : {}),
    };
    ready = load(new URL(`${PHONON_PATH}index.js`, location.href).href).then(({ PhononTTS }) =>
      PhononTTS.load({
        lang: "en",
        device,
        ...(model ? { model, cache: false } : {}),
        onProgress: (e: { file: string; loaded: number; total: number }) => add(e.file, e.loaded, e.total),
      })
    );
    phonons.set(key, ready);
    ready.catch(() => phonons.delete(key)); // a failed load is tried afresh next time
  }
  const tts = await ready;
  if (voiceId && !tts.voices.includes(voiceId)) await tts.addVoice(voiceId, `${PHONON_VOICE_URL}/${voiceId}.safetensors`);
  const info = tts.device === "webgpu" ? "graphics chip" : `processor, ${tts.threads} thread${tts.threads === 1 ? "" : "s"}`;
  return { info, make: (text) => tts.synthWav(text, voiceId ? { voice: voiceId } : {}) };
}

// Picked model files are kept in Cache Storage under made-up same-site addresses, so the next visit
// finds them without picking again.
const FILES_CACHE = "voice-test-files";
const PARTS = ["weights", "config", "tokenizer", "voice"] as const;
const fileUrl = (part: string) => `/voice-test-files/${part}`;

export async function saveModelFiles(files: ModelFiles<Blob>) {
  const cache = await caches.open(FILES_CACHE);
  for (const part of PARTS) {
    const blob = files[part];
    if (blob) await cache.put(fileUrl(part), new Response(blob));
    else await cache.delete(fileUrl(part));
  }
  for (const key of [...phonons.keys()]) if (key.endsWith(":own")) phonons.delete(key); // new files, new model
}

/** Forgets the loaded model made from picked files, so the next sentence loads the files saved now. */
export function forgetOwnModel() {
  for (const key of [...phonons.keys()]) if (key.endsWith(":own")) phonons.delete(key);
}

export async function loadModelFiles(): Promise<ModelFiles<Blob> | null> {
  try {
    const cache = await caches.open(FILES_CACHE);
    const read = async (part: string) => (await cache.match(fileUrl(part)))?.blob();
    const [weights, config, tokenizer, voice] = await Promise.all(PARTS.map(read));
    return weights && config && tokenizer ? { weights, config, tokenizer, ...(voice ? { voice } : {}) } : null;
  } catch {
    return null; // no Cache Storage here
  }
}

// Frees the space voices take on this device: Phonon's cache, plus what the earlier Kokoro and Piper
// tests left behind (Kokoro's Cache Storage, Piper's folder in the origin file system).
export async function deleteModels() {
  phonons.clear();
  if ("caches" in window) {
    await caches.delete("phonon-tts-v1"); // phonon-tts's CACHE_NAME
    await caches.delete(FILES_CACHE);
    await caches.delete("transformers-cache");
  }
  try {
    await (await navigator.storage.getDirectory()).removeEntry("piper", { recursive: true });
  } catch {
    // No origin file system here, or nothing stored.
  }
}

/** Whether the voice can run here without internet: model files picked on this device, or Phonon's
 * downloaded model in its cache (it is kept there after the first sentence read aloud). */
export async function voiceOnDevice(): Promise<boolean> {
  try {
    if (await loadModelFiles()) return true;
    if (!(await caches.has("phonon-tts-v1"))) return false;
    return (await (await caches.open("phonon-tts-v1")).keys()).length > 0;
  } catch {
    return false; // no Cache Storage here
  }
}

export async function storageUsed(): Promise<number | null> {
  try {
    return (await navigator.storage.estimate()).usage ?? null;
  } catch {
    return null;
  }
}
