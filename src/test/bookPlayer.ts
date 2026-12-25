import { vi } from "vitest";

// Shared by the book page tests.
// A fake Phonon: `made` lists the text it was asked to turn into audio (including sentences made ahead),
// and a test can make it fail or hold the model's download. Each clip is a Blob whose text is known.
export const voice = {
  made: [] as { text: string; voice: string; own: unknown }[],
  fail: null as null | ((text: string) => boolean),
  download: null as null | ((onProgress: (p: { loaded: number; total: number }) => void) => Promise<void>),
  files: null as null | object,
};

export function resetVoice() {
  voice.made = [];
  voice.fail = null;
  voice.download = null;
  voice.files = null;
}

/** The stand-in for `@/lib/books/neuralVoices`: `vi.mock("@/lib/books/neuralVoices", async () => (await import("@/test/bookPlayer")).fakeNeuralVoices())`. */
export const fakeNeuralVoices = () => ({
  loadModelFiles: async () => voice.files,
  saveModelFiles: async (files: unknown) => void (voice.files = files as typeof voice.files),
  deleteModels: async () => void (voice.files = null),
  forgetOwnModel: () => {},
  voiceOnDevice: async () => false,
  loadPhonon: async (_device: string, voiceId: string, onProgress: (p: { loaded: number; total: number }) => void, own: unknown) => {
    await voice.download?.(onProgress);
    return {
      info: "processor, 3 threads",
      make: async (text: string) => {
        voice.made.push({ text, voice: voiceId, own });
        if (voice.fail?.(text)) throw new Error("model crashed");
        return Object.assign(new Blob([text]), { said: text });
      },
    };
  },
});

// One <audio> element plays every clip; a test ends a clip by hand.
export class FakeAudio {
  static last: FakeAudio;
  src = "";
  playbackRate = 1;
  volume = 1;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  played: { text: string; rate: number }[] = [];
  currentTime = 0;
  paused = true;
  ended = false;
  listeners = new Map<string, Set<() => void>>();
  addEventListener(e: string, fn: () => void) {
    this.listeners.set(e, (this.listeners.get(e) ?? new Set()).add(fn));
  }
  removeEventListener(e: string, fn: () => void) {
    this.listeners.get(e)?.delete(fn);
  }
  emit(e: string) {
    this.listeners.get(e)?.forEach((fn) => fn());
  }
  // Like a real element, pausing a playing clip fires "pause" and starting one fires "play".
  pause = vi.fn(() => {
    if (this.paused) return;
    this.paused = true;
    this.emit("pause");
  });
  play = vi.fn(async () => {
    this.paused = false;
    this.played.push({ text: this.src.replace("blob:", ""), rate: this.playbackRate });
    this.emit("play");
  });
  constructor(src?: string) {
    if (src !== undefined) this.src = src;
    FakeAudio.last = this;
  }
}
