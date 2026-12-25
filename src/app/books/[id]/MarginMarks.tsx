import { RefObject, useLayoutEffect, useRef, useState } from "react";
import type { Mark } from "@/lib/books/booksDoc";
import { agoLabel } from "./ui";

const GAP = 14; // px between two notes that would otherwise overlap

/** Each note's top: beside its sentence, or just under the note before it when they would overlap. */
export function stackNotes(notes: { at: number; height: number }[]): number[] {
  let free = 0;
  return notes.map(({ at, height }) => {
    const top = Math.max(at, free);
    free = top + height + GAP;
    return top;
  });
}

/** This chapter's bookmarks and highlights in the margin of a wide screen, each beside its sentence. */
export function MarginMarks({ marks, text, onPick }: { marks: Mark[]; text: RefObject<HTMLDivElement | null>; onPick: (m: Mark) => void }) {
  const box = useRef<HTMLElement>(null);
  const [tops, setTops] = useState<number[]>([]);
  const shown = [...marks].sort((a, b) => a.sentence - b.sentence || a.kind.localeCompare(b.kind));
  const key = shown.map((m) => `${m.id}${m.note ?? ""}`).join("|");
  useLayoutEffect(() => {
    const place = () => {
      const from = box.current?.getBoundingClientRect().top ?? 0;
      const notes = [...(box.current?.children ?? [])].map((el) => {
        const sentence = text.current?.querySelector(`[data-i="${(el as HTMLElement).dataset.sentence}"]`);
        return { at: Math.max(0, (sentence?.getBoundingClientRect().top ?? from) - from), height: (el as HTMLElement).offsetHeight };
      });
      const next = stackNotes(notes);
      setTops((old) => (old.length === next.length && old.every((t, i) => Math.abs(t - next[i]) < 1) ? old : next));
    };
    place();
    // The text moves when its size, font or width changes, or a picture loads.
    if (typeof ResizeObserver === "undefined" || !text.current) return;
    const ro = new ResizeObserver(place);
    ro.observe(text.current);
    return () => ro.disconnect();
  }, [key, text]);
  return (
    <aside ref={box} aria-label="Marks in this chapter" className="relative">
      {shown.map((m, i) => {
        const bookmark = m.kind === "bookmark";
        return (
          <button
            key={m.id}
            data-sentence={m.sentence}
            onClick={() => onPick(m)}
            aria-label={`${bookmark ? "Bookmark" : m.note ? `Note: ${m.note}` : "Highlight"}, on: ${m.text}`}
            style={{ top: tops[i] ?? 0 }}
            className={`absolute inset-x-0 border-t-2 pt-2 text-left ${bookmark ? "border-sky-400" : "border-gold"}`}
          >
            <span className={`block font-bfm text-xs font-bold ${bookmark ? "text-sky-400" : "text-gold"}`}>{bookmark ? "Bookmark" : m.note ? "Highlight · note" : "Highlight"}</span>
            <span className="mt-1 line-clamp-6 whitespace-pre-wrap text-sm font-semibold leading-snug">{m.note ?? agoLabel(m.at)}</span>
          </button>
        );
      })}
    </aside>
  );
}
