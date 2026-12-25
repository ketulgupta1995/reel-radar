import { useCallback, useEffect, useRef, useState } from "react";
import { bookPictures } from "@/lib/books/books";
import type { ParsedBook, Picture } from "@/lib/books/epub";
import { SVG } from "@/lib/books/epubFile";

export type Shown = { url: string; width: number; height: number };
type Enlarged = { shown: Shown; alt: string };

const MIN_SIDE = 3; // px; anything thinner is a spacer
const MIN_INLINE = 60; // px high; a smaller one among a paragraph's words is a symbol, no use on its own line

// An SVG can hold scripts. As a data: address it never runs in this app's origin, even when it is opened
// in a tab of its own, which a blob: address would.
const addressOf = (blob: Blob) =>
  blob.type !== SVG
    ? URL.createObjectURL(blob)
    : new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });

const measure = (url: string) =>
  new Promise<Shown | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ url, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });

/** The chapter's pictures by path, read from the book's file. null until all are ready, so the text moves
 * once rather than with each one; a picture that can't be shown is null in the map. */
export function usePictures(id: string, book: ParsedBook | null, chapter: number) {
  const [pictures, setPictures] = useState<Map<string, Shown | null> | null>(null);
  const [enlarged, setEnlarged] = useState<Enlarged | null>(null);
  const reader = useRef<{ book: ParsedBook; read: ReturnType<typeof bookPictures> } | null>(null);
  useEffect(() => {
    setPictures(null);
    setEnlarged(null);
    const paths = new Set(book?.chapters[chapter]?.pictures?.map((p) => p.path));
    if (!book || !paths.size) return;
    let gone = false;
    const urls: string[] = [];
    void (async () => {
      if (reader.current?.book !== book) reader.current = { book, read: bookPictures(id) }; // the file is opened once
      const read = await reader.current.read.catch(() => async () => null);
      const found = new Map<string, Shown | null>();
      for (const path of paths) {
        if (gone) return;
        try {
          const blob = await read(path);
          if (gone) return;
          const url = blob && (await addressOf(blob));
          if (url) urls.push(url);
          found.set(path, url ? await measure(url) : null);
        } catch {
          found.set(path, null);
        }
      }
      if (!gone) setPictures(found);
    })().finally(() => gone && urls.forEach((u) => URL.revokeObjectURL(u)));
    return () => {
      gone = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [id, book, chapter]);
  const enlarge = useCallback((e: Enlarged) => setEnlarged(e), []);
  const closePicture = useCallback(() => setEnlarged(null), []);
  return { pictures, enlarged, enlarge, closePicture };
}

const isSvg = (url: string) => url.startsWith("data:");

const EM = 16; // px, about
const MIN_DRAWING = 100; // px high; an SVG has no real size, so a drawing fills the column, but an equation would be blown up

/** A picture in the text, on white because many diagrams are black lines on nothing. Tap to enlarge. */
export function PictureView({ picture, shown, onEnlarge }: { picture: Picture; shown: Shown | null | undefined; onEnlarge: (e: Enlarged) => void }) {
  const { alt, inline, size } = picture;
  if (inline && alt && alt.length <= 2) return null; // a decorated first letter
  if (!shown) return <p className="text-center text-[0.8em] italic opacity-60">A picture here couldn&apos;t be shown{alt && `: ${alt}`}</p>;
  const svg = isSvg(shown.url);
  if (!svg && Math.min(shown.width, shown.height) < MIN_SIDE) return null;
  if (inline && (size ? size.height * EM : shown.height || MIN_INLINE) < MIN_INLINE) return null;
  return (
    <figure className="flex justify-center">
      <button onClick={() => onEnlarge({ shown, alt })} aria-label={alt ? `Enlarge picture: ${alt}` : "Enlarge picture"} className="max-w-full cursor-zoom-in">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shown.url} alt="" width={shown.width || undefined} height={shown.height || undefined} style={size && { width: `${size.width}em` }} className={`h-auto max-h-[70vh] max-w-full rounded bg-white object-contain ${size ? "box-content p-[0.4em]" : ""} ${!size && svg && shown.height >= MIN_DRAWING ? "w-[40rem]" : "w-auto"}`} />
      </button>
    </figure>
  );
}

/** One picture over the whole screen: fitted to it, or zoomed in and dragged about to read a map. */
export function PictureScreen({ shown, alt, onClose }: Enlarged & { onClose: () => void }) {
  const [zoomed, setZoomed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => opener?.focus?.({ preventScroll: true });
  }, []);
  // Zooming in starts at the middle of the picture.
  useEffect(() => {
    const el = box.current;
    if (!el || !zoomed) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoomed]);
  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-label={alt ? `Picture: ${alt}` : "Picture"}
      className="fixed inset-0 z-50 flex flex-col bg-bf-bg"
      onKeyDown={(e) => {
        e.stopPropagation(); // the reader's keys (arrows, B, H…) wait until this is closed
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-center justify-end gap-2 p-3">
        <button onClick={() => setZoomed(!zoomed)} className="h-11 rounded-lg bg-bf-s2 px-5 text-[15px] font-extrabold">
          {zoomed ? "Fit to screen" : "Zoom in"}
        </button>
        <button ref={close} onClick={onClose} className="h-11 rounded-lg bg-bf-s2 px-5 text-[15px] font-extrabold">
          Close
        </button>
      </div>
      <div ref={box} tabIndex={0} aria-label="Picture, scroll to move around" role="group" className="flex min-h-0 flex-1 overflow-auto">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={shown.url}
          alt={alt}
          onClick={() => setZoomed(!zoomed)}
          className={`m-auto bg-white ${zoomed ? "h-auto w-[250%] max-w-none shrink-0 cursor-zoom-out" : `max-h-full max-w-full cursor-zoom-in object-contain ${isSvg(shown.url) ? "w-full" : ""}`}`}
        />
      </div>
      {alt && <p className="max-h-[25vh] overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm text-bf-ink/80">{alt}</p>}
    </section>
  );
}
