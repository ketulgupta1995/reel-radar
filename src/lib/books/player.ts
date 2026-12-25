// The sentence player's state machine and the splitting of long sentences (pure; no "use client").
// Validated in the Android speech prototype: Android can still deliver an end event for a sentence that
// was cancelled, so every "speak this sentence" request has a run id and an end from an earlier run is
// ignored.

// Speeds offered for reading aloud and for recordings; − and + reach the ones between, RATE_STEP apart.
export const RATES = [0.75, 1, 1.25, 1.5, 2];
export const MIN_RATE = RATES[0];
export const MAX_RATE = RATES[RATES.length - 1];
const RATE_STEP = 0.05;

/** The speed one small step slower or faster. */
export const stepRate = (rate: number, by: -1 | 1) => Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round((rate + by * RATE_STEP) * 100) / 100));

/** The next offered speed below or above `rate`, which may lie between two of them. */
export const nextRate = (rate: number, by: -1 | 1) =>
  by === 1 ? (RATES.find((r) => r > rate) ?? MAX_RATE) : (RATES.filter((r) => r < rate).pop() ?? MIN_RATE);

export type PlayerStatus = "stopped" | "playing" | "paused" | "finished";
export type PlayerState = {
  status: PlayerStatus;
  index: number; // the current sentence
  count: number; // sentences in the loaded chapter
  runId: number; // bumped each time a sentence has to be spoken (again)
  key: string; // which chapter is loaded, so a stale position isn't saved against the wrong one
};

export type PlayerAction =
  | { type: "PLAY" }
  | { type: "PAUSE" }
  | { type: "ENDED"; runId: number }
  | { type: "RETRY"; runId: number }
  | { type: "JUMP"; index: number }
  | { type: "LOAD"; key: string; count: number; index: number; play: boolean };

export const initialPlayer = (): PlayerState => ({ status: "stopped", index: 0, count: 0, runId: 0, key: "" });

const clamp = (index: number, count: number) => Math.max(0, Math.min(count - 1, index));

export function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
  switch (action.type) {
    case "PLAY":
      if (!state.count) return state;
      return { ...state, status: "playing", index: state.status === "finished" ? 0 : state.index, runId: state.runId + 1 };
    case "PAUSE":
      return state.status === "playing" ? { ...state, status: "paused" } : state;
    case "ENDED": {
      if (state.status !== "playing" || action.runId !== state.runId) return state;
      const index = state.index + 1;
      return index >= state.count ? { ...state, status: "finished" } : { ...state, index, runId: state.runId + 1 };
    }
    case "RETRY":
      return state.status === "playing" && action.runId === state.runId ? { ...state, runId: state.runId + 1 } : state;
    case "JUMP": {
      if (!state.count) return state;
      const status = state.status === "finished" ? "paused" : state.status;
      return { ...state, status, index: clamp(action.index, state.count), runId: status === "playing" ? state.runId + 1 : state.runId };
    }
    case "LOAD": {
      const { key, count, play } = action;
      return { status: play && count ? "playing" : "stopped", index: clamp(action.index, count), count, runId: state.runId + 1, key };
    }
  }
}

export type Place = { chapter: number; sentence: number };

// The place `step` sentences on (negative = back), crossing into the next or previous chapter and
// stopping at the book's first and last sentence. `sizes` = sentences per chapter.
export function skipPlace(place: Place, step: number, sizes: number[]): Place {
  let { chapter, sentence } = place;
  let left = Math.abs(step);
  const dir = Math.sign(step);
  while (left > 0) {
    const room = dir > 0 ? sizes[chapter] - 1 - sentence : sentence;
    if (room >= left) return { chapter, sentence: sentence + dir * left };
    let next = chapter + dir;
    while (next >= 0 && next < sizes.length && !sizes[next]) next += dir;
    if (next < 0 || next >= sizes.length) return { chapter, sentence: sentence + dir * room };
    left -= room + 1;
    chapter = next;
    sentence = dir > 0 ? 0 : sizes[next] - 1;
  }
  return { chapter, sentence };
}

// Long sentences are read in pieces: a piece's clip has to be made before it plays, so shorter ones
// start sooner. (The limit dates from the phone's speech engine, which failed on 4,500 characters.)
export const SPEAK_LIMIT = 1000;

// A sentence as pieces short enough to speak, cut after a comma, semicolon or colon where possible.
export function chunkSentence(text: string, limit = SPEAK_LIMIT): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const head = rest.slice(0, limit);
    let cut = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf(": ")) + 1;
    if (cut < limit * 0.3) cut = head.lastIndexOf(" ") + 1;
    if (cut <= 0) cut = limit;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
