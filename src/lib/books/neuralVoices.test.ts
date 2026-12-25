// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteModels, forgetOwnModel, loadModelFiles, loadPhonon, saveModelFiles, storageUsed, voiceOnDevice } from "./neuralVoices";

beforeEach(async () => {
  await deleteModels(); // forgets models loaded by an earlier test
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// A fake phonon-tts: PhononTTS.load reports progress and returns a model on the given device.
function fakePhonon(model: Partial<{ device: string; threads: number }> = {}) {
  const wav = new Blob(["wav"]);
  const tts = {
    device: "cpu",
    threads: 3,
    voices: ["default"],
    addVoice: vi.fn(async (name: string) => void tts.voices.push(name)),
    synthWav: vi.fn(async () => wav),
    ...model,
  };
  const PhononTTS = {
    load: vi.fn(async (opts: { onProgress: (e: object) => void }) => {
      opts.onProgress({ file: "model.q8.gguf", loaded: 10, total: 65 });
      opts.onProgress({ file: "tokenizer.json", loaded: 1, total: 1 });
      return tts;
    }),
  };
  const load = vi.fn(async (_url: string) => ({ PhononTTS }));
  return { load, PhononTTS, tts, wav };
}

describe("loadPhonon", () => {
  it("loads the package from this site, adds up progress and speaks with the default voice", async () => {
    const { load, PhononTTS, tts, wav } = fakePhonon();
    const progress = vi.fn();
    const speaker = await loadPhonon("cpu", "", progress, null, load);
    expect(load.mock.calls[0][0]).toBe(`${location.origin}/vendor/phonon-tts/index.js`);
    expect(PhononTTS.load.mock.calls[0][0]).toMatchObject({ lang: "en", device: "cpu" });
    expect(progress.mock.calls.map((c) => c[0])).toEqual([
      { loaded: 10, total: 65 },
      { loaded: 11, total: 66 },
    ]);
    expect(speaker.info).toBe("processor, 3 threads");
    expect(await speaker.make("Hi.")).toBe(wav);
    expect(tts.synthWav).toHaveBeenCalledWith("Hi.", {});
    expect(tts.addVoice).not.toHaveBeenCalled();
  });

  it("adds a catalogue voice once and shares the model between voices on one device", async () => {
    const { load, tts } = fakePhonon({ threads: 1 });
    const speaker = await loadPhonon("cpu", "vjFyp2BcCyTlUmYb", vi.fn(), null, load);
    await loadPhonon("cpu", "vjFyp2BcCyTlUmYb", vi.fn(), null, load);
    expect(load).toHaveBeenCalledTimes(1);
    expect(tts.addVoice).toHaveBeenCalledTimes(1);
    expect(tts.addVoice).toHaveBeenCalledWith("vjFyp2BcCyTlUmYb", "https://huggingface.co/gradium/phonon-voices/resolve/main/voices/vjFyp2BcCyTlUmYb.safetensors");
    expect(speaker.info).toBe("processor, 1 thread");
    await speaker.make("Hi.");
    expect(tts.synthWav).toHaveBeenCalledWith("Hi.", { voice: "vjFyp2BcCyTlUmYb" });
  });

  it("names the graphics chip, and loads each device's model separately", async () => {
    const gpu = fakePhonon({ device: "webgpu" });
    expect((await loadPhonon("webgpu", "", vi.fn(), null, gpu.load)).info).toBe("graphics chip");
    expect(gpu.PhononTTS.load.mock.calls[0][0]).toMatchObject({ device: "webgpu" });
    const cpu = fakePhonon();
    await loadPhonon("cpu", "", vi.fn(), null, cpu.load);
    expect(cpu.load).toHaveBeenCalledTimes(1);
  });

  it("loads a model from files picked on the phone, without caching them again, apart from the Hub model", async () => {
    let n = 0;
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => `blob:x/${++n}` }));
    const own = fakePhonon();
    const files = { weights: new Blob(["w"]), config: new Blob(["c"]), tokenizer: new Blob(["t"]), voice: new Blob(["v"]) };
    await loadPhonon("cpu", "", vi.fn(), files, own.load);
    expect(own.PhononTTS.load.mock.calls[0][0]).toMatchObject({
      cache: false,
      model: { weights: { q8: "blob:x/1" }, config: "blob:x/2", tokenizer: "blob:x/3", voices: { default: "blob:x/4" } },
    });
    const { voice: _voice, ...noVoice } = files;
    await deleteModels();
    await loadPhonon("cpu", "", vi.fn(), noVoice, own.load);
    expect(own.PhononTTS.load.mock.calls[1][0]).not.toHaveProperty("model.voices");
    // The Hub model on the same device is a separate model.
    const hub = fakePhonon();
    await loadPhonon("cpu", "", vi.fn(), null, hub.load);
    expect(hub.PhononTTS.load.mock.calls[0][0]).not.toHaveProperty("model");
    // Newly picked files: only the model from files is loaded again.
    forgetOwnModel();
    await loadPhonon("cpu", "", vi.fn(), noVoice, own.load);
    await loadPhonon("cpu", "", vi.fn(), null, hub.load);
    expect(own.PhononTTS.load).toHaveBeenCalledTimes(3);
    expect(hub.PhononTTS.load).toHaveBeenCalledTimes(1);
  });

  it("tries a failed load afresh next time", async () => {
    const failing = vi.fn(async (_url: string) => Promise.reject(new Error("offline")));
    await expect(loadPhonon("cpu", "", vi.fn(), null, failing)).rejects.toThrow("offline");
    const { load } = fakePhonon();
    await expect(loadPhonon("cpu", "", vi.fn(), null, load)).resolves.toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

// A tiny Cache Storage: one cache per name, entries by address.
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    return {
      put: async (url: string, res: Response) => void m.set(url, res),
      delete: async (url: string) => m.delete(url),
      match: async (url: string) => m.get(url),
      keys: async () => [...m.keys()],
    };
  };
  return { stores, api: { open, delete: async (name: string) => stores.delete(name) } };
}

describe("picked model files", () => {
  it("are kept on the phone and found again, voice optional; new files mean a new model", async () => {
    const { stores, api } = fakeCaches();
    vi.stubGlobal("caches", api);
    vi.stubGlobal("Response", class { constructor(private b: Blob) {} blob = async () => this.b; });
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => "blob:x" }));
    const files = { weights: new Blob(["w"]), config: new Blob(["c"]), tokenizer: new Blob(["t"]), voice: new Blob(["v"]) };
    await saveModelFiles(files);
    expect([...stores.get("voice-test-files")!.keys()]).toEqual(["/voice-test-files/weights", "/voice-test-files/config", "/voice-test-files/tokenizer", "/voice-test-files/voice"]);
    expect(await loadModelFiles()).toEqual(files);

    const first = fakePhonon();
    await loadPhonon("cpu", "", vi.fn(), files, first.load);
    const { voice: _voice, ...noVoice } = files;
    await saveModelFiles(noVoice);
    expect(await loadModelFiles()).toEqual(noVoice);
    const second = fakePhonon();
    await loadPhonon("cpu", "", vi.fn(), noVoice, second.load);
    expect(second.load).toHaveBeenCalledTimes(1);

    stores.get("voice-test-files")!.delete("/voice-test-files/config");
    expect(await loadModelFiles()).toBeNull();
  });

  it("are none where there is no Cache Storage", async () => {
    vi.stubGlobal("caches", undefined);
    expect(await loadModelFiles()).toBeNull();
  });
});

