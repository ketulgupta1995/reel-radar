"use client";

import { useState } from "react";
import type { Mark } from "@/lib/books/booksDoc";
import { Definition, lookUpWord, wordsOf } from "@/lib/books/dictionary";
import { chip } from "./ui";

type Lookup = { open: boolean; word?: string; state?: "loading" | "ready"; found?: Definition | null; error?: string };

// What you can do with the sentence you tapped: highlight it, write a note, bookmark it, look a word up.
// The note draft and the lookup belong to one sentence: the page gives this a new key for another sentence
// or chapter, which starts them afresh.
export function SentenceActions(props: {
  text: string;
  notes?: string[]; // the author's own notes on this sentence
  highlight: Mark | undefined;
  bookmarked: boolean;
  onHighlight: () => void;
  onBookmark: () => void;
  onSaveNote: (note: string) => void;
  onSay?: (word: string) => void; // "Say it differently": opens Say it like with the word filled in
  onClose: () => void;
}) {
  const { text, notes, highlight, bookmarked, onHighlight, onBookmark, onSaveNote, onSay, onClose } = props;
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup>({ open: false });

  const define = async (word: string) => {
    setLookup({ open: true, word, state: "loading" });
    try {
      const found = await lookUpWord(word);
      setLookup((l) => (l.word === word ? { open: true, word, state: "ready", found } : l));
    } catch (err) {
      setLookup((l) => (l.word === word ? { open: true, word, state: "ready", error: (err as Error).message } : l));
    }
  };

  return (
    <section aria-label="Sentence actions" className="mx-auto mb-3 max-w-3xl space-y-2 border-b border-bf-line/60 pb-3">
      <p className="line-clamp-2 text-xs text-bf-ink/60">{text}</p>
      {notes && (
        <div role="group" aria-label="Author's notes" className="max-h-40 space-y-1.5 overflow-y-auto border-l-2 border-gold/50 pl-2.5 font-serif text-sm">
          {notes.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button onClick={onHighlight} aria-pressed={!!highlight} className={chip(!!highlight)}>
          {highlight ? "Remove highlight" : "Highlight"}
        </button>
        <button onClick={() => setNoteDraft(noteDraft === null ? (highlight?.note ?? "") : null)} aria-pressed={noteDraft !== null} className={chip(noteDraft !== null)}>
          {highlight?.note ? "Edit note" : "Add note"}
        </button>
        <button onClick={onBookmark} aria-pressed={bookmarked} className={chip(bookmarked)}>
          {bookmarked ? "Remove bookmark" : "Bookmark"}
        </button>
        <button onClick={() => setLookup(lookup.open ? { open: false } : { open: true })} aria-pressed={lookup.open} className={chip(lookup.open)}>
          Define
        </button>
        <button onClick={onClose} aria-label="Close sentence actions" className={chip(false)}>
          ✕
        </button>
      </div>
      {noteDraft !== null && (
        <div className="space-y-1.5">
          <textarea
            aria-label="Note"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            rows={2}
            className="w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
          />
          <div className="flex gap-2">
            <button
              onClick={() => {
                onSaveNote(noteDraft);
                setNoteDraft(null);
              }}
              className="rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag"
            >
              Save note
            </button>
            <button onClick={() => setNoteDraft(null)} className={chip(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {lookup.open && (
        <div className="space-y-2">
          <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Words">
            {wordsOf(text).map((w) => (
              <button key={w} onClick={() => define(w)} aria-pressed={lookup.word === w} className={chip(lookup.word === w)}>
                {w}
              </button>
            ))}
          </div>
          {lookup.word && onSay && (
            <button onClick={() => onSay(lookup.word!)} className={chip(false)}>
              Say “{lookup.word}” differently
            </button>
          )}
          {lookup.word && (
            <div aria-label="Meaning" aria-live="polite" className="max-h-40 overflow-y-auto text-sm">
              {lookup.state === "loading" && <p className="text-bf-ink/60">Looking up “{lookup.word}”…</p>}
              {lookup.error && <p>{lookup.error}</p>}
              {lookup.state === "ready" && !lookup.error && !lookup.found && <p className="text-bf-ink/70">No meaning found for “{lookup.word}”.</p>}
              {lookup.found && (
                <>
                  <p className="font-semibold">
                    {lookup.found.word} {lookup.found.phonetic && <span className="font-normal text-bf-ink/55">{lookup.found.phonetic}</span>}
                  </p>
                  <ol className="list-decimal space-y-0.5 pl-5">
                    {lookup.found.senses.map((sense, n) => (
                      <li key={n}>
                        {sense.part && <span className="italic text-bf-ink/55">{sense.part} </span>}
                        {sense.meaning}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
