// Adds silence to the end of a WAV clip (no "use client"). The pause between paragraphs is part of the
// audio, not a timer: a browser holds timers back while the screen is locked.
export async function withSilence(clip: Blob, ms: number): Promise<Blob> {
  if (!(ms > 0) || clip.size < 44) return clip;
  const head = new DataView(await clip.slice(0, 4096).arrayBuffer());
  const tag = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => head.getUint8(at + i)));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return clip;
  let align = 0;
  let rate = 0;
  for (let at = 12; at + 8 <= head.byteLength; ) {
    const size = head.getUint32(at + 4, true);
    if (tag(at) === "fmt " && at + 24 <= head.byteLength) {
      rate = head.getUint32(at + 12, true);
      align = head.getUint16(at + 20, true);
      if (head.getUint16(at + 22, true) === 8) return clip; // zero isn't silence in 8-bit sound
    }
    if (tag(at) === "data") {
      const start = at + 8;
      // Only a clip whose sound runs to the end of the file can be added to.
      if (!align || !rate || start + size !== clip.size) return clip;
      const extra = Math.round((rate * ms) / 1000) * align;
      const header = new DataView(await clip.slice(0, start).arrayBuffer());
      header.setUint32(4, clip.size + extra - 8, true);
      header.setUint32(at + 4, size + extra, true);
      return new Blob([header.buffer as ArrayBuffer, clip.slice(start), new ArrayBuffer(extra)], { type: clip.type });
    }
    at += 8 + size + (size % 2);
  }
  return clip;
}
