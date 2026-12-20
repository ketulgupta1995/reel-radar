"use client";

// On-device voices for the voice test (/books/voice-test). The libraries are loaded from public CDNs
// when the test starts and the models from Hugging Face, so nothing is bundled into the app or served
// by Vercel. Browsers keep the models (Kokoro in Cache Storage, Piper in the origin file system).
import type { KokoroSetup } from "./voiceTest";

const KOKORO_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const KOKORO_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
// Piper's default wasm files are onnxruntime-web 1.18.0, so its import is pinned to the same version.
const PIPER_URL = "https://esm.sh/@mintplex-labs/piper-tts-web@1.0.5?deps=onnxruntime-web@1.18.0";

export type Progress = { loaded: number; total: number };
export type Speaker = { make(text: string): Promise<Blob> };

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

// `load` is only replaced in tests.
export async function loadKokoro(setup: KokoroSetup, voice: string, onProgress: (p: Progress) => void, load = importUrl): Promise<Speaker> {
  const { KokoroTTS } = await load(KOKORO_URL);
  const add = tally(onProgress);
  const tts = await KokoroTTS.from_pretrained(KOKORO_MODEL, {
    dtype: setup.dtype,
    device: setup.device,
    progress_callback: (e: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (e.status === "progress" && e.file) add(e.file, e.loaded ?? 0, e.total ?? 0);
    },
  });
  return { make: async (text) => (await tts.generate(text, { voice })).toBlob() };
}

export async function loadPiper(voiceId: string, onProgress: (p: Progress) => void, load = importUrl): Promise<Speaker> {
  const piper = await load(PIPER_URL);
  const add = tally(onProgress);
  piper.TtsSession._instance = null; // the library keeps one session; a new voice needs a new one
  const session = await piper.TtsSession.create({ voiceId, progress: (p: Progress & { url: string }) => add(p.url, p.loaded, p.total) });
  return { make: (text) => session.predict(text) };
}

// Frees the space the models take on this device.
export async function deleteModels() {
  if ("caches" in window) await caches.delete("transformers-cache");
  try {
    await (await navigator.storage.getDirectory()).removeEntry("piper", { recursive: true });
  } catch {
    // No origin file system here, or nothing stored.
  }
}

export async function storageUsed(): Promise<number | null> {
  try {
    return (await navigator.storage.estimate()).usage ?? null;
  } catch {
    return null;
  }
}
