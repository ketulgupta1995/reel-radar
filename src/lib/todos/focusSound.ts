"use client";

import { useEffect, useState } from "react";

// A steady sound while focusing, made in the browser (no file to download). Off until it's switched on in Settings, and kept
// on this device only.

export type SoundKind = "rain" | "white" | "quiet"; // quiet: switched on, but silent for now
export type FocusSound = { on: boolean; kind: SoundKind };
export const SOUNDS: { id: SoundKind; label: string }[] = [
  { id: "rain", label: "Rain" },
  { id: "white", label: "White noise" },
  { id: "quiet", label: "Quiet" },
];
const KEY = "reel-radar-planner-focus-sound";
const EVENT = "planner-focus-sound";
const DEFAULT: FocusSound = { on: false, kind: "rain" };

export function loadFocusSound(): FocusSound {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as Partial<FocusSound> | null;
    return { on: saved?.on === true, kind: SOUNDS.find((s) => s.id === saved?.kind)?.id ?? DEFAULT.kind };
  } catch {
    return DEFAULT;
  }
}

export function saveFocusSound(next: FocusSound): void {
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
}

export function useFocusSound(): FocusSound {
  const [sound, setSound] = useState(DEFAULT);
  useEffect(() => {
    const read = () => setSound(loadFocusSound());
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);
  return sound;
}

// `length` samples (-1 to 1) that loop without a click: the end is faded into the start.
export function noiseSamples(kind: "rain" | "white", length: number, rate: number, random = Math.random): Float32Array {
  const fade = Math.min(Math.floor(rate / 2), Math.floor(length / 2));
  const raw = new Float32Array(length + fade);
  if (kind === "white") for (let i = 0; i < raw.length; i++) raw[i] = (random() * 2 - 1) * 0.35;
  else {
    // A soft low hiss, with drops on top: short bursts that die away, some near and most far.
    let low = 0;
    let drop = 0;
    const decay = Math.exp(-1 / (rate * 0.004));
    for (let i = 0; i < raw.length; i++) {
      const n = random() * 2 - 1;
      low += (n - low) * 0.12;
      if (random() < 90 / rate) drop = Math.max(drop, 0.1 + 0.5 * random() ** 3);
      raw[i] = Math.max(-1, Math.min(1, low * 0.7 + n * 0.06 + n * drop));
      drop *= decay;
    }
  }
  const out = raw.slice(0, length);
  for (let i = 0; i < fade; i++) out[i] = raw[i] * Math.sqrt(i / fade) + raw[length + i] * Math.sqrt(1 - i / fade);
  return out.map((v) => Math.max(-1, Math.min(1, v)));
}

const LOOP = 8; // seconds
const VOLUME = 0.5; // the device's own volume does the rest

// Plays until the function it returns is called. A page that was only just loaded may not play before it's touched, so the
// sound then starts at the first tap or key.
export function playSound(kind: "rain" | "white"): () => void {
  if (typeof AudioContext === "undefined") return () => {};
  const ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * LOOP, ctx.sampleRate);
  buffer.getChannelData(0).set(noiseSamples(kind, buffer.length, ctx.sampleRate));
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(VOLUME, ctx.currentTime + 1);
  source.connect(gain).connect(ctx.destination);
  source.start();
  const wake = () => void ctx.resume();
  const events = ["pointerdown", "keydown"] as const;
  for (const e of events) window.addEventListener(e, wake, { once: true });
  return () => {
    for (const e of events) window.removeEventListener(e, wake);
    void ctx.close();
  };
}

// Sound for as long as a focus session runs, on every tab of the planner.
export function useSoundWhile(focusing: boolean): void {
  const { on, kind } = useFocusSound();
  const playing = focusing && on && kind !== "quiet" ? kind : null;
  useEffect(() => (playing ? playSound(playing) : undefined), [playing]);
}
