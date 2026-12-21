"use client";

import { fileOnDevice } from "./books";
import { epubCover } from "./epub";
import { isPdf } from "./pdf";

// Book covers, read once from each EPUB on this device and kept in their own IndexedDB database (never
// synced: no database writes). A book with no cover (a PDF, an article, an EPUB without one) is kept as
// NONE so its file isn't read again.
const DB = "book-covers";
const STORE = "covers";
const NONE = "none";
type Kept = { type: string; data: ArrayBuffer }; // bytes rather than a Blob: plain data stores everywhere

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(d.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    d.close();
  }
}

/** The book's cover from this device (read from its file the first time), or null for a drawn tile. */
export async function coverOf(id: string): Promise<Blob | null> {
  try {
    const kept = await run<Kept | typeof NONE | undefined>("readonly", (s) => s.get(id));
    if (kept !== undefined) return kept === NONE ? null : new Blob([kept.data], { type: kept.type });
    const bytes = await fileOnDevice(id);
    if (!bytes) return null; // not on this device (yet): try again another time
    const cover = isPdf(bytes) ? null : await epubCover(bytes);
    const keep: Kept | typeof NONE = cover ? { type: cover.type, data: await cover.arrayBuffer() } : NONE;
    await run("readwrite", (s) => s.put(keep, id));
    return cover;
  } catch {
    return null;
  }
}

/** A picture for the lock screen and the car display: the book's cover, else its tile drawn with the
 * title (where the browser can draw off screen), else null. */
export async function artworkOf(id: string, title: string): Promise<Blob | null> {
  const cover = await coverOf(id);
  if (cover) return cover;
  try {
    if (typeof OffscreenCanvas === "undefined") return null;
    const canvas = new OffscreenCanvas(512, 512);
    const g = canvas.getContext("2d");
    if (!g) return null;
    g.fillStyle = `hsl(${tileHue(title)} 35% 30%)`;
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = "rgba(255,255,255,0.92)";
    g.font = "900 52px Archivo, system-ui, sans-serif";
    const words = title.split(/\s+/);
    const lines: string[] = [];
    for (const w of words) {
      const last = lines[lines.length - 1];
      if (last !== undefined && g.measureText(`${last} ${w}`).width < 440) lines[lines.length - 1] = `${last} ${w}`;
      else lines.push(w);
    }
    lines.slice(0, 5).forEach((line, i, shown) => g.fillText(line, 36, 512 - 40 - (shown.length - 1 - i) * 62));
    return await canvas.convertToBlob({ type: "image/png" });
  } catch {
    return null;
  }
}

/** A drawn tile's colour, the same for the same title. */
export function tileHue(title: string): number {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
