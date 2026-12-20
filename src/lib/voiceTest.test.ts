import { describe, expect, it } from "vitest";
import { gpuName, judge, KOKORO_SETUPS, seconds, Timing } from "./voiceTest";

const row = (makeMs: number, audioMs: number, waitMs = 0): Timing => ({ text: "x", makeMs, audioMs, waitMs });

describe("judge", () => {
  it("has nothing to say without sentences", () => {
    expect(judge([])).toBeNull();
  });

  it("calls a voice good when it keeps well ahead with no gaps, leaving out the warm-up", () => {
    const v = judge([row(5000, 1000, 5000), row(1000, 3000), row(1000, 2000, 100)])!;
    expect(v.level).toBe("good");
    expect(v.speed).toBeCloseTo(2.5);
    expect(v.startMs).toBe(5000);
    expect(v.gaps).toBe(0);
    expect(v.summary).toMatch(/Fast enough: .*2\.5×/);
  });

  it("is borderline when it only just keeps up, counting the gaps", () => {
    const v = judge([row(500, 1000, 500), row(1000, 1100, 400)])!;
    expect(v.level).toBe("borderline");
    expect(v.gaps).toBe(1);
    expect(v.gapMs).toBe(400);
    expect(v.summary).toMatch(/Expect 1 gap on/);
    expect(judge([row(1, 1), row(1000, 1100, 400), row(1000, 1100, 300)])!.summary).toMatch(/2 gaps/);
  });

  it("is borderline when fast but with a gap", () => {
    expect(judge([row(1, 1), row(1000, 3000, 600)])!.level).toBe("borderline");
  });

  it("is too slow below reading speed", () => {
    const v = judge([row(6000, 700, 6000), row(4000, 2000, 1500)])!;
    expect(v.level).toBe("slow");
    expect(v.summary).toMatch(/Too slow: .*0\.5×/);
  });

  it("judges a single sentence on itself, and an instant one as infinitely fast", () => {
    expect(judge([row(500, 1000, 500)])!.speed).toBe(2);
    expect(judge([row(0, 1000)])!.summary).toMatch(/∞×/);
  });
});

it("formats seconds", () => {
  expect(seconds(1234)).toBe("1.2 s");
});

it("names a graphics chip from what the browser reports", () => {
  expect(gpuName({ vendor: "qualcomm", architecture: "adreno-7xx" })).toBe("qualcomm adreno-7xx");
  expect(gpuName({ vendor: "arm" })).toBe("arm");
  expect(gpuName({ description: "Mali-G68" })).toBe("Mali-G68");
  expect(gpuName(undefined)).toBe("unknown chip");
});

it("offers each Kokoro setup once, with half precision only on the graphics chip", () => {
  expect(new Set(KOKORO_SETUPS.map((s) => s.id)).size).toBe(KOKORO_SETUPS.length);
  expect(KOKORO_SETUPS.filter((s) => s.f16).every((s) => s.device === "webgpu")).toBe(true);
});
