# Books: sync and files online

- **Books**: each device keeps a book's file in the browser's IndexedDB (`lib/books/books.ts`), and a copy is stored online so every device can open it (below).
  A book's id is the first 16 hex characters of its file's SHA-256, so the same file is the same book.
  Copy protection (any encryption other than font obfuscation, or `rights.xml`) is refused with `EpubError("drm")`.
  Plan and tickets: `.scratch/books/` and, for PDFs, `.scratch/books-pdf/` (local, gitignored); all planned work in both is done.
  `jszip` is a dependency, imported on demand so it only loads on Books pages;
  `fake-indexeddb` is a dev dependency for tests (create a fresh `new IDBFactory()` per test).
  `src/test/setup.ts` polyfills `Blob.arrayBuffer`, which jsdom lacks;
  `src/test/epub.ts` builds fake EPUBs.
- **Books sync** (`lib/books/booksDoc.ts`, doc key `books`, stored locally as `reel-radar-books`): one item per book, `{ entry (with `fileParts` once stored online and `sizes`, sentences per chapter, once a device has read the file), position?, finished? {done, at}, marks?, sayings?, removed?, updatedAt }`.
  `marks` are highlights (with an optional note), bookmarks and pause marks (kind `pause`: left by `markPause` in the book page when something outside the app pauses, through `usePlayer`'s `onOutsidePause` or the media session's pause; in-app Pause, the sleep timer and a chapter end leave none; one per sentence; kept out of `loadMarks`, listed by `loadPauseMarks` under the Marks screen's "To sort", kept with `keepPauseMark` or let go; older than `PAUSE_KEEP_MS` (7 days) they are hidden and dropped by `mergeMarks` and the next `putMark`), `{id: "<kind>:<chapter>:<sentence>" (plus "@2" for an EPUB), kind, chapter, sentence, text (≤500), note?, at, deleted?}`, merged mark by mark apart from `updatedAt` (`mergeMarks`, later `at` wins; a removal is a `deleted` marker without text);
  `rate {value, at}` on an item is that book's own speed; `sayings` on the doc itself are Say it like for all books, and a book's own saying for a word wins over them (`sayingsFor`).
  `saveMark`/`removeMark` mark the doc dirty at once (user actions, rare), merged three-way by id with the newest change winning.
  A removal is a marker, never a deletion: it is final (an older or newer copy of the book can't undo it) and it is how other devices learn to delete their file (`purgeRemoved()`).
  `savePosition()` writes locally after every sentence and does NOT mark the doc dirty;
  `commitPosition()` does, and is called when playback stops, the chapter changes, and the page is left or hidden (`pushPosition()` also pushes at once).
  The adapter's push delay is 5 s.
  That batching keeps writes near 300 a month: don't mark the doc dirty per sentence.
  Before this doc existed the library was in `books-library-v1` and `books-position-v1`;
  `readDoc()` moves those over once.
  Adding a file for a book that is already in the library (from another device) stores the file under the existing id and keeps its place (`restored`); a catalogue book is matched by `sourceId` when its edition has changed.
- **Book files online** (`lib/books/bookParts.ts`, `api/books/files/[id]/[part]` GET/PUT, `api/books/files/[id]` DELETE; owner asked for Turso on 2026-12-20): a file is stored as docs `bookfile-<id>-<n>` `{data (base64), of, at}`, pieces of at most `PART_BYTES` (1.5 MB, like media; Vercel caps a request and a response at 4.5 MB), at most `MAX_PARTS` (34, for 50 MB).
  They go through `readDoc`/`writeDoc`/`deleteDocs` (counted), stay out of `DOC_KEY` and `/api/sync`, and are not encrypted (book text, not money).
  GET answers `private, immutable` with `X-Book-Parts`;
  PUT needs `?of=` and checks id (`BOOK_FILE_ID`, 16 hex), piece and size;
  DELETE removes all `MAX_PARTS` keys in one write.
  `uploadBookFile` PUTs the pieces in order, then `setFileParts` notes `entry.fileParts` in the synced doc (merged as the larger of both copies, so a place saved on another device can't drop it); if the book was removed meanwhile it DELETEs instead.
  `storeMissingFiles` (the library calls it after its sync and after each add; one round at a time, a failure ends the round) stores every local book without `fileParts`, showing "Saving “…” online".
  `openBook(id, onFetch)` fetches a missing file when `fileParts` is set (`fetchBookFile`: pieces in order, the whole must hash to `entry.hash`, then it is kept in IndexedDB); the book page syncs the library and tries again when the first try finds nothing, and shows `BookFileError` messages (other failures keep the generic "isn't on this device").
  The library links a book that is only online ("Stored online: downloads when you open it.").
  `removeBook` DELETEs the online copy when there is one (offline, the pieces just stay).
  Usage: storing a book is one write per piece, once; each other device reads each piece once (then the browser keeps the file); a function call and the file's size in bandwidth per piece moved.
