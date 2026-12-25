// Photos, voice notes and files attached to list items (lib/todos/lists.ts) and tasks (Todo.media). Each one is uploaded once to
// /api/media/<id>, stored as its own doc, and served back with a long private cache, so a device
// downloads it at most once. Shared by the browser and the route.

export type MediaKind = "image" | "voice" | "file";
// name: a file's own name, shown on it (files only).
export type MediaRef = { id: string; kind: MediaKind; mime: string; size: number; seconds?: number; name?: string };

export const MEDIA_ID = /^[a-z0-9-]{8,64}$/;
export const MAX_MEDIA_BYTES = 1_500_000; // per file, after shrinking
export const MAX_VOICE_SECONDS = 120;
export const MAX_ITEM_MEDIA = 6;
export const MAX_NAME = 120;
export const MAX_DELETE = 500; // ids per bulk DELETE /api/media

// What the route accepts and serves back. Codec parameters ("audio/webm;codecs=opus") are dropped.
export const MEDIA_TYPES: Record<string, MediaKind> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/gif": "image",
  "audio/webm": "voice",
  "audio/ogg": "voice",
  "audio/mp4": "voice",
  "audio/mpeg": "voice",
  "application/pdf": "file",
  "text/plain": "file",
  "text/markdown": "file",
  "text/csv": "file",
};

// Text files are shown as plain text, never rendered; the route serves them sandboxed.
export const isText = (mime: string) => mime.startsWith("text/");

// Many browsers give .md and .csv files no type (or a different one), so a file's type comes from its
// name when it ends in one of these.
const BY_EXTENSION: Record<string, string> = { pdf: "application/pdf", txt: "text/plain", md: "text/markdown", markdown: "text/markdown", csv: "text/csv" };
export const FILE_ACCEPT = ".pdf,.txt,.md,.csv,application/pdf,text/plain,text/markdown,text/csv";
export function fileMime(file: { name?: string; type: string }): string {
  const ext = /\.([a-z]+)$/i.exec(file.name ?? "")?.[1]?.toLowerCase();
  return (ext && BY_EXTENSION[ext]) || baseMime(file.type);
}

// The well-formed refs in an untrusted list (a backup, a synced doc), at most MAX_ITEM_MEDIA.
export function cleanMedia(raw: unknown): MediaRef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is MediaRef => {
      const r = m as MediaRef | null;
      return !!r && typeof r.id === "string" && MEDIA_ID.test(r.id) && MEDIA_TYPES[r.mime] === r.kind && typeof r.size === "number" && (r.name === undefined || typeof r.name === "string");
    })
    .slice(0, MAX_ITEM_MEDIA)
    .map((r) => ({ id: r.id, kind: r.kind, mime: r.mime, size: r.size, ...(typeof r.seconds === "number" ? { seconds: r.seconds } : {}), ...(r.name ? { name: r.name.slice(0, MAX_NAME) } : {}) }));
}

export const baseMime = (type: string) => type.split(";")[0].trim().toLowerCase();

export const mediaUrl = (id: string) => `/api/media/${id}`;

// "820 KB", "1.4 MB".
export const fmtBytes = (n: number) => (n < 1_000_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(1)} MB`);

export const newMediaId = () => crypto.randomUUID().toLowerCase();

const IMAGE_EDGE = 1600; // px, longest side
const IMAGE_QUALITY = 0.8;

// Shrink a photo to at most IMAGE_EDGE on its longest side, as JPEG. Browsers without
// createImageBitmap, or a file that can't be decoded, keep the original.
export async function shrinkImage(file: Blob): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", IMAGE_QUALITY));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}

// Upload a photo, recording or file. Resolves to its reference, or throws with a message to show.
// `name` is kept for files; `mime` overrides the blob's own type (see fileMime).
export async function uploadMedia(blob: Blob, seconds?: number, opts: { name?: string; mime?: string } = {}): Promise<MediaRef> {
  const mime = opts.mime ?? baseMime(blob.type);
  const kind = MEDIA_TYPES[mime];
  if (!kind) throw new Error("That file type isn't supported. Use a photo (JPEG, PNG, WebP, GIF), a voice note, a PDF, or a .txt, .md or .csv file.");
  if (blob.size > MAX_MEDIA_BYTES) throw new Error(`That file is too big (max ${Math.round(MAX_MEDIA_BYTES / 1_000_000 * 10) / 10} MB).`);
  const id = newMediaId();
  let res: Response;
  try {
    res = await fetch(mediaUrl(id), { method: "PUT", headers: { "Content-Type": mime }, body: blob });
  } catch {
    throw new Error("Couldn't upload. Check your connection and try again.");
  }
  if (!res.ok) throw new Error(`Upload failed (${res.status}).`);
  const name = kind === "file" && opts.name ? opts.name.slice(0, MAX_NAME) : undefined;
  return { id, kind, mime, size: blob.size, ...(seconds ? { seconds } : {}), ...(name ? { name } : {}) };
}

export const NOT_A_PHOTO = "That file type isn't supported. Use a photo (JPEG, PNG, WebP, GIF).";
export const isPhoto = (file: Blob) => MEDIA_TYPES[baseMime(file.type)] === "image";

// Upload a second copy of each file, so a copied task owns its own. Ones that can't be copied are left out.
export async function copyMedia(refs: MediaRef[]): Promise<MediaRef[]> {
  const out = await Promise.all(
    refs.map(async (r) => {
      try {
        const res = await fetch(mediaUrl(r.id));
        if (!res.ok) throw new Error(`status ${res.status}`);
        const copy = await uploadMedia(await res.blob(), r.seconds, { name: r.name, mime: r.mime });
        return copy;
      } catch (err) {
        console.error(`[Media] Copying ${r.id} failed`, err);
        return null;
      }
    })
  );
  return out.filter((r): r is MediaRef => r !== null);
}

// Every stored file, as /api/media lists it: its id, type, size in bytes and, for files uploaded since
// this was added, when (ms).
export type StoredMedia = { id: string; mime: string; size: number; at?: number };

// Delete uploaded media. A failure only leaves an unused file behind, so it's logged, not thrown.
export async function deleteMedia(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id) =>
      fetch(mediaUrl(id), { method: "DELETE" })
        .then((res) => {
          if (!res.ok) console.error(`[Media] Deleting ${id} failed (${res.status})`);
        })
        .catch((err) => console.error(`[Media] Deleting ${id} failed`, err))
    )
  );
}
