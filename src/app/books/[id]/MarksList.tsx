import type { Mark } from "@/lib/booksDoc";
import type { ParsedBook } from "@/lib/epub";
import { chip } from "./ui";

/** Your highlights, notes and bookmarks in reading order, each with Go and Remove, and the export. */
export function MarksList(props: {
  book: ParsedBook;
  marks: Mark[];
  pauses: Mark[];
  onKeep: (m: Mark, kind: "bookmark" | "highlight") => void;
  onDrop: (m: Mark) => void;
  exported: string;
  onGo: (m: Mark) => void;
  onRemove: (m: Mark) => void;
  onSave: () => void;
  onCopy: () => void;
}) {
  const { book, marks, pauses, onKeep, onDrop, exported, onGo, onRemove, onSave, onCopy } = props;
  const where = (m: Mark) => book.chapters[m.chapter]?.title ?? `Chapter ${m.chapter + 1}`;
  return (
    <section aria-label="Notes and bookmarks" className="mt-2 space-y-2">
      {pauses.length > 0 && (
        <div role="group" aria-label="To sort" className="space-y-2">
          <span className="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/60">To sort: where you paused</span>
          {pauses.map((m) => (
            <div key={m.id} className="rounded-xl bg-bf-s2 px-3 py-2 text-sm">
              <span className="block font-bfm text-[11px] uppercase tracking-[0.08em] text-bf-ink/45">Paused · {where(m)}</span>
              <span className="line-clamp-3 block">{m.text}</span>
              <div className="mt-2 flex flex-wrap gap-2">
                <button onClick={() => onKeep(m, "bookmark")} aria-label={`Keep as bookmark: ${m.text}`} className={chip(false)}>
                  Keep as bookmark
                </button>
                <button onClick={() => onKeep(m, "highlight")} aria-label={`Keep as highlight: ${m.text}`} className={chip(false)}>
                  Keep as highlight
                </button>
                <button onClick={() => onGo(m)} aria-label={`Go to: ${m.text}`} className={chip(false)}>
                  Go
                </button>
                <button onClick={() => onDrop(m)} aria-label={`Delete pause mark: ${m.text}`} className={chip(false)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {!marks.length && <p className="text-sm text-bf-ink/60">Tap a sentence to highlight it, add a note or bookmark it.</p>}
      {marks.map((m) => (
        <div key={m.id} className="rounded-xl border border-bf-line/60 px-3 py-2 text-sm">
          <span className="block font-bfm text-[11px] uppercase tracking-[0.08em] text-bf-ink/45">
            {m.kind === "bookmark" ? "Bookmark" : m.note ? "Note" : "Highlight"} · {where(m)}
          </span>
          <span className="line-clamp-3 block">{m.text}</span>
          {m.note && <span className="mt-1 block whitespace-pre-wrap text-bf-ink/70">{m.note}</span>}
          <div className="mt-2 flex gap-2">
            <button onClick={() => onGo(m)} aria-label={`Go to: ${m.text}`} className={chip(false)}>
              Go
            </button>
            <button onClick={() => onRemove(m)} aria-label={`Remove ${m.kind}: ${m.text}`} className={chip(false)}>
              Remove
            </button>
          </div>
        </div>
      ))}
      {marks.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={onSave} className={chip(false)}>
            Save as a file
          </button>
          <button onClick={onCopy} className={chip(false)}>
            Copy
          </button>
          {exported && (
            <span className="text-sm text-bf-ink/60" aria-live="polite">
              {exported}
            </span>
          )}
        </div>
      )}
    </section>
  );
}
