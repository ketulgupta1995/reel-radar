"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AddResult, BookEntry, addBook, addUpload, errorText, loadLibrary, localIds, purgeRemoved, removeBook, storeMissingFiles } from "@/lib/books";
import { ShelfBook, loadShelf, syncBooks, useBooksSync } from "@/lib/booksDoc";
import { addArticle } from "@/lib/articles";
import { bookProgress, progressLabel } from "@/lib/bookProgress";
import { downloadFound, foundFromEntry, searchCatalogue, sourceName } from "@/lib/catalogue";
import type { Found } from "@/lib/sources";

const added = (r: AddResult, expectedId?: string) => {
  const title = `“${r.entry.title}”`;
  if (r.restored) return `Added the file for ${title}. Your place is kept.`;
  if (r.existing) return `${title} is already in your library.`;
  return expectedId && expectedId !== r.entry.id ? `That's a different edition, so ${title} was added as a new book.` : `Added ${title}.`;
};

export default function BooksPage() {
  const [books, setBooks] = useState<BookEntry[]>([]);
  const [shelf, setShelf] = useState<{ reading: ShelfBook[]; finished: ShelfBook[] }>({ reading: [], finished: [] });
  const [here, setHere] = useState<Set<string> | null>(null); // books whose file is on this device
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [results, setResults] = useState<Found[] | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState("");
  const [removing, setRemoving] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const reader = useRef<AbortController | null>(null);
  const [storing, setStoring] = useState(""); // the title being stored online
  const [link, setLink] = useState(""); // an article's address, typed or pasted
  const [fetchingArticle, setFetchingArticle] = useState("");

  const refresh = useCallback(() => {
    setBooks(loadLibrary());
    setShelf(loadShelf());
    localIds().then(setHere, () => setHere(new Set()));
  }, []);

  // Store online any book on this device that isn't yet, so every device can open it.
  const storeOnline = useCallback(() => {
    void storeMissingFiles((entry) => setStoring(entry.title)).then((stored) => {
      setStoring("");
      if (stored) refresh();
    });
  }, [refresh]);

  // Read after mount, so the first render matches the prerendered page. Then pick up other devices' changes.
  useEffect(() => {
    refresh();
    void syncBooks()
      .then(() => purgeRemoved())
      .then(() => {
        refresh();
        storeOnline();
      });
  }, [refresh, storeOnline]);
  useBooksSync(() => void purgeRemoved().then(refresh));

  // Leaving the page stops a PDF that is still being read.
  useEffect(() => () => reader.current?.abort(), []);

  async function upload(file: File | undefined, expectedId?: string) {
    if (!file) return;
    const stop = new AbortController();
    reader.current = stop;
    setBusy(true);
    setMessage("");
    try {
      const result = await addUpload(file, { signal: stop.signal, onProgress: (done, total) => setProgress({ done, total }) });
      setMessage(added(result, expectedId));
      refresh();
      storeOnline();
    } catch (err) {
      if (!stop.signal.aborted) setMessage(errorText(err));
    }
    if (!stop.signal.aborted) {
      setProgress(null);
      setBusy(false);
    }
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setMessage("");
    setSearched(q);
    setProblems([]);
    try {
      const found = await searchCatalogue(q);
      setResults(found.results);
      setProblems(found.problems);
    } catch (err) {
      setResults(null);
      setMessage(errorText(err));
    }
    setSearching(false);
  }

  async function add(found: Found) {
    setAdding(found.sourceId);
    setMessage("");
    try {
      setMessage(added(await addBook(await downloadFound(found), found.source, found.sourceId)));
      refresh();
      storeOnline();
    } catch (err) {
      setMessage(errorText(err));
    }
    setAdding("");
  }

  // Fetch a web article and add it like a book (also for an article whose file isn't on this device).
  const article = useCallback(
    async (url: string) => {
      setFetchingArticle(url);
      setMessage("");
      try {
        setMessage(added(await addArticle(url)));
        setLink("");
        refresh();
        storeOnline();
      } catch (err) {
        setMessage(errorText(err));
      }
      setFetchingArticle("");
    },
    [refresh, storeOnline]
  );

  // A link shared from another app (the Planner's "Read aloud in Books") arrives as ?article=; the
  // address is cleared at once, so a reload doesn't add it again.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const shared = q.get("article");
    if (!shared) return;
    window.history.replaceState(null, "", window.location.pathname);
    void article(shared);
  }, [article]);

  async function remove(id: string) {
    setRemoving("");
    await removeBook(id);
    setMessage("Removed from your library on every device.");
    refresh();
  }

  const owned = new Set(books.map((b) => b.sourceId));

  return (
    <main>

      <div className="mx-auto max-w-3xl space-y-5 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Books</h1>
          <label
            htmlFor="upload-epub"
            className="cursor-pointer rounded-2xl bg-gold px-4 py-2 text-sm font-black text-bf-ontag transition hover:bg-amber-300"
          >
            {busy ? "Adding…" : "Upload an EPUB or PDF"}
          </label>
          <input
            id="upload-epub"
            type="file"
            accept=".epub,.pdf,application/epub+zip,application/pdf"
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {/* Plain links (here and to each book), so those pages load fresh with their own headers: multi-core mode for the voice. */}
          <a href="/books/voice-test" className="rounded-lg bg-bf-s2 px-3 py-2 text-sm font-extrabold">
            Try natural voices
          </a>
        </div>
        {storing && (
          <p className="text-xs text-bf-ink/55" aria-live="polite">
            Saving “{storing}” online, so your other devices can open it…
          </p>
        )}
        {progress && (
          <div className="space-y-1">
            <progress aria-label="Reading the PDF" value={progress.done} max={progress.total} className="h-2 w-full accent-gold" />
            <p className="text-xs text-bf-ink/60">
              Reading page {progress.done} of {progress.total}…
            </p>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (link.trim()) void article(link.trim());
          }}
          className="flex gap-2"
        >
          <label htmlFor="article-link" className="sr-only">
            Link to a web article
          </label>
          <input
            id="article-link"
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Paste a link to an article"
            className="min-w-0 flex-1 rounded-xl border border-bf-line/60 bg-bf-ink/[.06] px-3 py-2 text-sm text-bf-ink outline-none placeholder:text-bf-ink/35 focus:border-gold/50"
          />
          <button
            disabled={!!fetchingArticle || !link.trim()}
            className="rounded-xl border border-bf-line px-4 py-2 text-sm font-semibold transition hover:border-gold/40 disabled:opacity-50"
          >
            {fetchingArticle ? "Fetching…" : "Add article"}
          </button>
        </form>
        <form onSubmit={search} className="flex gap-2" role="search">
          <label htmlFor="book-search" className="sr-only">
            Search for a book
          </label>
          <input
            id="book-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Title or author"
            className="min-w-0 flex-1 rounded-xl border border-bf-line/60 bg-bf-ink/[.06] px-3 py-2 text-sm text-bf-ink outline-none placeholder:text-bf-ink/35 focus:border-gold/50"
          />
          <button
            disabled={searching || !query.trim()}
            className="rounded-xl border border-bf-line px-4 py-2 text-sm font-semibold transition hover:border-gold/40 disabled:opacity-50"
          >
            {searching ? "Searching…" : "Search"}
          </button>
        </form>
        {message && (
          <p role="status" className="text-sm text-bf-ink/80">
            {message}
          </p>
        )}
        {results && (
          <section aria-label="Search results" className="space-y-2">
            <h2 className="font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">Results for “{searched}”</h2>
            {problems.map((p) => (
              <p key={p} role="status" className="text-sm text-bf-ink/65">
                {p} Showing the other source only.
              </p>
            ))}
            {results.length === 0 && <p className="text-sm text-bf-ink/65">No books found. Try another title or author.</p>}
            {results.map((r) => (
              <div key={r.sourceId} className="flex items-center justify-between gap-3 rounded-2xl bg-bf-s1 px-4 py-3">
                <div className="min-w-0">
                  <span className="block font-semibold">{r.title}</span>
                  <span className="block text-sm text-bf-ink/60">
                    {r.author} · {sourceName(r)}
                  </span>
                </div>
                {owned.has(r.sourceId) ? (
                  <span className="shrink-0 text-sm text-bf-ink/50">In your library</span>
                ) : (
                  <button
                    onClick={() => add(r)}
                    disabled={!!adding}
                    aria-label={`Add ${r.title}`}
                    className="shrink-0 rounded-full bg-gold px-4 py-1.5 text-sm font-semibold text-bf-ontag transition hover:bg-amber-300 disabled:opacity-50"
                  >
                    {adding === r.sourceId ? "Adding…" : "Add"}
                  </button>
                )}
              </div>
            ))}
          </section>
        )}

        {books.length === 0 ? (
          <section className="rounded-2xl bg-bf-s1 p-6">
            <h2 className="text-xl font-bold">Your library is empty</h2>
            <p className="mt-2 text-sm text-bf-ink/65">Add a book in one of two ways:</p>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-bf-ink/80">
              <li>Search for a free book by title or author.</li>
              <li>Upload an EPUB or PDF file you already own, without copy protection.</li>
            </ul>
          </section>
        ) : (
          <>
            {(
              [
                ["Reading", shelf.reading],
                ["Finished", shelf.finished],
              ] as const
            )
              .filter(([, list]) => list.length)
              .map(([name, list]) => (
                <section key={name} className="space-y-2" aria-label={name}>
                  <h2 className="font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45">{name}</h2>
                  <ul className="space-y-2" aria-label={name === "Reading" ? "Your library" : "Finished books"}>
                    {list.map(({ entry: b, position, finishedAt }) => {
                      const status =
                        finishedAt !== undefined
                          ? `Finished ${new Date(finishedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`
                          : position
                          ? progressLabel(bookProgress(b.sizes, position))
                          : "Not started";
                      const onDevice = here?.has(b.id) ?? true;
                      const online = !onDevice && !!b.fileParts; // opens here by downloading the stored copy
                      const source = foundFromEntry(b);
                      return (
                        <li key={b.id} className="rounded-2xl bg-bf-s1 px-4 py-3">
                          <div className="flex items-center justify-between gap-3">
                            {onDevice || online ? (
                              <a href={`/books/${b.id}`} className="min-w-0 flex-1 transition hover:text-gold">
                                <span className="block font-semibold">
                                  {b.title}
                                  {b.format === "pdf" && <span className="ml-2 rounded border border-bf-ink/20 px-1.5 py-0.5 align-middle text-[10px] font-semibold tracking-wide text-bf-ink/60">PDF</span>}
                                </span>
                                <span className="block text-sm text-bf-ink/60">{b.author}</span>
                                <span className="block text-xs text-bf-ink/55">{status}</span>
                                {online && <span className="block text-xs text-bf-ink/45">Stored online: downloads when you open it.</span>}
                              </a>
                            ) : (
                              <div className="min-w-0 flex-1">
                                <span className="block font-semibold">
                                  {b.title}
                                  {b.format === "pdf" && <span className="ml-2 rounded border border-bf-ink/20 px-1.5 py-0.5 align-middle text-[10px] font-semibold tracking-wide text-bf-ink/60">PDF</span>}
                                </span>
                                <span className="block text-sm text-bf-ink/60">{b.author}</span>
                                <span className="block text-xs text-bf-ink/55">{status}</span>
                                <span className="block text-xs text-bf-ink/45">The file isn&apos;t on this device.</span>
                              </div>
                            )}
                            {!onDevice &&
                              !online &&
                              (b.source === "article" && b.sourceId ? (
                                <button
                                  onClick={() => void article(b.sourceId!.replace(/^article:/, ""))}
                                  disabled={!!fetchingArticle}
                                  aria-label={`Fetch ${b.title} again`}
                                  className="shrink-0 rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag transition hover:bg-amber-300 disabled:opacity-50"
                                >
                                  {fetchingArticle ? "Fetching…" : "Fetch again"}
                                </button>
                              ) : source ? (
                                <button
                                  onClick={() => add(source)}
                                  disabled={!!adding}
                                  aria-label={`Download ${b.title}`}
                                  className="shrink-0 rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag transition hover:bg-amber-300 disabled:opacity-50"
                                >
                                  {adding === source.sourceId ? "Downloading…" : "Download"}
                                </button>
                              ) : (
                                <>
                                  <label
                                    htmlFor={`file-${b.id}`}
                                    className="shrink-0 cursor-pointer rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag transition hover:bg-amber-300"
                                  >
                                    Add the file on this device
                                  </label>
                                  <input
                                    id={`file-${b.id}`}
                                    type="file"
                                    accept=".epub,.pdf,application/epub+zip,application/pdf"
                                    aria-label={`Add the file for ${b.title}`}
                                    className="sr-only"
                                    onChange={(e) => {
                                      void upload(e.target.files?.[0], b.id);
                                      e.target.value = "";
                                    }}
                                  />
                                </>
                              ))}
                            {removing !== b.id && (
                              <button
                                onClick={() => setRemoving(b.id)}
                                aria-label={`Remove ${b.title}`}
                                className="shrink-0 rounded-full border border-bf-line/60 px-3 py-1.5 text-sm text-bf-ink/65 transition hover:border-bf-ink/30 hover:text-bf-ink"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                          {removing === b.id && (
                            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                              <span className="text-bf-ink/75">Remove it from every device?</span>
                              <button onClick={() => remove(b.id)} className="rounded-full bg-red-400/90 px-3 py-1 font-semibold text-bf-ontag">
                                Yes, remove
                              </button>
                              <button onClick={() => setRemoving("")} className="rounded-full border border-bf-line px-3 py-1 text-bf-ink/80">
                                Cancel
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
          </>
        )}
      </div>
    </main>
  );
}
