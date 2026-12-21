"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark } from "./PlayerBar";

// The mini player: a small window that stays on top of other windows (Chrome and Edge, Document
// Picture-in-Picture), with the sentence and the main buttons, for listening on a laptop with the Books
// tab in the background. The page's own styles are copied into it, so it looks the same.
type Pip = { requestWindow(options: { width: number; height: number }): Promise<Window> };
const pipApi = (): Pip | undefined => (typeof window !== "undefined" ? (window as Window & { documentPictureInPicture?: Pip }).documentPictureInPicture : undefined);

export const MINI_SIZE = { width: 340, height: 210 };

function copyStyles(to: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = to.createElement("style");
      style.textContent = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join("\n");
      to.head.appendChild(style);
    } catch {
      // A sheet from another site can't be read: link it instead.
      if (!sheet.href) continue;
      const link = to.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      to.head.appendChild(link);
    }
  }
}

/** The mini player window, if this browser has one: `supported`, the open window, open and close. */
export function useMiniPlayer(onKey: (e: KeyboardEvent) => void) {
  const [supported, setSupported] = useState(false);
  const [win, setWin] = useState<Window | null>(null);
  useEffect(() => setSupported(!!pipApi()), []);
  const open = useCallback(async () => {
    const api = pipApi();
    if (!api || win) return;
    const w = await api.requestWindow(MINI_SIZE);
    copyStyles(w.document);
    // The look's tokens and faces sit on the page's .bf wrapper: give the window's body the same.
    w.document.body.className = document.querySelector(".bf")?.className ?? "bf";
    w.document.body.dataset.theme = "dark";
    w.addEventListener("pagehide", () => setWin(null));
    setWin(w);
  }, [win]);
  useEffect(() => {
    if (!win) return;
    win.addEventListener("keydown", onKey);
    return () => win.removeEventListener("keydown", onKey);
  }, [win, onKey]);
  const close = useCallback(() => {
    win?.close();
    setWin(null);
  }, [win]);
  useEffect(() => () => win?.close(), [win]);
  return { supported, win, open, close };
}

const btn = "flex h-10 items-center justify-center rounded-[10px] border border-bf-line/60 text-[13px] font-extrabold";

/** What the mini player window shows. */
export function MiniPlayer(props: {
  win: Window;
  title: string;
  detail: string; // "Ch 2 · 12 min left · 1.25×"
  sentence: string;
  playing: boolean;
  step: number;
  onPlay: () => void;
  onPause: () => void;
  onBack: () => void;
  onForward: () => void;
  onBookmark: () => void;
  onMark: () => void;
  onClose: () => void;
}) {
  return createPortal(
    <section aria-label="Mini player" className="flex h-screen flex-col gap-2.5 bg-bf-bg p-3.5 text-bf-ink">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{props.title}</p>
          <p className="font-bfm text-[11px] text-bf-ink/60">{props.detail}</p>
        </div>
        <button onClick={props.onClose} className="h-7 rounded-md px-2 text-[11px] font-bold text-bf-ink/70">
          Back to tab
        </button>
      </div>
      <p className="line-clamp-2 font-serif text-sm leading-snug text-bf-ink/90">{props.sentence}</p>
      <div className="mt-auto grid grid-cols-[1fr_1.5fr_1fr_1fr_1fr] gap-1.5">
        <button onClick={props.onBack} aria-label={`Back ${props.step} sentences`} className={btn}>
          ‹ {props.step}
        </button>
        <button onClick={props.playing ? props.onPause : props.onPlay} className="h-10 rounded-xl bg-gold text-sm font-black text-bf-ontag">
          {props.playing ? "Pause" : "Play"}
        </button>
        <button onClick={props.onForward} aria-label={`Forward ${props.step} sentences`} className={btn}>
          {props.step} ›
        </button>
        <button onClick={props.onBookmark} aria-label="Bookmark this sentence" className={btn}>
          <Bookmark size={16} />
        </button>
        <button onClick={props.onMark} aria-label="Mark for later" className={`${btn} border-gold/60 text-gold`}>
          M
        </button>
      </div>
    </section>,
    props.win.document.body
  );
}
