// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { loadFocusSound, noiseSamples, saveFocusSound, useSoundWhile } from "./focusSound";

const made: FakeAudio[] = [];
class FakeAudio {
  sampleRate = 1000;
  currentTime = 0;
  destination = {};
  resume = vi.fn();
  close = vi.fn();
  constructor() {
    made.push(this);
  }
  createBuffer = (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) });
  createBufferSource = () => ({ connect: (n: unknown) => n, start: vi.fn() });
  createGain = () => ({ gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }, connect: (n: unknown) => n });
}
afterEach(() => {
  made.length = 0;
  vi.unstubAllGlobals();
});

describe("focus sounds", () => {
  it("are off until switched on, and survive a broken setting", () => {
    expect(loadFocusSound()).toEqual({ on: false, kind: "rain" });
    localStorage.setItem("reel-radar-planner-focus-sound", "{oops");
    expect(loadFocusSound().on).toBe(false);
    saveFocusSound({ on: true, kind: "white" });
    expect(loadFocusSound()).toEqual({ on: true, kind: "white" });
  });

  it("stay within range, make sound, and join up where they loop", () => {
    for (const kind of ["rain", "white"] as const) {
      const s = noiseSamples(kind, 8000, 1000);
      expect(s).toHaveLength(8000);
      expect(s.every((v) => v >= -1 && v <= 1)).toBe(true);
      expect(s.some((v) => Math.abs(v) > 0.05)).toBe(true);
    }
    // A slowly rising input makes the seam visible: the start picks up where the end left off.
    let n = 0;
    const ramp = noiseSamples("white", 100, 20, () => n++ / 200);
    expect(Math.abs(ramp[0] - ramp[99])).toBeLessThan(0.02);
  });

  it("play only while focusing, and only when switched on and not quiet", () => {
    vi.stubGlobal("AudioContext", FakeAudio);
    const { rerender } = renderHook(({ on }) => useSoundWhile(on), { initialProps: { on: true } });
    expect(made).toHaveLength(0);
    act(() => saveFocusSound({ on: true, kind: "rain" }));
    expect(made).toHaveLength(1);
    window.dispatchEvent(new Event("pointerdown"));
    expect(made[0].resume).toHaveBeenCalled();
    act(() => saveFocusSound({ on: true, kind: "white" }));
    expect(made).toHaveLength(2);
    expect(made[0].close).toHaveBeenCalled();
    act(() => saveFocusSound({ on: true, kind: "quiet" }));
    expect(made).toHaveLength(2);
    expect(made[1].close).toHaveBeenCalled();
    act(() => saveFocusSound({ on: true, kind: "rain" }));
    rerender({ on: false });
    expect(made[2].close).toHaveBeenCalled();
  });

  it("do nothing in a browser without audio", () => {
    saveFocusSound({ on: true, kind: "rain" });
    expect(() => renderHook(() => useSoundWhile(true)).unmount()).not.toThrow();
  });
});
