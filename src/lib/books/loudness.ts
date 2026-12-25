// Louder clips, and the beep heard when a sentence is marked from the car (no "use client"). The samples
// themselves are changed: Web Audio could fall silent with the screen locked, a plain clip doesn't.

const GAIN = 2.2;
const KNEE = 0.6; // up to here a sample is only made louder; above it is bent towards full, so it doesn't crackle

const bend = (x: number) => {
  const v = Math.abs(x * GAIN);
  return Math.sign(x) * (v <= KNEE ? v : KNEE + (1 - KNEE) * Math.tanh((v - KNEE) / (1 - KNEE)));
};

/** A voice clip made louder. Only the 16-bit WAV the voice makes (44-byte header) is changed; anything else comes back as it was. */
export async function louder(clip: Blob): Promise<Blob> {
  if (clip.size <= 44) return clip;
  const v = new DataView(await clip.arrayBuffer());
  const tag = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(at + i)));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE" || tag(36) !== "data" || v.getUint16(20, true) !== 1 || v.getUint16(34, true) !== 16) return clip;
  const end = Math.min(v.byteLength, 44 + v.getUint32(40, true));
  for (let at = 44; at + 2 <= end; at += 2) v.setInt16(at, Math.round(bend(v.getInt16(at, true) / 32768) * 32767), true);
  return new Blob([v.buffer as ArrayBuffer], { type: clip.type });
}

const RATE = 16_000;
const BEEP_MS = 160;

/** A short, soft-edged beep as a WAV clip. */
export function beepClip(): Blob {
  const n = (RATE * BEEP_MS) / 1000;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  put(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  put(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const edge = Math.min(1, i / 160, (n - i) / 800);
    v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 880 * i) / RATE) * edge * 0.6 * 32767, true);
  }
  return new Blob([v.buffer], { type: "audio/wav" });
}

let beeper: HTMLAudioElement | null = null;

/** Beeps once on an <audio> of its own, over the voice. */
export function beep(): void {
  if (typeof Audio !== "function") return;
  try {
    beeper ??= new Audio(URL.createObjectURL(beepClip()));
    beeper.currentTime = 0;
    void beeper.play()?.catch(() => {}); // a browser that won't: the mark is kept all the same
  } catch {
    // No sound here.
  }
}
