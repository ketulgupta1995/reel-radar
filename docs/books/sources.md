# Books: catalogues, articles, photos, sites

- **Articles** (`lib/books/articles.ts`, `lib/books/articleUrl.ts`, `api/books/article`): a web page becomes a one-chapter EPUB (`articleEpub`: title as the heading, paragraphs as escaped text, fixed zip dates so the same article gives the same bytes) added with `addBook(bytes, "article", "article:<address>")`, so it is read aloud, read, stored online and counted like any book, and the same link is added once.
  `GET /api/books/article?url=` fetches the page for the browser (other sites don't allow cross-origin reads); it is a server-side fetch of an address it is given, so keep its guards: `cleanArticleUrl` (http(s) only, no credentials), refuse `localhost`/`.local`/`.internal` and any name that resolves to a private, loopback, link-local, CGNAT, multicast or reserved address (`isPrivateAddress`, IPv4 and IPv6, every resolved address), on every redirect too (`redirect: "manual"`, at most 4), a 10 s timeout, HTML only, at most 3 MB (declared and streamed), and the HTML goes back as a JSON string, never served as a page. (A DNS answer can change between the check and the fetch; the route is behind the login.) The browser parses it with `DOMParser` (inert) and `@mozilla/readability` (imported on demand), keeps the innermost blocks' text, and drops paragraphs that repeat the title or byline.
  The library has a "Paste a link to an article" box, adds `?article=<address>` on open (the address is cleared at once), and offers "Fetch again" for an article whose file isn't on the device.
  The Planner's share sheet shows "Read aloud in Books" (a plain link to `/books?article=`) when the shared text has a web link (`articleUrlIn`).
  Usage: one function call and the page's size per article added.
- **Pasted text** (`textArticle`/`addText` in `lib/books/articles.ts`): the + Add panel's text box makes the same one-chapter EPUB, source `article` with no `sourceId` (nothing to fetch again), author "Pasted text", at most `MAX_PASTE` (500,000) characters.
  A short first line is the title, else "Pasted text, <day>";
  Markdown signs are dropped.
  Text shared to the Planner offers "Read this text aloud in Books" (`sharedTextIn`; with a link beside it only from 100 characters): the whole text goes to Books through `sessionStorage` (`SHARED_TEXT_KEY`), not the address, and Books adds it once on opening, or leaves it in the text box with the reason.
  The share ends up in a GET address, which hosts cap at roughly 14 KB, so very long text has to be pasted.
- **Photos of pages** (`lib/books/pagePhotos.ts`, `app/books/PhotoPages.tsx`): + Add takes a photo (`capture`, the phone's own camera app, so `Permissions-Policy: camera=()` stays) or several (sorted by file name) and opens a full screen over the library (z-60, above Log out): put the pages in order, turn and crop them, read them, check each page's text beside its photo (doubtful words marked, `markDoubts`), then `addText`.
  Reading is in the browser with `tesseract.js` (imported on demand; its worker, engine and English data come from jsDelivr); photos are never sent or stored, and everything is gone once the screen closes.
  A page changed by a crop, turn or retake loses its `result` and is read again; a page's text is `pageTexts` of all pages (repeated headers need them all) unless you corrected it.
  `createWorker` never settles when the language data can't be fetched, so `openReader` rejects from `errorHandler`; keep that.
  English only; two columns are cropped as two photos.
- **Followed sites** (`lib/books/feeds.ts`, `app/books/Feeds.tsx`): `feeds` in the `books` doc (`Feed {url, title, at, gone, deleted?}`, at most `MAX_FEEDS` 20; `mergeFeeds`: the later `at` wins, `gone` is a union, unfollowing leaves a marker).
  `gone` holds short keys (`postKey`) of posts added or skipped, trimmed to those still in the feed.
  Posts are kept per device (`books-feed-posts-v1`, the newest 30 a site) and a site is asked again only when the library opens and `CHECK_EVERY_MS` (3 h) has passed, or by Check now; a failure waits its turn too.
  Following shows the 3 newest posts.
  The library shows them as one line ("3 new posts from 1 site") that opens the list.
  A post is fetched only when you add it (then an ordinary article); don't add posts by themselves, since each costs a function call and database writes.
  Feeds come through `GET /api/books/article?feed=1&url=`, the same guarded fetch that also lets XML and plain text through; a web page's feed is found from its `<link rel="alternate">`.
  Feed text is untrusted: parsed with `DOMParser`, shown as text only.
  Usage: one function call per site per check, one doc write per add or skip.
- **Standard Ebooks** (`lib/books/standardEbooks.ts`): the site allows cross-origin requests, so search and download run in the browser and cost no Vercel usage.
  It has no search API, so `parseResults()` reads the search page's markup (`li[typeof="schema:Book"]`, inside `main.ebooks`); a page without `main.ebooks` is reported as a changed layout, not as an empty list.
  Download addresses follow `/ebooks/<path>/downloads/<path with / as _>.epub`, and `downloadEpub()` refuses any other host.
  Library entries from a catalogue carry `sourceId` (`standard-ebooks:<path>`), which is how a result shows "In your library".
- **Gutenberg** (`lib/books/gutenberg.ts`, `api/books/gutenberg/[id]`, `api/books/gutendex`): a search asks Gutendex through `GET /api/books/gutendex?search=` (the route still accepts `topic=`, now unused) (most popular first, matches parts of words; one function call, 6 s timeout, Next's data cache keeps Gutendex's answer a day, the browser keeps ours a day via `cachedJson`; only contacts gutendex.com, at most 100 characters) and, at the same time, Gutenberg's own OPDS feed from the browser (`sort_order=downloads`).
  Gutendex's answer is used if it arrives within `GUTENDEX_WAIT_MS` (4 s), else the feed's: Gutendex often times out (it was dropped once for that), so never make search depend on it.
  Covers are `cache/epub/<n>/pg<n>.cover.medium.jpg`.
  Standard Ebooks refuses to show its covers on other sites (403 for cross-site image requests), so its results have none of their own;
  `mergeResults` gives the kept edition the Gutenberg duplicate's cover.
  Its EPUB files don't allow cross-origin requests, so `GET /api/books/gutenberg/<number>` fetches `cache/epub/<n>/pg<n>.epub` (the small no-illustrations edition) and refuses anything over 4.4 MB, Vercel's response limit being 4.5 MB.
  The route only accepts digits and only contacts gutenberg.org; keep it that way (it is a server-side fetch).
  `mergeResults()` lists a book once when title and a name match, Standard Ebooks first.
  A failing source gives a note, not an empty list.
- **LibriVox** (`lib/books/librivox.ts`, `api/books/librivox`, `app/books/[id]/RecordingPlayer.tsx`): LibriVox's API has no cross-origin access, so `GET /api/books/librivox?title=&author=` (a short list, no sections, recordings by the author's surname first) and `?id=` (one recording with its sections) ask it, with a timeout and `maxDuration`.
  The route only passes on https archive.org audio addresses, because the browser plays them; keep that filter.
  Audio streams from archive.org straight to an `<audio>` element, so it costs no function calls.
  The user picks the recording; never attach one automatically (a title can match the wrong book).
  The choice is `recording` on the book's item in the `books` doc, with its own `recordingAt` so a choice made on one device and a place saved on another both survive the merge.
  A recording has no sentence timings and its sections don't match chapters 1:1, so only the section is tracked: it is stored as the position's `chapter` (sentence 0), and switching modes keeps that number, clamped to what the other side has.
  Which way a book is listened to is per device (`books-mode-v1`).
