// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadListening } from "./booksDoc";
import { trackListening } from "./listenClock";

// A media element whose time and paused state a test moves by hand.
class Media extends EventTarget {
  currentTime = 0;
  paused = false;
  playbackRate = 1;
  at(t: number) {
    this.currentTime = t;
    this.dispatchEvent(new Event("timeupdate"));
  }
}
const total = () => Object.values(loadListening()).reduce((a, b) => a + b, 0);

afterEach(() => vi.useRealTimers());

describe("trackListening", () => {
  it("counts real playing time, saving every 15 seconds and when it pauses", () => {
    const m = new Media();
    const stop = trackListening(m as unknown as HTMLMediaElement);
    for (let t = 1; t <= 14; t++) m.at(t);
    expect(total()).toBe(0); // not saved yet
    m.at(15);
    m.at(16);
    expect(total()).toBe(15);
    m.dispatchEvent(new Event("pause"));
    expect(total()).toBe(16);
    stop();
  });

  it("skips seeks, new clips and time while paused, and counts sped-up time as less", () => {
    const m = new Media();
    const stop = trackListening(m as unknown as HTMLMediaElement);
    m.at(1);
    m.at(30); // a seek forward
    m.dispatchEvent(new Event("seeking"));
    m.currentTime = 0;
    m.dispatchEvent(new Event("emptied")); // the next clip
    m.at(1);
    m.paused = true;
    m.at(1.5);
    m.paused = false;
    m.playbackRate = 2;
    m.at(2.5);
    m.dispatchEvent(new Event("loadedmetadata"));
    stop();
    expect(total()).toBe(1 + 1 + 0.5); // 1 s, then the new clip's 1 s, then 1 s at 2× = 0.5 s
    m.at(5); // stopped: no longer counted
    m.dispatchEvent(new Event("ended"));
    expect(total()).toBe(2.5);
  });
});
