"use client";

import { GoalNote } from "@/components/GoalNote";
import { BOOKS_SOURCE } from "@/lib/todos/goals";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddResult, BookEntry, addBook, addUpload, errorText, loadLibrary, loadVoicePrefs, localIds, purgeRemoved, removeBook, storeMissingFiles } from "@/lib/books/books";
import { Feed, ShelfBook, loadFeeds, loadPauseMarks, loadShelf, syncBooks, unfollowFeed, useBooksSync } from "@/lib/books/booksDoc";
import { coverOf } from "@/lib/books/bookCovers";
import { Articles } from "./Articles";
import { BookCover } from "./BookCover";
import { CloudIcon, MissingIcon, Shelf, Whereabouts, statusOf } from "./Shelf";
import { addArticle, addText } from "@/lib/books/articles";
import { PhotoButtons, PhotoPages } from "./PhotoPages";
import { SHARED_TEXT_KEY, SharedText } from "@/lib/books/articleUrl";
import { NewPost, checkFeeds, feedProblem, follow, letGo, newPosts } from "@/lib/books/feeds";
import { FIELD, Following, NewPosts, SECONDARY } from "./Feeds";
import { articleQueue, moveInQueue } from "@/lib/books/articleQueue";
import { voiceOnDevice } from "@/lib/books/neuralVoices";
import { sizesTimeLeft } from "@/lib/books/timeLeft";
import { NothingFound, downloadFound, explainNothingFound, foundFromEntry, matchesQuery, searchCatalogue, sourceName } from "@/lib/books/catalogue";
import type { Found } from "@/lib/books/sources";

const added = (r: AddResult, expectedId?: string) => {
  const title = `“${r.entry.title}”`;
  if (r.restored) return `Added the file for ${title}. Your place is kept.`;
  if (r.existing) return `${title} is already in your library.`;
  return expectedId && expectedId !== r.entry.id ? `That's a different edition, so ${title} was added as a new book.` : `Added ${title}.`;
};

// Searching starts this long after typing stops (Enter searches at once).
export const SEARCH_DELAY_MS = 450;
const MIN_QUERY = 2;

