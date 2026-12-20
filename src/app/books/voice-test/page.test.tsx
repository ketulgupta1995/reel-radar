// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// The real loaders fetch libraries from CDNs; here each voice is a fake that "takes" a set time per sentence.
const voices = vi.hoisted(() => ({
  loadPhonon: vi.fn(),
  loadModelFiles: vi.fn(async () => null as object | null),
  saveModelFiles: vi.fn(async () => {}),
  deleteModels: vi.fn(async () => {}),
  storageUsed: vi.fn(async () => 5e6 as number | null),
}));
vi.mock("@/lib/neuralVoices", () => voices);
vi.mock("next/navigation", () => ({ usePathname: () => "/books/voice-test" }));

import VoiceTestPage from "./page";

// One clock for performance.now() and the audio context, so "made in" and gaps are exact.
let clock = 0;
class FakeAudioContext {
  static last: FakeAudioContext;
  starts: number[] = [];
  closed = false;
  constructor() {
    FakeAudioContext.last = this;
  }
  get currentTime() {
    return clock / 1000;
  }
  decodeAudioData = async (buf: ArrayBuffer) => ({ duration: new TextDecoder().decode(buf).length / 10 }); // 10 chars a second
  createBufferSource = () => ({ buffer: null, connect: () => {}, start: (at: number) => this.starts.push(at) });
  destination = {};
  close = async () => {
    this.closed = true;
  };
}

// A speaker that spends `ms` making each sentence, and returns audio as long as the text.
const speaker = (ms: number, info = "processor, 3 threads") => ({
  info,
  make: vi.fn(async (text: string) => {
    clock += ms;
    return { arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  }),
});

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  voices.loadPhonon.mockReset();
  voices.loadModelFiles.mockResolvedValue(null);
  voices.storageUsed.mockResolvedValue(5e6);
});
// A browser whose WebGPU adapter reports this chip.
const gpuWith = (info: object | undefined) =>
  Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => ({ info }) }, configurable: true });

afterEach(() => {
  delete (navigator as { gpu?: unknown }).gpu;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as { crossOriginIsolated?: boolean }).crossOriginIsolated;
});

const sample = (text: string) => fireEvent.change(screen.getByLabelText("Text to read"), { target: { value: text } });
const go = () => fireEvent.click(screen.getByRole("button", { name: "Download and test" }));

