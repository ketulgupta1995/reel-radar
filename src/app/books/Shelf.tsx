"use client";

import type { ReactNode } from "react";
import type { ShelfBook } from "@/lib/books/booksDoc";
import { tileHue } from "@/lib/books/bookCovers";
import { bookProgress, progressLabel } from "@/lib/books/bookProgress";
import { formatLeft, sizesTimeLeft } from "@/lib/books/timeLeft";
import { BookCover } from "./BookCover";

// The library as shelves: one book faces out with its card, the others show their spines.

// Badges on a book: stored online only (opens by downloading), or its file isn't on this device.
export const CloudIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z" />
  </svg>
);
export const MissingIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeDasharray="3 3" aria-hidden="true">
    <circle cx="12" cy="12" r="8" />
  </svg>
);
const CheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
const PlayIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4.5v15l12.5-7.5z" />
  </svg>
);

/** Where a book's file is: on this device, online only, or neither. */
export type Whereabouts = "here" | "online" | "missing";

const badge = "absolute bottom-1.5 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full bg-bf-bg/85 text-bf-ink";
const Badge = ({ where }: { where: Whereabouts }) =>
  where === "here" ? null : (
    <span role="img" aria-label={where === "online" ? "Stored online" : "Not on this device"} className={badge}>
      {where === "online" ? <CloudIcon /> : <MissingIcon />}
    </span>
  );

