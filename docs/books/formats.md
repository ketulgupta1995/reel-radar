# Books: reading EPUBs and PDFs

- **Reading an EPUB** (`lib/books/epub.ts` over `epubFile`, `epubContents`, `epubText`): chapters are the places the file's contents list names (nested entries only when they open another file or are named like a chapter; an unlisted file joins the chapter before it unless it opens with an h1/h2; with fewer than two usable places, one chapter per file).
  The title, copyright and contents pages at the front are one "Opening pages" chapter and `ParsedBook.start` is the chapter a new book opens at.
  All text is read, whatever element it is in.
  Note numbers are dropped (a linked marker, or a raised number right after a word or punctuation, so x², km² and verse numbers stay); the notes come with their sentence (`Chapter.notes`, shown by `SentenceActions`, marked `*`), and a note's own text is left out of the reading only when it is typed or classed as a footnote and something refers to it.
  `Chapter.paragraphs` and `headings` hold first-sentence indexes;
  `usePlayer` adds `pausesOf()` as silence inside the sentence's last clip, not with a timer, because timers are held back while the screen is locked.
- **Pictures in an EPUB** (`Chapter.pictures`, `app/books/[id]/Pictures.tsx`): listed beside the text (`before` = the paragraph each comes before), never in it, so they can't change the sentence numbering; keep it that way.
  Only files inside the EPUB (no web addresses), JPEG/PNG/WebP/GIF/SVG.
  An SVG can hold scripts, so it is only ever shown as a `data:` address in an `<img>`, never a `blob:` one, which would run in this app's origin when opened in its own tab.
  The parser leaves out ornaments (one file used over 5 times), hidden and `role="presentation"` ones; the reader leaves out spacers and small symbols from inside a sentence (`inline`; the sentence has a gap there, as it always had).
  `size` is in ems, when the book sizes an equation to its text.
  `usePictures` reads a chapter's pictures from the file on this device (`bookPictures`) and shows them all at once, then the page goes back to your place: no database reads or writes.
  PDFs, articles (`articleEpub` keeps text only) and Gutenberg downloads (the no-illustrations file, for Vercel's response limit) have none.
- **Changing what `parseEpub` reads moves every saved place and mark**, since both are chapter and sentence numbers.
  It was done once, on 2026-12-22: a place in the new numbering has `v: 2`, a mark's id ends in `@2` (PDFs have neither; their numbering didn't change), and `updatePlaces()` (`lib/books/books.ts`, on opening a book and when another device sends old ones) moves the rest by matching text (`movePlaces` in `booksDoc.ts`: one write, times kept, removal markers for the old ids; a recording's place is a section number and stays).
  `/books/<id>?at=c:s&old=1` is a link in the old numbering.
  Another change needs the same treatment: freeze the current reader beside `epubOld.ts` and use a new version (`docs/adr/0002-…`).
- **PDFs in Books** (`lib/books/pdf.ts`): the type is told from the bytes (`isPdf()`: a `%PDF-` header in the first 1 KB), never the file name, in `addBook()` and `openBook()`.
  `parsePdf()` returns the same `ParsedBook` as `parseEpub()`, so the player, chapter list, position and sync don't know the difference: a PDF's chapters are the top-level entries of its outline when it has one that points at pages (`outlineStarts()`: entries in page order, unresolvable ones skipped, the first of two on one page kept, text before the first entry an opening chapter titled by page range), otherwise groups of 10 pages titled "Pages 1–10" (a position is chapter plus sentence).
  Nested outline entries are ignored.
  Its title and author come from the PDF's metadata, else the file name and "Unknown author".
  A library entry has `format: "pdf"` for a PDF; an EPUB's entry has no `format`, so older entries and older clients are unaffected (an older client that moves a PDF's place keeps `format`, since it copies the entry whole; the file-restore, different-edition and removal flows are the same for PDFs and EPUBs, and are tested for both).
  `pdfjs-dist` (the `legacy` build, pinned) is imported on demand so it only loads on Books pages; in a browser it reads on its own worker (`GlobalWorkerOptions.workerSrc`, set only when `Worker` exists), and without one (tests, Node) it uses its built-in fallback.
  It takes over the buffer it is given, so `parsePdf()` passes a copy.
  A PDF is untrusted input: fonts aren't loaded (`disableFontFace`), XFA is off, and text only leaves as plain strings.
  `src/test/pdf.ts` builds fake text PDFs (`textPdf()`, `pdfFile()`) with standard Helvetica;
  `gpayPdf.ts` can't be used for this, because its stand-in font only its own reader understands.
  `PdfError` has four codes: `invalid` (damaged or not a PDF), `scan` (no text anywhere; pages without text are skipped, so a mostly scanned PDF still reads), `encrypted` (pdf.js asks for a password) and `limit` (over `MAX_PDF_PAGES` pages or `MAX_PDF_CHARS` characters; `parsePdf()` takes lower limits as its third argument for tests).
  A PDF encrypted with only an owner password opens in pdf.js, so it is read; it is not refused.
  `addBook()` refuses bytes that are neither a PDF nor a zip with `EpubError("invalid")`, and anything over 50 MB before reading it.
  Reading reports progress and can be stopped: `parsePdf()` takes `onProgress(pagesRead, pages)` (after every page, which also yields to the browser between pages) and an `AbortSignal` (an `AbortError`, nothing added);
  `addUpload()`/`addBook()` pass them through as `ReadHooks`, and the Books page shows a `<progress>` bar and aborts when it unmounts. pdf.js itself parses on its own worker thread in a browser; the main thread only joins the text, splits sentences and hashes the file.
  Text cleanup lives in `lib/books/pdfText.ts` (heuristics; thresholds are constants at its top): `linesOf()` in `pdf.ts` turns pdf.js items into lines with their `y` and height;
  `stripPageFurniture()` drops bare page numbers and lines (≤ 80 characters, digits ignored) that repeat among a page's first or last 2 lines on at least half the pages (and at least 3), and never on documents of fewer than 3 pages or on pages of fewer than 5 lines;
  `paragraphsOfPage()` joins lines, starting a paragraph at a gap over 1.6 line heights or where text jumps back up the page, and rejoins a word hyphenated at a line end (the hyphen goes when the next line starts in lower case, so a real compound split over two lines, "well-" "known", loses its hyphen);
  `joinPages()` carries an open paragraph (not ending in `. ! ? … ” ’ ) ] :`) over the page break.
  Sentences are split per paragraph.
  `looksMultiColumn()` guesses columns from where text sits (`spansOf()` in `pdf.ts`): a page counts when a clear strip (≥ 12 points) in its middle 40% is crossed by at most 10% of its text pieces and each side holds ≥ 5 pieces and ≥ 25% of them, and the PDF is flagged when at least 30% of its text pages (≥ 10 pieces) count.
  It only sets `ParsedBook.warning` (a note the book page shows above the player; text is never reordered).
  Plan and tickets: `.scratch/books-pdf/` (all done).
