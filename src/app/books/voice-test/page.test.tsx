// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

// The real loaders fetch libraries from CDNs; here each voice is a fake that "takes" a set time per sentence.
const voices = vi.hoisted(() => ({
  loadPiper: vi.fn(),
  loadKokoro: vi.fn(),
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
const speaker = (ms: number) => ({
  make: vi.fn(async (text: string) => {
    clock += ms;
    return { arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  }),
});

beforeEach(() => {
  clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  voices.loadPiper.mockReset();
  voices.loadKokoro.mockReset();
  voices.storageUsed.mockResolvedValue(5e6);
});
// A browser whose WebGPU adapter reports this chip and these features.
const gpuWith = (info: object | undefined, features: string[]) =>
  Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => ({ info, features: new Set(features) }) }, configurable: true });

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
    expect(screen.getByRole("link", { name: /Library/ }).getAttribute("href")).toBe("/books");
    expect(await screen.findByText(/fast mode off · no graphics chip access · this app stores 5 MB/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload the page" })).toBeTruthy();
    // Kokoro's graphics-chip setups can't be picked without WebGPU.
    fireEvent.click(screen.getByRole("button", { name: "Kokoro (more natural)" }));
    const options = screen.getAllByRole("option", { name: /Graphics chip/ }) as HTMLOptionElement[];
    expect(options).toHaveLength(4);
    expect(options.every((o) => o.disabled)).toBe(true);
    expect((screen.getByRole("option", { name: /Phone processor/ }) as HTMLOptionElement).disabled).toBe(false);
  });

  it("shows fast mode on and names the graphics chip and its half precision", async () => {
    Object.defineProperty(window, "crossOriginIsolated", { value: true, configurable: true });
    gpuWith({ vendor: "qualcomm", architecture: "adreno-7xx" }, ["shader-f16"]);
    voices.storageUsed.mockResolvedValue(null);
    render(<VoiceTestPage />);
    expect(await screen.findByText(/fast mode on · graphics chip: qualcomm adreno-7xx, half precision yes/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reload the page" })).toBeNull();
    expect(screen.queryByText(/this app stores/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Kokoro (more natural)" }));
    expect((screen.getAllByRole("option", { name: /Graphics chip/ }) as HTMLOptionElement[]).every((o) => !o.disabled)).toBe(true);
  });

  it("offers only full-precision graphics setups without half precision", async () => {
    gpuWith({ description: "Mali-G68" }, []);
    render(<VoiceTestPage />);
    expect(await screen.findByText(/graphics chip: Mali-G68, half precision no/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kokoro (more natural)" }));
    const disabled = (id: string) => (screen.getByRole("option", { name: id }) as HTMLOptionElement).disabled;
    expect(disabled("Graphics chip, small model (about 92 MB)")).toBe(false);
    expect(disabled("Graphics chip, half precision (about 163 MB)")).toBe(true);
    expect(disabled("Graphics chip, compact half precision (about 155 MB)")).toBe(true);
  });

  it("says there is no graphics chip access when the browser gives none", async () => {
    Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => null }, configurable: true });
    render(<VoiceTestPage />);
    expect(await screen.findByText(/no graphics chip access/)).toBeTruthy();
    Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => Promise.reject(new Error("blocked")) }, configurable: true });
    render(<VoiceTestPage />);
    await waitFor(() => expect(screen.getAllByText(/no graphics chip access/)).toHaveLength(2));
  });

  it("downloads a Piper voice with progress, reads each sentence and judges it fast enough", async () => {
    let finish!: (s: ReturnType<typeof speaker>) => void;
    voices.loadPiper.mockImplementation((_id: string, onProgress: (p: { loaded: number; total: number }) => void) => {
      onProgress({ loaded: 21e6, total: 63e6 });
      return new Promise((r) => (finish = r));
    });
    render(<VoiceTestPage />);
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "en_GB-alba-medium" } });
    sample("A short one here. And then another sentence that runs well past forty characters.");
    go();
    expect(voices.loadPiper.mock.calls[0][0]).toBe("en_GB-alba-medium");
    expect(await screen.findByText("Downloading the voice: 21 MB of 63 MB")).toBeTruthy();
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
    expect(screen.getByText(/^Piper · Alba \(UK, female\)$/)).toBeTruthy();

    // A second try with the same voice doesn't download it again.
    go();
    await waitFor(() => expect(fast.make).toHaveBeenCalledTimes(4));
    expect(voices.loadPiper).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getAllByText(/^Piper · Alba/)).toHaveLength(2));
  });

  it("runs Kokoro with the chosen voice and setup and calls a slow one too slow, with its gaps", async () => {
    gpuWith(undefined, []);
    voices.loadKokoro.mockImplementation(async (_setup, _voice, onProgress: (p: { loaded: number; total: number }) => void) => {
      onProgress({ loaded: 0, total: 0 });
      return speaker(3000);
    });
    render(<VoiceTestPage />);
    fireEvent.click(screen.getByRole("button", { name: "Kokoro (more natural)" }));
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "bf_emma" } });
    await screen.findByText(/unknown chip/);
    fireEvent.change(screen.getByLabelText("Run on"), { target: { value: "webgpu-q8" } });
    sample("One two three four five. Six seven eight nine ten.");
    go();
    const result = await screen.findByRole("region", { name: "Result" });
    expect(voices.loadKokoro.mock.calls[0].slice(0, 2)).toEqual([expect.objectContaining({ device: "webgpu", dtype: "q8" }), "bf_emma"]);
    expect(within(result).getByText(/Too slow/)).toBeTruthy();
    expect(within(result).getByText("Waited 3.0 s for the first sentence; 0.6 s of gaps after that.")).toBeTruthy();
    expect(screen.getByText("0.6 s")).toBeTruthy();
    expect(screen.getByText(/^Kokoro · Emma \(UK, female\) · Graphics chip, small model$/)).toBeTruthy();
  });

  it("names the processor setup in Kokoro's label", async () => {
    voices.loadKokoro.mockResolvedValue(speaker(100));
    render(<VoiceTestPage />);
    fireEvent.click(screen.getByRole("button", { name: "Kokoro (more natural)" }));
    sample("Hi there.");
    go();
    expect(await screen.findByText(/^Kokoro · Heart \(US, female\) · Phone processor, small model$/)).toBeTruthy();
  });

  it("says plainly when a voice fails to load", async () => {
    voices.loadPiper.mockRejectedValue(new Error("no WebAssembly"));
    render(<VoiceTestPage />);
    go();
    expect((await screen.findByRole("alert")).textContent).toBe("That voice didn't work here: no WebAssembly");
    expect(FakeAudioContext.last.closed).toBe(true);
    voices.loadPiper.mockRejectedValue("odd");
    go();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("That voice didn't work here: odd"));
  });

  it("stops while downloading or reading without showing a result", async () => {
    let finish!: (s: ReturnType<typeof speaker>) => void;
    voices.loadPiper.mockImplementation(() => new Promise((r) => (finish = r)));
    render(<VoiceTestPage />);
    go();
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(FakeAudioContext.last.closed).toBe(true);
    await act(async () => finish(speaker(10)));
    expect(screen.queryByRole("region", { name: "Result" })).toBeNull();

    // Stopped part way through making a sentence.
    let made!: () => void;
    const slow = { make: vi.fn(() => new Promise<{ arrayBuffer: () => Promise<ArrayBuffer> }>((r) => (made = () => r({ arrayBuffer: async () => new ArrayBuffer(8) })))) };
    voices.loadPiper.mockResolvedValue(slow);
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "en_US-lessac-medium" } });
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
    expect(voices.loadPiper).not.toHaveBeenCalled();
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
    voices.loadPiper.mockResolvedValue(speaker(10));
    render(<VoiceTestPage />);
    await screen.findByText(/stores 5 MB/);
    voices.storageUsed.mockResolvedValue(1e6);
    fireEvent.click(screen.getByRole("button", { name: "Delete downloaded voices" }));
    expect(await screen.findByText(/stores 1 MB/)).toBeTruthy();
    expect(voices.deleteModels).toHaveBeenCalled();
    // A forgotten voice is downloaded again on the next try.
    sample("Hi.");
    go();
    await screen.findByRole("region", { name: "Result" });
    go();
    await waitFor(() => expect(screen.getAllByText(/^Piper · HFC/)).toHaveLength(2));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete downloaded voices" })));
    go();
    await waitFor(() => expect(voices.loadPiper).toHaveBeenCalledTimes(2));
  });
});
