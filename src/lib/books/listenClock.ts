"use client";

import { addListening } from "./booksDoc";

const FLUSH_SECONDS = 15;
const MAX_STEP = 2; // a bigger jump between two timeupdates is a seek or a new clip, not listening

// Counts the time an <audio> element really plays (wall time, so 1.5× speed counts as less) into the
// listening stats, saving every FLUSH_SECONDS and whenever it pauses or ends. Returns the stop function.
export function trackListening(audio: HTMLMediaElement): () => void {
  let last = audio.currentTime;
  let pending = 0;
  const flush = () => {
    if (pending > 0) addListening(pending);
    pending = 0;
  };
  const onTime = () => {
    const step = audio.currentTime - last;
    last = audio.currentTime;
    if (audio.paused || !(step > 0 && step < MAX_STEP)) return;
    pending += step / (audio.playbackRate || 1);
    if (pending >= FLUSH_SECONDS) flush();
  };
  const restart = () => {
    last = audio.currentTime;
  };
  const events: [string, () => void][] = [
    ["timeupdate", onTime],
    ["seeking", restart],
    ["loadedmetadata", restart],
    ["emptied", restart],
    ["pause", flush],
    ["ended", flush],
  ];
  for (const [e, fn] of events) audio.addEventListener(e, fn);
  return () => {
    for (const [e, fn] of events) audio.removeEventListener(e, fn);
    flush();
  };
}