/** "Finished 2 Dec 2026", "Chapter 7 of 22 · 32%" or "Not started". */
export function statusOf({ entry, position, finishedAt }: ShelfBook): string {
  if (finishedAt !== undefined) return `Finished ${new Date(finishedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
  return position ? progressLabel(bookProgress(entry.sizes, position)) : "Not started";
}

/** A spine's width in px: a longer book is thicker (by its sentences; an unread size is middling). */
export function spineWidth(sizes: number[] | undefined): number {
  if (!sizes?.length) return 40;
  const sentences = sizes.reduce((a, b) => a + b, 0);
  return Math.round(Math.min(64, 34 + sentences / 400));
}

function Spine({ book, where, onSelect }: { book: ShelfBook; where: Whereabouts; onSelect: () => void }) {
  const { entry: b, position, finishedAt } = book;
  const hue = tileHue(b.title);
  const read = position && finishedAt === undefined ? (bookProgress(b.sizes, position).percent ?? 0) : 0;
  return (
    <li className="flex h-full shrink-0 items-end">
      <button
        onClick={onSelect}
        aria-label={`${b.title}, ${statusOf(book)}`}
        className="relative flex items-start justify-center rounded-t pt-3.5 text-white shadow-[inset_3px_0_0_rgb(255_255_255/0.12),inset_-3px_0_0_rgb(0_0_0/0.22)] transition-[filter] hover:brightness-125"
        style={{ width: spineWidth(b.sizes), height: `${82 + (hue % 19)}%`, background: `hsl(${hue} 38% 30%)` }}
      >
        <span className={`max-h-[calc(100%-2.25rem)] truncate text-sm font-extrabold leading-none [writing-mode:vertical-rl] ${read ? "mr-2.5" : ""}`}>{b.title}</span>
        {read > 0 && <span aria-hidden className="absolute right-1 top-0 w-1.5 rounded-b bg-gold" style={{ height: `${Math.max(4, read)}%` }} />}
        <Badge where={where} />
      </button>
    </li>
  );
}

/** The card of the book facing out: where you are, Play and Open (when it can be opened here), and its ⋯ menu. */
function Card({ book, where, rate, offline, current, menu }: { book: ShelfBook; where: Whereabouts; rate: number; offline: boolean; current: boolean; menu: ReactNode }) {
  const { entry: b, position, finishedAt } = book;
  const speed = book.rate ?? rate;
  const left = position && finishedAt === undefined ? sizesTimeLeft(b.sizes, position, speed) : null;
  const canOpen = where !== "missing";
  return (
    <section aria-label={current ? "Continue" : `About ${b.title}`} className="space-y-3">
      <div className="space-y-1">
        <p className="line-clamp-3 text-[22px] font-black leading-[1.05] [font-stretch:108%] lg:text-[28px]">
          {b.title}
          {b.format === "pdf" && <span className="ml-1.5 rounded border border-bf-ink/20 px-1 align-middle text-[11px] font-semibold tracking-wide text-bf-ink/60">PDF</span>}
        </p>
        <p className="truncate text-sm text-bf-ink/65">{b.author}</p>
        <p className="text-[13px] text-bf-ink/65">{statusOf(book)}</p>
        {left && (
          <p className="font-bfm text-xs text-bf-ink/65">
            About {formatLeft(left.book)} left at {speed}×
          </p>
        )}
        {offline && (
          <p className="flex items-center gap-1 text-xs font-bold text-gold">
            <CheckIcon />
            Ready offline
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Plain links, so the book page loads fresh with its own headers. */}
        {canOpen && finishedAt === undefined && (
          <a
            href={`/books/${b.id}?listen=1`}
            aria-label={position ? "Play from my place" : "Start listening"}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-gold text-bf-ontag transition hover:bg-amber-300"
          >
            <PlayIcon />
          </a>
        )}
        {canOpen && (
          <a href={`/books/${b.id}`} className="inline-flex h-11 items-center rounded-lg bg-bf-s2 px-4 text-sm font-extrabold">
            Open
          </a>
        )}
        {menu}
      </div>
    </section>
  );
}

export const Plank = () => <div aria-hidden className="h-2.5 rounded-sm bg-bk-shelf shadow-[0_8px_14px_rgb(0_0_0/0.4)]" />;

/**
 * A shelf: the picked book's cover, the other books' spines (sideways scroll when they don't fit) and the
 * plank, with the picked book's card under it (beside the cover on a laptop, unless `small`). Tapping a
 * spine picks that book; the cover opens it.
 */
export function Shelf(props: {
  label: string;
  books: ShelfBook[];
  picked: string | null;
  onPick: (id: string) => void;
  continueId?: string; // the book read last: its card is "Continue"
  covers: Record<string, string>;
  whereIs: (book: ShelfBook) => Whereabouts;
  rate: number;
  offline: (book: ShelfBook) => boolean;
  menu: (book: ShelfBook) => ReactNode;
  small?: boolean;
}) {
  const { books, small, whereIs } = props;
  const out = books.find((b) => b.entry.id === props.picked);
  const spines = books.filter((b) => b !== out);
  const where = out && whereIs(out);
  const cover = out && (
    <span className="relative block">
      <BookCover title={out.entry.title} src={props.covers[out.entry.id]} />
      <Badge where={where!} />
    </span>
  );
  const coverSize = `self-end ${small ? "w-[92px]" : "w-[132px] lg:w-[186px]"}`;
  const columns = !out ? "grid-cols-1" : small ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_280px_minmax(0,1fr)]";
  return (
    <div role="group" aria-label={props.label} className={`grid gap-x-2 ${columns} ${out && !small ? "lg:gap-x-7" : ""}`}>
      {out &&
        (where === "missing" ? (
          <div className={coverSize}>{cover}</div>
        ) : (
          <a href={`/books/${out.entry.id}`} aria-label={`Open ${out.entry.title}`} className={coverSize}>
            {cover}
          </a>
        ))}
      <ul className={`flex items-end gap-[5px] overflow-x-auto [scrollbar-width:none] ${small ? "h-[150px] lg:h-[190px]" : `h-[212px] lg:h-[290px] ${out ? "lg:col-start-3 lg:row-start-1" : ""}`}`}>
        {spines.map((b) => (
          <Spine key={b.entry.id} book={b} where={whereIs(b)} onSelect={() => props.onPick(b.entry.id)} />
        ))}
      </ul>
      <div className="col-span-full">
        <Plank />
      </div>
      {out && (
        <div className={`col-span-full pt-4 ${small ? "" : "lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:self-center lg:pt-0"}`}>
          <Card book={out} where={where!} rate={props.rate} offline={props.offline(out)} current={out.entry.id === props.continueId} menu={props.menu(out)} />
        </div>
      )}
    </div>
  );
}
