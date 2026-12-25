"use client";

import { useCallback, useEffect, useState } from "react";
import { FrameIconSvg } from "@/components/AppFrame";
import { ShelfBook, loadShelf, syncBooks, useBooksSync } from "@/lib/books/booksDoc";
import { bookProgress, progressLabel } from "@/lib/books/bookProgress";

/** The book to pick up again: the most recently read one that has a place and isn't finished. */
export const lastBook = (reading: ShelfBook[]): ShelfBook | undefined => reading.find((b) => b.position);

// "Continue where you left off" on the launcher. The place comes from the synced books doc, so a book read on
// the phone shows here on the laptop. Read after the first render (localStorage), then once more after a sync
// (which only asks the server when the doc is due, like the Books page).
export function ContinueReading() {
  const [book, setBook] = useState<ShelfBook>();
  const refresh = useCallback(() => setBook(lastBook(loadShelf().reading)), []);
  useEffect(() => {
    refresh();
    void syncBooks().then(refresh);
  }, [refresh]);
  useBooksSync(refresh);

  if (!book?.position) return null;
  const progress = bookProgress(book.entry.sizes, book.position);
  return (
    <a
      href={`/books/${book.entry.id}`}
      aria-label={`Continue reading ${book.entry.title}`}
      className="group mt-8 flex items-center gap-4 rounded-2xl border border-gold/30 bg-bf-s1 p-5 transition hover:bg-bf-s2 lg:mt-10 lg:p-6"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-gold">
        <FrameIconSvg name="book" size={24} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-muted">Continue where you left off</span>
        <span className="truncate text-xl font-extrabold tracking-tight transition group-hover:text-gold">{book.entry.title}</span>
        <span className="truncate text-sm text-bf-muted">
          {book.entry.author ? `${book.entry.author} · ` : ""}
          {progressLabel(progress)}
        </span>
        {progress.percent !== null && (
          <span className="mt-1 h-1.5 overflow-hidden rounded-full bg-bf-s2" aria-hidden>
            <span className="block h-full rounded-full bg-gold" style={{ width: `${Math.max(progress.percent, 2)}%` }} />
          </span>
        )}
      </span>
      <span className="shrink-0 rounded-lg bg-gold px-3 py-2 text-sm font-bold text-bf-ontag">Resume</span>
    </a>
  );
}
