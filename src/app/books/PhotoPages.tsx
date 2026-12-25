"use client";

import { KeyboardEvent, PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { errorText } from "@/lib/books/books";
import { Crop, ReadPage, WHOLE, inOrder, isHard, joinTexts, markDoubts, pageTexts, previewOf, readPages, turnCrop } from "@/lib/books/pagePhotos";
import { useWakeLock } from "@/lib/useWakeLock";
import { FIELD, SECONDARY } from "./Feeds";

const PRIMARY = "rounded-2xl bg-gold px-5 py-2.5 text-sm font-black text-bf-ontag disabled:opacity-50";
const SMALL = "h-11 min-w-11 rounded-lg bg-bf-s2 px-3 text-sm font-extrabold disabled:opacity-35";

type Page = {
  id: number;
  photo: File;
  url: string; // a small copy, turned
  turn: number;
  crop: Crop;
  result?: ReadPage | null; // absent: not read since it was last changed; null: couldn't be read
  text?: string; // your corrected text
};

function PickPhotos({ label, camera, className, disabled, onPick }: { label: string; camera?: boolean; className: string; disabled?: boolean; onPick: (photos: File[]) => void }) {
  return (
    <label className={`${className} flex items-center transition focus-within:text-gold ${disabled ? "opacity-35" : "cursor-pointer hover:text-gold"}`}>
      {label}
      <input
        type="file"
        accept="image/*"
        disabled={disabled}
        {...(camera ? { capture: "environment" as const } : { multiple: true })}
        className="sr-only"
        onChange={(e) => {
          const photos = [...(e.target.files ?? [])];
          e.target.value = "";
          if (photos.length) onPick(photos);
        }}
      />
    </label>
  );
}

export function PhotoButtons({ onPick }: { onPick: (photos: File[]) => void }) {
  const look = "flex-1 rounded-xl bg-bf-s2 px-4 py-3 text-sm font-extrabold";
  return (
    <div className="flex gap-2">
      <PickPhotos label="Take a photo of a page" camera className={look} onPick={onPick} />
      <PickPhotos label="Choose photos of pages" className={look} onPick={onPick} />
    </div>
  );
}

const MIN_KEPT = 0.1; // of the photo's width or height
const CORNERS = [
  { name: "Top left corner", x: "left", y: "top" },
  { name: "Top right corner", x: "right", y: "top" },
  { name: "Bottom left corner", x: "left", y: "bottom" },
  { name: "Bottom right corner", x: "right", y: "bottom" },
] as const;

// Turn a photo and keep a part of it, by dragging the corners (or with the arrow keys on one).
function CropView({ page, busy, onTurn, onCrop, onDone }: { page: Page; busy: boolean; onTurn: () => void; onCrop: (crop: Crop) => void; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { crop } = page;
  const move = ({ x, y }: (typeof CORNERS)[number], toX: number, toY: number) => {
    const limit = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
    onCrop({
      ...crop,
      [x]: x === "left" ? limit(toX, 0, crop.right - MIN_KEPT) : limit(toX, crop.left + MIN_KEPT, 1),
      [y]: y === "top" ? limit(toY, 0, crop.bottom - MIN_KEPT) : limit(toY, crop.top + MIN_KEPT, 1),
    });
  };
  const drag = (corner: (typeof CORNERS)[number]) => (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    move(corner, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  };
  const nudge = (corner: (typeof CORNERS)[number]) => (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (!step) return;
    e.preventDefault();
    move(corner, crop[corner.x] + step[0], crop[corner.y] + step[1]);
  };
  const percent = (n: number) => `${n * 100}%`;
  return (
    <>
      <div className="flex min-h-0 flex-1 items-center justify-center p-6">
        <div ref={box} className="relative select-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={page.url} alt="The page" draggable={false} className="block max-h-[calc(100dvh-15rem)] max-w-full" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute border-2 border-gold shadow-[0_0_0_9999px_rgba(0,0,0,.6)]"
              style={{ left: percent(crop.left), top: percent(crop.top), right: percent(1 - crop.right), bottom: percent(1 - crop.bottom) }}
            />
          </div>
          {CORNERS.map((corner) => (
            <button
              key={corner.name}
              aria-label={corner.name}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={drag(corner)}
              onKeyDown={nudge(corner)}
              style={{ left: percent(crop[corner.x]), top: percent(crop[corner.y]) }}
              className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
            >
              <span className="h-5 w-5 rounded-full border-2 border-bf-bg bg-gold" />
            </button>
          ))}
        </div>
      </div>
      <p className="px-4 text-center text-xs text-bf-ink/60">Drag the corners so only this page&apos;s text is inside. For two columns, add the photo twice and keep one column in each.</p>
      <footer className="flex flex-wrap items-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button onClick={onTurn} disabled={busy} className={SMALL}>
          Turn ↻
        </button>
        <button onClick={() => onCrop(WHOLE)} className={SMALL}>
          Whole photo
        </button>
        <button onClick={onDone} disabled={busy} className={`${PRIMARY} ml-auto`}>
          Done
        </button>
      </footer>
    </>
  );
}

// One page to check: its photo beside its text, doubtful words marked. Tap the text to correct it.
function CheckPage(props: { page: Page; n: number; text: string; reading: boolean; busy: boolean; onText: (text: string) => void; onAdjust: () => void; onRetake: (photo: File) => void }) {
  const { page, n, text, reading, busy } = props;
  const [zoomed, setZoomed] = useState(false);
  const [editing, setEditing] = useState(false);
  const { result } = page;
  const pieces = useMemo(() => (result ? markDoubts(text, result) : []), [text, result]);
  const doubts = pieces.filter((p) => p.doubt).length;
  let note = "";
  if (reading) note = "Reading…";
  else if (result === undefined) note = "Not read yet";
  else if (result === null) note = "Couldn't be read. Retake it?";
  else if (!text.trim()) note = "No text found. Crop or retake it?";
  else if (isHard(result)) note = "Hard to read: check it closely, or retake it";
  else if (doubts) note = `${doubts} doubtful ${doubts === 1 ? "place" : "places"} marked`;
  return (
    <li aria-label={`Page ${n}`} className="space-y-3 rounded-2xl bg-bf-s1 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-extrabold">Page {n}</h3>
        <span className="mr-auto text-sm font-semibold text-gold">{note}</span>
        <button onClick={props.onAdjust} disabled={busy} className={SMALL}>
          Crop or turn
        </button>
        <PickPhotos label="Retake" camera disabled={busy} className={SMALL} onPick={([photo]) => props.onRetake(photo)} />
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <button onClick={() => setZoomed(!zoomed)} aria-label={zoomed ? `Page ${n} photo, zoom out` : `Page ${n} photo, zoom in`} className="max-h-72 overflow-auto rounded-xl bg-bf-s2 lg:max-h-[32rem]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={page.url} alt="" className={zoomed ? "w-[200%] max-w-none cursor-zoom-out" : "w-full cursor-zoom-in"} />
        </button>
        {result &&
          (editing ? (
            <div className="space-y-2">
              <textarea aria-label={`Text of page ${n}`} autoFocus rows={12} value={text} onChange={(e) => props.onText(e.target.value)} className={`${FIELD} block w-full leading-relaxed`} />
              <button onClick={() => setEditing(false)} className={SECONDARY}>
                Done editing
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p onClick={() => setEditing(true)} className="cursor-text whitespace-pre-wrap text-[15px] leading-relaxed">
                {pieces.map((p, i) =>
                  p.doubt ? (
                    <mark key={i} className="rounded bg-gold/30 text-bf-ink">
                      {p.text}
                    </mark>
                  ) : (
                    p.text
                  )
                )}
              </p>
              <button onClick={() => setEditing(true)} aria-label={`Edit the text of page ${n}`} className={SECONDARY}>
                Edit text
              </button>
            </div>
          ))}
      </div>
    </li>
  );
}

/** Photos of printed pages to an article, over the whole screen (and the floating Log out, z-50): put them in order, turn and crop them, have them
 * read, check each page's text beside its photo, add. Everything is kept here only, and gone once it closes. */
export function PhotoPages({ first, onAdd, onClose }: { first: File[]; onAdd: (text: string, title: string, listen: boolean) => Promise<void>; onClose: () => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [opening, setOpening] = useState(0); // photos still being opened
  const [checking, setChecking] = useState(false); // the check screen, or the pages in order
  const [adjust, setAdjust] = useState<number | null>(null); // the page being cropped
  const [reading, setReading] = useState<{ id: number | null; done: number; total: number } | null>(null); // id null while the reader starts
  const [note, setNote] = useState("");
  const [title, setTitle] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const stop = useRef<AbortController | null>(null);
  const urls = useRef(new Set<string>());
  const nextId = useRef(1);
  const gone = useRef(false);
  const head = useRef<HTMLHeadingElement>(null);
  const busy = !!reading || opening > 0 || adding;
  useWakeLock(!!reading);

  const change = (id: number, to: Partial<Page>) => setPages((all) => all.map((p) => (p.id === id ? { ...p, ...to } : p)));

  async function preview(photo: File, turn: number) {
    const url = await previewOf(photo, turn);
    if (gone.current) URL.revokeObjectURL(url);
    else urls.current.add(url);
    return url;
  }
  const drop = (url: string) => {
    urls.current.delete(url);
    URL.revokeObjectURL(url);
  };

  async function open(photos: File[]) {
    setNote("");
    setOpening(photos.length);
    const failed: string[] = [];
    for (const photo of inOrder(photos)) {
      try {
        const url = await preview(photo, 0);
        if (gone.current) return;
        const page: Page = { id: nextId.current++, photo, url, turn: 0, crop: WHOLE };
        setPages((all) => [...all, page]);
      } catch {
        failed.push(photo.name);
      }
      setOpening((n) => n - 1);
    }
    if (failed.length) setNote(`Couldn't open ${failed.join(", ")}. Try JPEG or PNG photos.`);
  }

  // Opened once with the photos already picked.
  const started = useRef(false);
  useEffect(() => {
    gone.current = false;
    if (!started.current) {
      started.current = true;
      void open(first);
    }
    const opener = document.activeElement as HTMLElement | null;
    head.current?.focus();
    const made = urls.current;
    return () => {
      gone.current = true;
      stop.current?.abort();
      made.forEach((u) => URL.revokeObjectURL(u));
      opener?.focus?.({ preventScroll: true });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function read(some: Page[]) {
    const control = (stop.current = new AbortController());
    setNote("");
    setChecking(true);
    setReading({ id: null, done: 0, total: some.length });
    let done = 0;
    try {
      await readPages(
        some.map(({ id, photo, turn, crop }) => ({ id, photo, view: { turn, crop } })),
        (id) => setReading({ id, done, total: some.length }),
        (id, result) => {
          done++;
          change(id, { result, text: undefined });
        },
        control.signal
      );
    } catch {
      setNote("The page reader couldn't start. It needs a connection the first time.");
    }
    setReading(null);
  }

  async function turn(page: Page) {
    setOpening(1);
    try {
      const to = (page.turn + 1) % 4;
      const url = await preview(page.photo, to);
      change(page.id, { url, turn: to, crop: turnCrop(page.crop), result: undefined, text: undefined });
      drop(page.url);
    } catch {
      setNote("That photo couldn't be turned.");
    }
    setOpening(0);
  }

  async function retake(page: Page, photo: File) {
    setOpening(1);
    try {
      const url = await preview(photo, 0);
      const fresh: Page = { id: page.id, photo, url, turn: 0, crop: WHOLE };
      setPages((all) => all.map((p) => (p.id === page.id ? fresh : p)));
      drop(page.url);
      setOpening(0);
      await read([fresh]);
    } catch {
      setNote("That photo couldn't be opened, so the old one is kept.");
      setOpening(0);
    }
  }

  const swap = (i: number, j: number) =>
    setPages((all) => {
      const next = [...all];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const texts = useMemo(() => {
    const found = pageTexts(pages.map((p) => p.result));
    return pages.map((p, i) => p.text ?? found[i].join("\n\n"));
  }, [pages]);
  const unread = pages.filter((p) => p.result === undefined);
  const empty = pages.flatMap((_, i) => (texts[i].trim() ? [] : [i + 1]));
  const adjusted = pages.find((p) => p.id === adjust);
  const place = reading && pages.findIndex((p) => p.id === reading.id) + 1;

  async function add(listen: boolean) {
    setAdding(true);
    setNote("");
    try {
      await onAdd(joinTexts(texts), title, listen);
    } catch (err) {
      setNote(errorText(err));
    }
    setAdding(false);
  }

  const count = (n: number) => `${n} ${n === 1 ? "page" : "pages"}`;
  return (
    <section role="dialog" aria-modal="true" aria-label="Photos of pages" className="fixed inset-0 z-[60] flex flex-col bg-bf-bg">
      <header className="flex items-center gap-3 p-4 pb-2">
        <h2 ref={head} tabIndex={-1} className="mr-auto text-xl font-black outline-none">
          {adjusted ? `Page ${pages.indexOf(adjusted) + 1}` : checking ? "Check the text" : "Photos of pages"}
        </h2>
        {!adjusted && checking && (
          <button onClick={() => setChecking(false)} disabled={busy} className={SMALL}>
            ‹ Pages
          </button>
        )}
        {!adjusted && (
          <button onClick={() => (pages.length ? setLeaving(true) : onClose())} className={SMALL}>
            Close
          </button>
        )}
      </header>
      {leaving && (
        <div role="alertdialog" aria-label="Discard the pages?" className="mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-bf-s2 p-3 text-sm font-semibold">
          <span className="mr-auto">Discard {count(pages.length)}? Nothing has been added yet.</span>
          <button onClick={() => setLeaving(false)} className={SECONDARY}>
            Keep
          </button>
          <button onClick={onClose} className={SECONDARY}>
            Discard
          </button>
        </div>
      )}
      <p role="status" className="px-4 text-sm font-semibold text-gold">
        {note || (opening > 0 && !adjusted ? "Opening photos…" : "")}
      </p>
      {adjusted ? (
        <CropView
          page={adjusted}
          busy={busy}
          onTurn={() => void turn(adjusted)}
          onCrop={(crop) => change(adjusted.id, { crop, result: undefined, text: undefined })}
          onDone={() => {
            setAdjust(null);
            if (checking && adjusted.result === undefined) void read([adjusted]);
          }}
        />
      ) : checking ? (
        <>
          <ol className="mx-auto min-h-0 w-full max-w-5xl flex-1 space-y-3 overflow-y-auto p-4">
            {pages.map((p, i) => (
              <CheckPage
                key={p.id}
                page={p}
                n={i + 1}
                text={texts[i]}
                reading={reading?.id === p.id}
                busy={busy}
                onText={(text) => change(p.id, { text })}
                onAdjust={() => setAdjust(p.id)}
                onRetake={(photo) => void retake(p, photo)}
              />
            ))}
          </ol>
          <footer className="border-t border-bf-line/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {reading ? (
              <div className="flex items-center gap-3 text-sm font-semibold">
                <span role="status" className="flex-1">
                  {place ? `Reading page ${place} (${reading.done + 1} of ${reading.total})…` : "Getting the page reader ready… (the first time it downloads)"}
                </span>
                <button onClick={() => stop.current?.abort()} className={SECONDARY}>
                  Stop
                </button>
              </div>
            ) : (
              <div className="mx-auto max-w-5xl space-y-2">
                {empty.length > 0 && empty.length < pages.length && (
                  <p className="text-sm text-bf-ink/70">
                    {empty.length === 1 ? "Page" : "Pages"} {empty.join(", ")} {empty.length === 1 ? "has" : "have"} no text and will be left out.
                  </p>
                )}
                {unread.length > 0 && (
                  <button onClick={() => void read(unread)} disabled={busy} className={SECONDARY}>
                    Read the other {count(unread.length)}
                  </button>
                )}
                <div className="flex flex-wrap gap-2">
                  <input aria-label="Title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" className={`${FIELD} basis-full sm:basis-0`} />
                  <button onClick={() => void add(false)} disabled={busy || empty.length === pages.length} className={SECONDARY}>
                    {adding ? "Adding…" : "Add"}
                  </button>
                  <button onClick={() => void add(true)} disabled={busy || empty.length === pages.length} className={PRIMARY}>
                    Add and listen
                  </button>
                </div>
              </div>
            )}
          </footer>
        </>
      ) : (
        <>
          <ol className="mx-auto grid min-h-0 w-full max-w-5xl flex-1 auto-rows-max grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3 lg:grid-cols-5">
            {pages.map((p, i) => (
              <li key={p.id} aria-label={`Page ${i + 1}`} className="space-y-2 rounded-2xl bg-bf-s1 p-2">
                <button onClick={() => setAdjust(p.id)} disabled={busy} aria-label={`Crop or turn page ${i + 1}`} className="relative block w-full overflow-hidden rounded-xl bg-bf-s2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" className="h-44 w-full object-contain" />
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-bf-bg/85 px-2.5 py-1 text-xs font-black">{i + 1}</span>
                  <span className="absolute inset-x-0 bottom-0 bg-bf-bg/75 py-1 text-xs font-bold">{p.crop === WHOLE ? "Crop or turn" : "Cropped"}</span>
                </button>
                <div className="flex justify-between gap-1">
                  <button onClick={() => swap(i, i - 1)} disabled={busy || i === 0} aria-label={`Move page ${i + 1} earlier`} className={SMALL}>
                    ‹
                  </button>
                  <button
                    onClick={() => {
                      setPages((all) => all.filter((x) => x.id !== p.id));
                      drop(p.url);
                    }}
                    disabled={busy}
                    aria-label={`Remove page ${i + 1}`}
                    className={SMALL}
                  >
                    ✕
                  </button>
                  <button onClick={() => swap(i, i + 1)} disabled={busy || i === pages.length - 1} aria-label={`Move page ${i + 1} later`} className={SMALL}>
                    ›
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <footer className="flex flex-wrap items-center gap-2 border-t border-bf-line/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <PickPhotos label="Take another" camera disabled={busy} className={SMALL} onPick={(photos) => void open(photos)} />
            <PickPhotos label="Choose more" disabled={busy} className={SMALL} onPick={(photos) => void open(photos)} />
            {unread.length > 0 || !pages.length ? (
              <button onClick={() => void read(unread)} disabled={busy || !pages.length} className={`${PRIMARY} ml-auto`}>
                Read {count(unread.length)}
              </button>
            ) : (
              <button onClick={() => setChecking(true)} disabled={busy} className={`${PRIMARY} ml-auto`}>
                Check the text
              </button>
            )}
          </footer>
        </>
      )}
    </section>
  );
}
