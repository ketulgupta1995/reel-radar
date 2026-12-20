// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteModels, loadKokoro, loadPiper, storageUsed } from "./neuralVoices";
import { KOKORO_SETUPS } from "./voiceTest";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loadKokoro", () => {
  it("loads the model with the chosen setup, adds up file progress and speaks with the voice", async () => {
    const wav = new Blob(["wav"]);
    const generate = vi.fn(async () => ({ toBlob: () => wav }));
    const from_pretrained = vi.fn(async (_id: string, opts: { progress_callback: (e: object) => void }) => {
      opts.progress_callback({ status: "initiate", file: "a" });
      opts.progress_callback({ status: "progress", file: "a", loaded: 10, total: 100 });
      opts.progress_callback({ status: "progress", file: "b", loaded: 5, total: 50 });
      opts.progress_callback({ status: "progress", file: "a", loaded: 100, total: 100 });
      opts.progress_callback({ status: "progress", file: "c" });
      return { generate };
    });
    const load = vi.fn(async (_url: string) => ({ KokoroTTS: { from_pretrained } }));
    const progress = vi.fn();
    const speaker = await loadKokoro(KOKORO_SETUPS[0], "af_heart", progress, load);
    expect(load.mock.calls[0][0]).toMatch(/cdn\.jsdelivr\.net\/npm\/kokoro-js@1\.2\.1/);
    expect(from_pretrained.mock.calls[0][1]).toMatchObject({ dtype: "q8", device: "wasm" });
    expect(progress.mock.calls.map((c) => c[0])).toEqual([
      { loaded: 10, total: 100 },
      { loaded: 15, total: 150 },
      { loaded: 105, total: 150 },
      { loaded: 105, total: 150 },
    ]);
    expect(await speaker.make("Hi.")).toBe(wav);
    expect(generate).toHaveBeenCalledWith("Hi.", { voice: "af_heart" });
  });
});

describe("loadPiper", () => {
  it("starts a fresh session for the voice and passes on its progress", async () => {
    const pcm = new Blob(["pcm"]);
    const predict = vi.fn(async () => pcm);
    const TtsSession = {
      _instance: {} as object | null,
      create: vi.fn(async (opts: { progress: (p: object) => void }) => {
        expect(TtsSession._instance).toBeNull();
        opts.progress({ url: "m.onnx", loaded: 3, total: 9 });
        return { predict };
      }),
    };
    const load = vi.fn(async (_url: string) => ({ TtsSession }));
    const progress = vi.fn();
    const speaker = await loadPiper("en_GB-alba-medium", progress, load);
    expect(load.mock.calls[0][0]).toMatch(/esm\.sh\/@mintplex-labs\/piper-tts-web@1\.0\.5\?deps=onnxruntime-web@1\.18\.0/);
    expect(TtsSession.create.mock.calls[0][0]).toMatchObject({ voiceId: "en_GB-alba-medium" });
    expect(progress).toHaveBeenCalledWith({ loaded: 3, total: 9 });
    expect(await speaker.make("Hi.")).toBe(pcm);
  });
});

describe("storage", () => {
  it("deletes Kokoro's cache and only Piper's folder", async () => {
    const del = vi.fn(async () => true);
    const removeEntry = vi.fn(async () => {});
    vi.stubGlobal("caches", { delete: del });
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({ removeEntry }) } });
    await deleteModels();
    expect(del).toHaveBeenCalledWith("transformers-cache");
    expect(removeEntry).toHaveBeenCalledWith("piper", { recursive: true });
  });

  it("carries on when there is nothing to delete", async () => {
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({ removeEntry: async () => { throw new Error("NotFound"); } }) } });
    await expect(deleteModels()).resolves.toBeUndefined();
  });

  it("reports the space used, or nothing when it can't tell", async () => {
    vi.stubGlobal("navigator", { storage: { estimate: async () => ({ usage: 42 }) } });
    expect(await storageUsed()).toBe(42);
    vi.stubGlobal("navigator", { storage: { estimate: async () => ({}) } });
    expect(await storageUsed()).toBeNull();
    vi.stubGlobal("navigator", {});
    expect(await storageUsed()).toBeNull();
  });
});