function Cover({ src, title, className }: { src?: string; title: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span aria-hidden className={`${className} flex items-center justify-center bg-bf-s2 font-bfd text-xl font-black text-bf-ink/40`}>
        {title.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- small catalogue covers from Gutenberg and Standard Ebooks
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className={`${className} bg-bf-s2 object-cover`} />;
}

const BUTTON = "shrink-0 rounded-full bg-gold px-4 py-1.5 text-sm font-semibold text-bf-ontag transition hover:bg-amber-300 disabled:opacity-50";

const ICON = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-bf-s2";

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
  const [storing, setStoring] = useState("");
  const [toSort, setToSort] = useState<{ total: number; top: { id: string; title: string } | null }>({ total: 0, top: null });
  const [menu, setMenu] = useState(""); // the book whose ⋯ menu is open
  const [picked, setPicked] = useState({ reading: "", finished: "" }); // the book facing out on each shelf ("" = the one read last; none among the finished)
  const [searchOpen, setSearchOpen] = useState(false); // the search box, behind its button (always open with an empty library)
  const searchBox = useRef<HTMLInputElement>(null);
  const [covers, setCovers] = useState<Record<string, string>>({}); // blob URLs of covers read on this device
  const asked = useRef(new Set<string>());
  const [rate, setRate] = useState(1); // the voice's speed, for times left of books without a speed of their own (read in an effect)
  const [voiceHere, setVoiceHere] = useState(false); // the voice is downloaded on this device
  const [, setQueueOrder] = useState(0); // bumped when the article queue is rearranged
  useEffect(() => {
    setRate(loadVoicePrefs().rate);
    void voiceOnDevice().then(setVoiceHere);
  }, []);
  useEffect(() => {
    for (const id of here ?? []) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void coverOf(id).then((blob) => blob && setCovers((c) => ({ ...c, [id]: URL.createObjectURL(blob) })));
    }
  }, [here]); // the title being stored online
  const [link, setLink] = useState(""); // an article's address, typed or pasted
  const [fetchingArticle, setFetchingArticle] = useState("");
  const [paste, setPaste] = useState({ title: "", text: "" }); // text to add as an article
  const [photos, setPhotos] = useState<File[] | null>(null); // photos of pages: their screen is open, started with these
  const [site, setSite] = useState(""); // a site to follow, typed or pasted
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [posts, setPosts] = useState<NewPost[]>([]);
  const [feedBusy, setFeedBusy] = useState<"" | "following" | "checking">("");
  const [addOpen, setAddOpen] = useState(false); // the + Add panel: upload a file or paste an article link
  const [nothing, setNothing] = useState<NothingFound | "checking" | null>(null); // why a search found nothing
  const searchRun = useRef(0); // only the latest search may show its results
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const refresh = useCallback(() => {
    const library = loadLibrary();
    setBooks(library);
    setFeeds(loadFeeds());
    setPosts(newPosts(new Set(library.map((b) => b.sourceId))));
    const next = loadShelf();
    setShelf(next);
    // Pause marks to sort across all books, and the book with the most.
    const counts = [...next.reading, ...next.finished].map((b) => ({ id: b.entry.id, title: b.entry.title, n: loadPauseMarks(b.entry.id).length }));
    const top = counts.reduce<(typeof counts)[number] | null>((best, c) => (c.n && (!best || c.n > best.n) ? c : best), null);
    setToSort({ total: counts.reduce((t, c) => t + c.n, 0), top });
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
        return checkFeeds(); // only sites not asked in the last few hours
      })
      .then((asked) => asked && refresh());
  }, [refresh, storeOnline]);
  useBooksSync(() => void purgeRemoved().then(refresh));

  // Leaving the page stops a PDF that is still being read.
  useEffect(() => () => reader.current?.abort(), []);

  async function upload(file: File | undefined, expectedId?: string) {
    if (!file) return;
    setAddOpen(false);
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

  const runSearch = useCallback(async (q: string) => {
    clearTimeout(timer.current);
    const run = ++searchRun.current;
    const current = () => run === searchRun.current;
    setSearching(true);
    setSearched(q);
    setProblems([]);
    setNothing(null);
    try {
      const found = await searchCatalogue(q);
      if (!current()) return;
      setResults(found.results);
      setProblems(found.problems);
      setMessage("");
      if (!found.results.length) {
        setNothing("checking");
        const why = await explainNothingFound(q);
        if (current()) setNothing(why);
      }
    } catch (err) {
      if (!current()) return;
      setResults(null);
      setMessage(errorText(err));
    }
    if (current()) setSearching(false);
  }, []);

  // Search as you type, once typing stops; a short or cleared box clears the results.
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY) {
      clearTimeout(timer.current);
      searchRun.current++;
      setResults(null);
      setSearching(false);
      setNothing(null);
      return;
    }
    timer.current = setTimeout(() => void runSearch(q), SEARCH_DELAY_MS);
    return () => clearTimeout(timer.current);
  }, [query, runSearch]);

  function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q) void runSearch(q);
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
        setAddOpen(false);
        refresh();
        storeOnline();
      } catch (err) {
        setMessage(errorText(err));
      }
      setFetchingArticle("");
    },
    [refresh, storeOnline]
  );

  const addPasted = useCallback(
    async ({ title, text }: { title: string; text: string }) => {
      setMessage("");
      try {
        setMessage(added(await addText(text, title)));
        setPaste({ title: "", text: "" });
        setAddOpen(false);
        refresh();
        storeOnline();
      } catch (err) {
        // The text stays in the box (also text shared from another app), so it isn't lost.
        setPaste({ title, text });
        setAddOpen(true);
        setMessage(errorText(err));
      }
    },
    [refresh, storeOnline]
  );

  // The checked text of photos of pages. A failure is shown on their screen, which stays open.
  async function addPages(text: string, title: string, listen: boolean) {
    const result = await addText(text, title);
    if (listen) return location.assign(`/books/${result.entry.id}?listen=1`);
    setMessage(added(result));
    setPhotos(null);
    setAddOpen(false);
    refresh();
    storeOnline();
  }

  // Text shared from another app (the Planner's "Read this text aloud in Books"), taken once.
  useEffect(() => {
    const raw = sessionStorage.getItem(SHARED_TEXT_KEY);
    if (!raw) return;
    sessionStorage.removeItem(SHARED_TEXT_KEY);
    void addPasted(JSON.parse(raw) as SharedText);
  }, [addPasted]);

  async function followSite() {
    setFeedBusy("following");
    setMessage("");
    try {
      const { title, existing } = await follow(site);
      setMessage(existing ? `You already follow ${title}.` : `Following ${title}. Its new posts show under your articles.`);
      setSite("");
      refresh();
    } catch (err) {
      setMessage(errorText(err));
    }
    setFeedBusy("");
  }

  async function checkNow() {
    setFeedBusy("checking");
    await checkFeeds(true);
    refresh();
    setFeedBusy("");
  }

  // Posts become articles one after another; one that can't be fetched stays on the new list.
  async function addPosts(chosen: NewPost[]) {
    setMessage("");
    const done: NewPost[] = [];
    let problem = "";
    for (const post of chosen) {
      setFetchingArticle(post.url);
      try {
        await addArticle(post.url);
        done.push(post);
      } catch (err) {
        problem = `Couldn't add “${post.title}”: ${errorText(err)}`;
      }
    }
    letGo(done);
    setFetchingArticle("");
    const failed = chosen.length - done.length;
    const count = `Added ${done.length} ${done.length === 1 ? "article" : "articles"}.`;
    setMessage(!failed ? (chosen.length === 1 ? `Added “${chosen[0].title}”.` : count) : chosen.length === 1 ? problem : `${count} ${failed} couldn't be added. ${problem}`);
    refresh();
    if (done.length) storeOnline();
  }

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
  const q = query.trim();
  const matches = useMemo(
    () => (q ? [...shelf.reading, ...shelf.finished].filter(({ entry }) => matchesQuery(q, entry.title, entry.author)) : []),
    [q, shelf]
  );

  const addButton = (r: Found) =>
    owned.has(r.sourceId) ? (
      <span className="shrink-0 text-sm text-bf-ink/50">In your library</span>
    ) : (
      <button onClick={() => add(r)} disabled={!!adding} aria-label={`Add ${r.title}`} className={BUTTON}>
        {adding === r.sourceId ? "Adding…" : "Add"}
      </button>
    );

  const whereIs = ({ entry: b }: ShelfBook): Whereabouts => ((here?.has(b.id) ?? true) ? "here" : b.fileParts ? "online" : "missing");

  // A book's ⋯: getting its file back when it isn't on this device, and Remove.
  const bookMenu = (book: ShelfBook) => {
    const b = book.entry;
    const source = foundFromEntry(b);
    const get = "inline-flex h-11 shrink-0 cursor-pointer items-center rounded-lg bg-gold px-3.5 text-sm font-extrabold text-bf-ontag transition hover:bg-amber-300 disabled:opacity-50";
    return (
      <>
        <button
          onClick={() => setMenu(menu === b.id ? "" : b.id)}
          aria-label={`More for ${b.title}`}
          aria-expanded={menu === b.id}
          className="h-11 w-11 rounded-lg bg-bf-s2 text-base font-black"
        >
          ⋯
        </button>
        {/* Kept in the page and hidden by class while closed, so its file input stays ready. */}
        <div role="menu" aria-label={`Actions for ${b.title}`} className={`flex w-full flex-wrap items-center gap-2 ${menu === b.id || removing === b.id ? "" : "hidden"}`}>
          {whereIs(book) === "missing" &&
            (b.source === "article" && b.sourceId ? (
              <button onClick={() => void article(b.sourceId!.replace(/^article:/, ""))} disabled={!!fetchingArticle} aria-label={`Fetch ${b.title} again`} className={get}>
                {fetchingArticle ? "Fetching…" : "Fetch again"}
              </button>
            ) : source ? (
              <button onClick={() => add(source)} disabled={!!adding} aria-label={`Download ${b.title}`} className={get}>
                {adding === source.sourceId ? "Downloading…" : "Download"}
              </button>
            ) : (
              <>
                <label htmlFor={`file-${b.id}`} className={get}>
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
          {removing === b.id ? (
            <>
              <span className="text-sm text-bf-ink/75">Remove it from every device?</span>
              <button onClick={() => remove(b.id)} className="h-11 rounded-lg bg-red-400/90 px-3.5 text-sm font-extrabold text-bf-ontag">
                Yes, remove
              </button>
              <button onClick={() => setRemoving("")} className="h-11 rounded-lg bg-bf-s2 px-3.5 text-sm font-extrabold">
                Cancel
              </button>
            </>
          ) : (
            <button onClick={() => setRemoving(b.id)} aria-label={`Remove ${b.title}`} className="h-11 rounded-lg bg-bf-s2 px-3.5 text-sm font-extrabold">
              Remove
            </button>
          )}
        </div>
      </>
    );
  };

  // One of your own books among the search results.
  const match = (book: ShelfBook) => {
    const b = book.entry;
    const text = (
      <>
        <span className="w-11 shrink-0">
          <BookCover title={b.title} src={covers[b.id]} small />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{b.title}</span>
          <span className="block truncate text-sm text-bf-ink/60">{b.author}</span>
          <span className="block text-xs text-bf-ink/60">{statusOf(book)}</span>
        </span>
      </>
    );
    return (
      <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-bf-s1 px-3 py-2.5">
        {whereIs(book) === "missing" ? (
          <div className="flex min-w-0 flex-1 items-center gap-3">{text}</div>
        ) : (
          <a href={`/books/${b.id}`} className="flex min-w-0 flex-1 items-center gap-3 transition hover:text-gold">
            {text}
          </a>
        )}
        {bookMenu(book)}
      </li>
    );
  };

  const isBook = (b: ShelfBook) => b.entry.source !== "article";
  const articles = [...shelf.reading, ...shelf.finished].filter((b) => !isBook(b));
  // The book read most recently that isn't finished and has a place (until this device's files are listed, taken to be here, so the book facing out doesn't change).
  const continueBook = shelf.reading.find((b) => isBook(b) && b.position && whereIs(b) !== "missing");
  // Unfinished articles in queue order (Play all reads them back to back), then finished ones.
  const queue = articleQueue(articles); // queueOrder re-renders after a move
  const doneArticles = articles.filter((a) => a.finishedAt !== undefined);
  const articleLeft = (a: ShelfBook) => sizesTimeLeft(a.entry.sizes, a.position ?? { chapter: 0, sentence: 0 }, a.rate ?? rate)?.book ?? null;
  const readingBooks = shelf.reading.filter(isBook);
  const finishedBooks = shelf.finished.filter(isBook);
  const facing = readingBooks.find((b) => b.entry.id === picked.reading) ?? continueBook ?? readingBooks[0];
  const thisYear = finishedBooks.filter((b) => new Date(b.finishedAt!).getFullYear() === new Date().getFullYear()).length;
  const shelfProps = { covers, whereIs, rate, menu: bookMenu, offline: (b: ShelfBook) => voiceHere && !!here?.has(b.entry.id) };
  // One legend for the badges, under the shelves, when any shows.
  const badges = { online: false, missing: false };
  for (const b of [...readingBooks, ...finishedBooks]) {
    const where = whereIs(b);
    if (where !== "here") badges[where] = true;
  }

  const LABEL = "font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";

  return (
    <main>
      {photos && <PhotoPages first={photos} onAdd={addPages} onClose={() => setPhotos(null)} />}
      <div className="mx-auto max-w-5xl space-y-6 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
        <div className="flex items-center gap-1">
          <h1 className="flex-1 text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Books</h1>
          <button
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setQuery("");
              else setTimeout(() => searchBox.current?.focus());
            }}
            aria-expanded={searchOpen}
            aria-controls="search-box"
            aria-label="Search"
            className={`${ICON} ${searchOpen ? "text-gold" : ""}`}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </button>
          {busy && <span aria-hidden className="text-sm font-bold text-bf-ink/65">Adding…</span>}
          <button onClick={() => setAddOpen((o) => !o)} aria-expanded={addOpen} aria-controls="add-panel" aria-label={busy ? "Adding…" : "+ Add"} className={`${ICON} ${addOpen ? "text-gold" : ""}`}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
        <input
          id="upload-epub"
          type="file"
          accept=".epub,.pdf,application/epub+zip,application/pdf"
          aria-label="Upload an EPUB or PDF"
          disabled={busy}
          className="sr-only"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <GoalNote source={BOOKS_SOURCE} />
        {addOpen && (
          <section id="add-panel" aria-label="Add a book or article" className="space-y-3 rounded-2xl bg-bf-s1 p-4">
            <label htmlFor="upload-epub" className="block cursor-pointer rounded-xl bg-bf-s2 px-4 py-3 text-sm font-extrabold transition hover:text-gold">
              Upload an EPUB or PDF you own
            </label>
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
                className={FIELD}
              />
              <button
                disabled={!!fetchingArticle || !link.trim()}
                className={SECONDARY}
              >
                {fetchingArticle ? "Fetching…" : "Add article"}
              </button>
            </form>
            <div role="group" aria-label="Photos of pages" className="space-y-1.5">
              <PhotoButtons onPick={setPhotos} />
              <p className="text-xs text-bf-ink/55">Printed pages in English. Read on this device; the photos aren&apos;t kept.</p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (paste.text.trim()) void addPasted(paste);
              }}
              className="space-y-2"
            >
              <textarea
                aria-label="Text to listen to"
                rows={4}
                value={paste.text}
                onChange={(e) => setPaste({ ...paste, text: e.target.value })}
                placeholder="Or paste text: notes, a long message, an answer"
                className={`${FIELD} block w-full`}
              />
              {paste.text.trim() && (
                <div className="flex gap-2">
                  <input aria-label="Title for the text" value={paste.title} maxLength={200} onChange={(e) => setPaste({ ...paste, title: e.target.value })} placeholder="Title (optional)" className={FIELD} />
                  <button className={SECONDARY}>Add text</button>
                </div>
              )}
            </form>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (site.trim() && !feedBusy) void followSite();
              }}
              className="flex gap-2"
            >
              <input
                aria-label="Site to follow"
                inputMode="url"
                autoCapitalize="none"
                value={site}
                onChange={(e) => setSite(e.target.value)}
                placeholder="Blog or newsletter address"
                className={FIELD}
              />
              <button disabled={!!feedBusy || !site.trim()} className={SECONDARY}>
                {feedBusy === "following" ? "Looking…" : "Follow"}
              </button>
            </form>
            {feeds.length > 0 && (
              <Following
                feeds={feeds}
                problem={feedProblem}
                checking={feedBusy === "checking"}
                onCheck={() => void checkNow()}
                onUnfollow={(url) => {
                  unfollowFeed(url);
                  refresh();
                }}
              />
            )}
          </section>
        )}
        {fetchingArticle && !addOpen && (
          <p className="text-xs text-bf-ink/55" aria-live="polite">
            Fetching the article…
          </p>
        )}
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
        <form id="search-box" onSubmit={search} role="search" className={`relative ${searchOpen || q || !books.length ? "" : "hidden"}`}>
          <label htmlFor="book-search" className="sr-only">
            Search for a book
          </label>
          <input
            ref={searchBox}
            id="book-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            placeholder="Search your library and free books"
            enterKeyHint="search"
            className="w-full rounded-2xl border border-bf-line/60 bg-bf-s1 py-3 pl-4 pr-24 text-base font-semibold text-bf-ink outline-none placeholder:font-normal placeholder:text-bf-ink/40 focus:border-gold/50"
          />
          {searching && (
            <span role="status" className="absolute right-4 top-1/2 -translate-y-1/2 font-bfm text-[11px] text-bf-ink/55">
              Searching…
            </span>
          )}
        </form>
        {message && (
          <p role="status" className="text-sm text-bf-ink/80">
            {message}
          </p>
        )}

        {q ? (
          <>
            {matches.length > 0 && (
              <section className="space-y-2" aria-label="Your books">
                <h2 className={LABEL}>Your books</h2>
                <ul className="space-y-2">{matches.map(match)}</ul>
              </section>
            )}
            {q.length < MIN_QUERY && !results && !matches.length && <p className="text-sm text-bf-ink/55">Keep typing to search free books.</p>}
            {results && (
              <section aria-label="Search results" className="space-y-2">
                <h2 className={LABEL}>Free books for “{searched}”</h2>
                {problems.map((p) => (
                  <p key={p} role="status" className="text-sm text-bf-ink/65">
                    {p} Showing the other source only.
                  </p>
                ))}
                {results.length === 0 && (
                  <div className="space-y-2 rounded-2xl bg-bf-s1 px-4 py-3 text-sm">
                    <p className="font-semibold">No free books found for “{searched}”.</p>
                    {nothing === "checking" && <p className="text-bf-ink/55">Checking why…</p>}
                    {nothing && nothing !== "checking" && nothing.kind === "copyright" && (
                      <>
                        <p className="text-bf-ink/75">
                          “{nothing.book.title}”{nothing.book.author && ` by ${nothing.book.author}`}
                          {nothing.book.year && ` (${nothing.book.year})`} is still under copyright, so the free catalogues don&apos;t have it.
                          Upload an EPUB you own.
                        </p>
                        <label htmlFor="upload-epub" className="inline-block cursor-pointer rounded-lg bg-bf-s2 px-3 py-1.5 font-extrabold">
                          Upload a file
                        </label>
                      </>
                    )}
                    {nothing && nothing !== "checking" && nothing.kind === "elsewhere" && (
                      <>
                        <p className="text-bf-ink/75">
                          Did you mean “{nothing.book.title}”{nothing.book.author && ` by ${nothing.book.author}`}? It should be free, but these catalogues
                          don&apos;t list it under those words.
                        </p>
                        {nothing.tryQuery && (
                          <button onClick={() => setQuery(nothing.tryQuery!)} className="rounded-lg bg-bf-s2 px-3 py-1.5 font-extrabold">
                            Search for “{nothing.tryQuery}”
                          </button>
                        )}
                      </>
                    )}
                    {nothing && nothing !== "checking" && nothing.kind === "unknown" && (
                      <p className="text-bf-ink/75">No book matches those words anywhere. Check the spelling, or try just the title or the author&apos;s surname.</p>
                    )}
                  </div>
                )}
                {results.map((r) => (
                  <div key={r.sourceId} className="flex items-center justify-between gap-3 rounded-2xl bg-bf-s1 px-3 py-2.5">
                    <Cover src={r.cover} title={r.title} className="h-16 w-11 shrink-0 rounded-md" />
                    <div className="min-w-0 flex-1">
                      <span className="block font-semibold">{r.title}</span>
                      <span className="block text-sm text-bf-ink/60">
                        {r.author} · {sourceName(r)}
                      </span>
                    </div>
                    {addButton(r)}
                  </div>
                ))}
              </section>
            )}
          </>
        ) : (
          <>
            {books.length === 0 ? (
              <section className="rounded-2xl bg-bf-s1 p-6">
                <h2 className="text-xl font-bold">Your library is empty</h2>
                <p className="mt-2 text-sm text-bf-ink/65">Add a book in one of two ways:</p>
                <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-bf-ink/80">
                  <li>Search for a free book by title or author.</li>
                  <li>Upload an EPUB or PDF file you already own, without copy protection, from + Add.</li>
                </ul>
              </section>
            ) : (
              <>
                {readingBooks.length > 0 && (
                  <section aria-label="Reading">
                    <Shelf
                      {...shelfProps}
                      label="Your library"
                      books={readingBooks}
                      picked={facing.entry.id}
                      onPick={(id) => setPicked({ ...picked, reading: id })}
                      continueId={continueBook?.entry.id}
                    />
                  </section>
                )}
                <div className={`grid grid-cols-1 gap-x-9 gap-y-7 ${articles.length > 0 && finishedBooks.length > 0 ? "lg:grid-cols-2" : ""}`}>
                  {articles.length > 0 && (
                    <Articles
                      queue={queue}
                      done={doneArticles}
                      left={articleLeft}
                      missing={(a) => whereIs(a) === "missing" && !!a.entry.sourceId}
                      fetching={!!fetchingArticle}
                      onFetch={(a) => void article(a.entry.sourceId!.replace(/^article:/, ""))}
                      onMove={(a, by) => {
                        moveInQueue(queue, a.entry.id, by);
                        setQueueOrder((n) => n + 1);
                      }}
                      onRemove={(id) => void remove(id)}
                    />
                  )}
                  {finishedBooks.length > 0 && (
                    <section aria-label="Finished" className="space-y-3 lg:-order-1">
                      <div className="flex min-h-11 items-center justify-between gap-3">
                        <h2 className="text-[19px] font-extrabold">Finished</h2>
                        {thisYear > 0 && <span className="font-bfm text-xs font-bold text-bf-ink/65">{thisYear} this year</span>}
                      </div>
                      <Shelf {...shelfProps} small label="Finished books" books={finishedBooks} picked={picked.finished} onPick={(id) => setPicked({ ...picked, finished: id })} />
                    </section>
                  )}
                </div>
                {(badges.online || badges.missing) && (
                  <p aria-label="What the badges mean" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-bf-ink/60">
                    {badges.online && (
                      <span className="flex items-center gap-1.5">
                        <CloudIcon /> Stored online: downloads when you open it
                      </span>
                    )}
                    {badges.missing && (
                      <span className="flex items-center gap-1.5">
                        <MissingIcon /> Not on this device: add the file from ⋯
                      </span>
                    )}
                  </p>
                )}
                {toSort.top && (
                  <a href={`/books/${toSort.top.id}?marks=1`} className="inline-block rounded-xl bg-bf-s2 px-4 py-2.5 text-sm font-extrabold transition hover:text-gold">
                    {toSort.total} {toSort.total === 1 ? "mark" : "marks"} to sort
                    <span className="block text-xs font-normal text-bf-ink/65">Most in {toSort.top.title}</span>
                  </a>
                )}
              </>
            )}
            <NewPosts
              posts={posts}
              busy={fetchingArticle}
              onAdd={(p) => void addPosts([p])}
              onAddAll={(p) => void addPosts(p)}
              onLetGo={(p) => {
                letGo([p]);
                refresh();
              }}
            />
          </>
        )}
      </div>
    </main>
  );
}