describe("storage", () => {
  it("deletes Phonon's cache and what the Kokoro and Piper tests left, and forgets loaded models", async () => {
    const { load } = fakePhonon();
    await loadPhonon("cpu", "", vi.fn(), null, load);
    const del = vi.fn(async (_name: string) => true);
    const removeEntry = vi.fn(async () => {});
    vi.stubGlobal("caches", { delete: del });
    vi.stubGlobal("navigator", { storage: { getDirectory: async () => ({ removeEntry }) } });
    await deleteModels();
    expect(del.mock.calls.map((c) => c[0])).toEqual(["phonon-tts-v1", "voice-test-files", "transformers-cache"]);
    expect(removeEntry).toHaveBeenCalledWith("piper", { recursive: true });
    vi.unstubAllGlobals();
    await loadPhonon("cpu", "", vi.fn(), null, load);
    expect(load).toHaveBeenCalledTimes(2);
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

describe("voiceOnDevice", () => {
  it("is true once Phonon has saved its model here or files were picked, false otherwise", async () => {
    const { stores, api } = fakeCaches();
    vi.stubGlobal("caches", { ...api, has: async (name: string) => stores.has(name) });
    expect(await voiceOnDevice()).toBe(false);
    const phonon = await api.open("phonon-tts-v1");
    expect(await voiceOnDevice()).toBe(false); // an empty cache
    await phonon.put("/model.q8.gguf", new Response("m"));
    expect(await voiceOnDevice()).toBe(true);
    stores.delete("phonon-tts-v1");
    vi.stubGlobal("Response", class { constructor(private b: Blob) {} blob = async () => this.b; });
    await saveModelFiles({ weights: new Blob(["w"]), config: new Blob(["c"]), tokenizer: new Blob(["t"]) });
    expect(await voiceOnDevice()).toBe(true);
  });

  it("is false where there is no Cache Storage", async () => {
    vi.stubGlobal("caches", undefined);
    expect(await voiceOnDevice()).toBe(false);
  });
});