describe("Voice test page", () => {
  it("says what it is, how the browser can run it and what is stored", async () => {
    render(<VoiceTestPage />);
    expect(screen.getByRole("heading", { name: "Voice test" })).toBeTruthy();
    expect(screen.getByText(/Try Phonon/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Library/ }).getAttribute("href")).toBe("/books");
    expect(await screen.findByText(/fast mode off · no graphics chip access · this app stores 5 MB/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeTruthy();
    // The graphics chip can't be picked without WebGPU.
    expect((screen.getByRole("option", { name: /Graphics chip/ }) as HTMLOptionElement).disabled).toBe(true);
    expect((screen.getByRole("option", { name: /Phone processor/ }) as HTMLOptionElement).disabled).toBe(false);
  });

  it("shows fast mode on and names the graphics chip", async () => {
    Object.defineProperty(window, "crossOriginIsolated", { value: true, configurable: true });
    gpuWith({ vendor: "qualcomm", architecture: "adreno-7xx" });
    voices.storageUsed.mockResolvedValue(null);
    render(<VoiceTestPage />);
    expect(await screen.findByText(/fast mode on · graphics chip: qualcomm adreno-7xx/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reload the page" })).toBeNull();
    expect(screen.queryByText(/this app stores/)).toBeNull();
    expect((screen.getByRole("option", { name: /Graphics chip/ }) as HTMLOptionElement).disabled).toBe(false);
  });

  it("says there is no graphics chip access when the browser gives none", async () => {
    Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => null }, configurable: true });
    render(<VoiceTestPage />);
    expect(await screen.findByText(/no graphics chip access/)).toBeTruthy();
    Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => Promise.reject(new Error("blocked")) }, configurable: true });
    render(<VoiceTestPage />);
    await waitFor(() => expect(screen.getAllByText(/no graphics chip access/)).toHaveLength(2));
  });

  it("downloads the voice with progress, reads each sentence and judges it fast enough", async () => {
    let finish!: (s: ReturnType<typeof speaker>) => void;
    voices.loadPhonon.mockImplementation((_device: string, _voice: string, onProgress: (p: { loaded: number; total: number }) => void) => {
      onProgress({ loaded: 21e6, total: 65e6 });
      return new Promise((r) => (finish = r));
    });
    render(<VoiceTestPage />);
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "6PWnV0Nq4wu7RVBT" } });
    sample("A short one here. And then another sentence that runs well past forty characters.");
    go();
    expect(voices.loadPhonon.mock.calls[0][0]).toBe("cpu");
    expect(voices.loadPhonon.mock.calls[0][1]).toBe("6PWnV0Nq4wu7RVBT");
    expect(voices.loadPhonon.mock.calls[0][3]).toBeNull();
    expect(await screen.findByText("Downloading the voice: 21 MB of 65 MB")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy();

    const fast = speaker(500);
    await act(async () => finish(fast));
    const result = await screen.findByRole("region", { name: "Result" });
    expect(within(result).getByText(/Fast enough: .*12\.6×/)).toBeTruthy();
    expect(within(result).getByText("Waited 0.5 s for the first sentence.")).toBeTruthy();
    expect(screen.getByText("A short one here.")).toBeTruthy();
    expect(screen.getByText("And then another sentence that runs well…")).toBeTruthy();
    // The second sentence is queued to start right as the first ends: no gap.
    expect(FakeAudioContext.last.starts).toEqual([0.5, 0.5 + 1.7]);
    expect(screen.getByText("Phonon 31M · Maeve (UK, female) · processor, 3 threads")).toBeTruthy();

    // A second try with the same voice doesn't load it again.
    go();
    await waitFor(() => expect(fast.make).toHaveBeenCalledTimes(4));
    expect(voices.loadPhonon).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getAllByText(/^Phonon 31M · Maeve/)).toHaveLength(2));
  });

  it("runs on the graphics chip and calls a slow voice too slow, with its gaps", async () => {
    gpuWith(undefined);
    voices.loadPhonon.mockImplementation(async (_d: string, _v: string, onProgress: (p: { loaded: number; total: number }) => void) => {
      onProgress({ loaded: 0, total: 0 });
      return speaker(3000, "graphics chip");
    });
    render(<VoiceTestPage />);
    await screen.findByText(/unknown chip/);
    fireEvent.change(screen.getByLabelText("Run on"), { target: { value: "webgpu" } });
    sample("One two three four five. Six seven eight nine ten.");
    go();
    const result = await screen.findByRole("region", { name: "Result" });
    expect(voices.loadPhonon.mock.calls[0][0]).toBe("webgpu");
    expect(within(result).getByText(/Too slow/)).toBeTruthy();
    expect(within(result).getByText("Waited 3.0 s for the first sentence; 0.6 s of gaps after that.")).toBeTruthy();
    expect(screen.getByText("0.6 s")).toBeTruthy();
    expect(screen.getByText(/^Phonon 31M · Everly \(US, female, soft\) · graphics chip$/)).toBeTruthy();
  });

  it("says plainly when the voice fails to load", async () => {
    voices.loadPhonon.mockRejectedValue(new Error("no WebAssembly"));
    render(<VoiceTestPage />);
    go();
    expect((await screen.findByRole("alert")).textContent).toBe("That voice didn't work here: no WebAssembly");
    expect(FakeAudioContext.last.closed).toBe(true);
    voices.loadPhonon.mockRejectedValue("odd");
    go();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("That voice didn't work here: odd"));
  });

  it("stops while downloading or reading without showing a result", async () => {
    let finish!: (s: ReturnType<typeof speaker>) => void;
    voices.loadPhonon.mockImplementation(() => new Promise((r) => (finish = r)));
    render(<VoiceTestPage />);
    go();
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(FakeAudioContext.last.closed).toBe(true);
    await act(async () => finish(speaker(10)));
    expect(screen.queryByRole("region", { name: "Result" })).toBeNull();

    // Stopped part way through making a sentence.
    let made!: () => void;
    const slow = {
      info: "processor, 1 thread",
      make: vi.fn(() => new Promise<{ arrayBuffer: () => Promise<ArrayBuffer> }>((r) => (made = () => r({ arrayBuffer: async () => new ArrayBuffer(8) })))),
    };
    voices.loadPhonon.mockResolvedValue(slow);
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "0zLApsZfVLLNaEGl" } });
    go();
    expect(await screen.findByText("Reading… sentence 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await act(async () => made());
    expect(screen.queryByRole("region", { name: "Result" })).toBeNull();
    expect(screen.getByRole("button", { name: "Download and test" })).toBeTruthy();
  });

  it("does nothing without text", () => {
    render(<VoiceTestPage />);
    sample("   ");
    go();
    expect(voices.loadPhonon).not.toHaveBeenCalled();
  });

  it("plays the same text with the phone's own voice for comparison", () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    vi.stubGlobal("speechSynthesis", { speak, cancel });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    render(<VoiceTestPage />);
    sample("First one. Second one.");
    fireEvent.click(screen.getByRole("button", { name: "Hear the phone voice" }));
    expect(cancel).toHaveBeenCalled();
    expect(speak.mock.calls.map((c) => c[0].text)).toEqual(["First one.", "Second one."]);
  });

  it("says when there is no phone voice to compare with", () => {
    render(<VoiceTestPage />);
    fireEvent.click(screen.getByRole("button", { name: "Hear the phone voice" }));
    expect(screen.getByRole("alert").textContent).toBe("This browser has no speech engine.");
  });

  it("deletes downloaded voices and shows the space now used", async () => {
    voices.loadPhonon.mockResolvedValue(speaker(10));
    render(<VoiceTestPage />);
    await screen.findByText(/stores 5 MB/);
    voices.storageUsed.mockResolvedValue(1e6);
    fireEvent.click(screen.getByRole("button", { name: "Delete downloaded voices" }));
    expect(await screen.findByText(/stores 1 MB/)).toBeTruthy();
    expect(voices.deleteModels).toHaveBeenCalled();
    // A forgotten voice is loaded again on the next try.
    sample("Hi.");
    go();
    await screen.findByRole("region", { name: "Result" });
    go();
    await waitFor(() => expect(screen.getAllByText(/^Phonon 31M · Everly/)).toHaveLength(2));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete downloaded voices" })));
    go();
    await waitFor(() => expect(voices.loadPhonon).toHaveBeenCalledTimes(2));
  });

  it("keeps model files picked on the phone, says what is missing, and reads with them", async () => {
    voices.loadPhonon.mockResolvedValue(speaker(10));
    render(<VoiceTestPage />);
    const own = screen.getByRole("option", { name: "Your model files (pick them below first)" }) as HTMLOptionElement;
    expect(own.disabled).toBe(true);
    const pick = (...names: string[]) =>
      act(async () => {
        fireEvent.change(screen.getByLabelText("Pick model files"), { target: { files: names.map((n) => new File(["x".repeat(22e5)], n)) } });
      });

    await pick("model.q8.gguf", "README.md");
    expect(screen.getByText("Still needed: config.json, tokenizer.json. Pick all the files together.")).toBeTruthy();
    expect(voices.saveModelFiles).not.toHaveBeenCalled();

    await pick("model.q8.gguf", "config.json", "tokenizer.json", "default-voice.safetensors");
    expect(screen.getByText("Saved on this phone: 2 MB model and its voice.")).toBeTruthy();
    const saved = voices.saveModelFiles.mock.calls[0] as unknown as [Record<string, File>];
    expect(Object.fromEntries(Object.entries(saved[0]).map(([k, f]) => [k, f.name]))).toEqual({
      weights: "model.q8.gguf",
      config: "config.json",
      tokenizer: "tokenizer.json",
      voice: "default-voice.safetensors",
    });
    expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("own");

    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "" } });
    sample("Hi.");
    go();
    expect(await screen.findByText("Your model files · Default (US, female) · processor, 3 threads")).toBeTruthy();
    expect(voices.loadPhonon.mock.calls[0][3]).toBe(saved[0]);

    // Back to the Hub model, then new files: the next try loads them afresh.
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "31m" } });
    go();
    await waitFor(() => expect(voices.loadPhonon).toHaveBeenCalledTimes(2));
    expect(voices.loadPhonon.mock.calls[1][3]).toBeNull();
    await screen.findByText(/^Phonon 31M · Default/);
    await pick("model.q8.gguf", "config.json", "tokenizer.json");
    expect(screen.getByText("Saved on this phone: 2 MB model.")).toBeTruthy();
    go();
    await waitFor(() => expect(voices.loadPhonon).toHaveBeenCalledTimes(3));
  });

  it("starts on model files saved earlier, and forgets them with the downloaded voices", async () => {
    const files = { weights: new Blob(["x".repeat(14e5)]), config: new Blob(["c"]), tokenizer: new Blob(["t"]) };
    voices.loadModelFiles.mockResolvedValue(files);
    render(<VoiceTestPage />);
    expect(await screen.findByRole("option", { name: "Your model files (1 MB)" })).toBeTruthy();
    expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("own");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete downloaded voices" })));
    expect((screen.getByLabelText("Model") as HTMLSelectElement).value).toBe("31m");
    expect(screen.getByRole("option", { name: "Your model files (pick them below first)" })).toBeTruthy();
  });

  it("picks nothing when the picker is closed empty", async () => {
    render(<VoiceTestPage />);
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Pick model files"), { target: { files: null } });
    });
    expect(screen.getByText(/Still needed: model.q8.gguf/)).toBeTruthy();
  });
});
