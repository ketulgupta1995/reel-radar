// Waiting without the wait, for tests of code that acts after a delay.
import { vi } from "vitest";

// Runs `start`, then what it set to happen within `ms`, at once and in order. A timer `start` cleared doesn't run, and one
// longer than `ms` stays a real timer, so a delay that grows past `ms` still fails the test.
export function pass(ms: number, start: () => void) {
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  const due = new Map<unknown, { at: number; run: () => void }>();
  let id = 0;
  const set = vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: (...a: unknown[]) => void, delay = 0, ...args: unknown[]) => {
    if (!delay || delay > ms) return realSet(fn, delay, ...args);
    due.set(--id, { at: delay, run: () => fn(...args) });
    return id;
  }) as unknown as typeof setTimeout);
  const clear = vi.spyOn(globalThis, "clearTimeout").mockImplementation((t) => {
    if (!due.delete(t)) realClear(t);
  });
  try {
    start();
    for (const [key, timer] of [...due].sort((a, b) => a[1].at - b[1].at)) if (due.delete(key)) timer.run();
  } finally {
    set.mockRestore();
    clear.mockRestore();
  }
}

// For the rest of the test, a timer of exactly `ms` runs at once: a retry's pause, say, set somewhere inside async work.
export function skipDelay(ms: number) {
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: (...a: unknown[]) => void, delay?: number, ...args: unknown[]) => real(fn, delay === ms ? 0 : delay, ...args)) as unknown as typeof setTimeout);
}
