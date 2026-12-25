"use client";

import { useState } from "react";
import type { ShelfBook } from "@/lib/books/booksDoc";
import { bookProgress } from "@/lib/books/bookProgress";
import { formatLeft } from "@/lib/books/timeLeft";
import { Plank } from "./Shelf";

// Sheets of paper in a pile: three shades, each a little out of line with the one above.
const SHEETS = ["bg-bk-sheet mr-3.5", "bg-bk-sheet2 ml-2.5", "bg-bk-sheet3 ml-1 mr-2"];
const action = "h-11 rounded-lg bg-bk-ink/10 px-3 text-sm font-extrabold disabled:opacity-30";

/** Articles as a pile of sheets: the queue Play all reads, in order, then the finished ones. A sheet's ⋯ moves or removes it. */
export function Articles(props: {
  queue: ShelfBook[];
  done: ShelfBook[];
  left: (a: ShelfBook) => number | null; // seconds left at your speed
  missing: (a: ShelfBook) => boolean; // its text isn't on this device or online, but can be fetched again
  fetching: boolean;
  onFetch: (a: ShelfBook) => void;
  onMove: (a: ShelfBook, by: -1 | 1) => void;
  onRemove: (id: string) => void;
}) {
  const { queue, done, fetching } = props;
  const [menu, setMenu] = useState(""); // the article whose ⋯ is open
  const [removing, setRemoving] = useState("");
  const total = queue.reduce((t, a) => t + (props.left(a) ?? 0), 0);
  return (
    <section className="space-y-3" aria-label="Articles">
      <div className="flex min-h-11 items-center gap-3">
        <h2 className="text-[19px] font-extrabold">Articles</h2>
        {queue.length > 0 && (
          <a href={`/books/${queue[0].entry.id}?queue=1`} className="ml-auto inline-flex h-11 items-center gap-2 rounded-xl bg-bf-s2 px-3.5 text-sm font-extrabold transition hover:text-gold">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 4.5v15l12.5-7.5z" />
            </svg>
            Play all{total > 0 && ` · ${formatLeft(total)}`}
          </a>
        )}
      </div>
      <div>
        <ol aria-label="Your articles">
          {[...queue, ...done].map((item, i) => {
            const { entry: a, position, finishedAt } = item;
            const queued = i < queue.length;
            const left = queued ? props.left(item) : null;
            const percent = position ? bookProgress(a.sizes, position).percent : null;
            const said = finishedAt !== undefined ? "Finished" : [percent ? `${percent}%` : "", left === null ? "" : formatLeft(left)].filter(Boolean).join(" · ");
            const open = menu === a.id;
            return (
              <li key={a.id} className={`rounded-[3px] text-bk-ink ${SHEETS[i % SHEETS.length]}`}>
                <div className="flex min-h-12 items-center gap-2.5 pl-3.5">
                  {queued && <span className="shrink-0 font-bfm text-xs font-bold">{i + 1}</span>}
                  {props.missing(item) ? (
                    <>
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{a.title}</span>
                      <button onClick={() => props.onFetch(item)} disabled={fetching} aria-label={`Fetch ${a.title} again`} className={action}>
                        {fetching ? "Fetching…" : "Fetch again"}
                      </button>
                    </>
                  ) : (
                    <a href={`/books/${a.id}`} className="flex min-h-12 min-w-0 flex-1 items-center gap-3">
                      <span className={`min-w-0 flex-1 truncate text-sm font-bold ${queued ? "" : "opacity-70"}`}>{a.title}</span>
                      <span className="shrink-0 font-bfm text-xs font-bold">{said}</span>
                    </a>
                  )}
                  <button onClick={() => setMenu(open ? "" : a.id)} aria-label={`More for ${a.title}`} aria-expanded={open} className="h-12 w-11 shrink-0 text-base font-black">
                    ⋯
                  </button>
                </div>
                <div role="menu" aria-label={`Actions for ${a.title}`} className={`flex flex-wrap items-center gap-2 px-3.5 pb-3 ${open ? "" : "hidden"}`}>
                  {removing === a.id ? (
                    <>
                      <span className="text-sm">Remove it from every device?</span>
                      <button onClick={() => props.onRemove(a.id)} className="h-11 rounded-lg bg-red-400 px-3 text-sm font-extrabold">
                        Yes, remove
                      </button>
                      <button onClick={() => setRemoving("")} className={action}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      {queued && queue.length > 1 && (
                        <>
                          <button onClick={() => props.onMove(item, -1)} disabled={i === 0} aria-label={`Move ${a.title} up`} className={action}>
                            ↑ Up
                          </button>
                          <button onClick={() => props.onMove(item, 1)} disabled={i === queue.length - 1} aria-label={`Move ${a.title} down`} className={action}>
                            ↓ Down
                          </button>
                        </>
                      )}
                      <button onClick={() => setRemoving(a.id)} aria-label={`Remove ${a.title}`} className={action}>
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <Plank />
      </div>
    </section>
  );
}
