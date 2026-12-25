# Books

Pages: `src/app/books/`. Logic: `src/lib/books/`. Tests while working: `npm run test:books`.

## Always

- Words to use for its ideas are in `src/app/books/GLOSSARY.md`.
- Files stay in this browser's IndexedDB, with a copy stored online. A book's id comes from its file's SHA-256.
- **Changing what `parseEpub` reads moves every saved place and mark.** Read `docs/books/formats.md` and `docs/adr/0002-saved-places-are-tied-to-the-numbering.md` before touching it. `epubOld.ts` is frozen.
- `savePosition()` runs after every sentence and must not mark the doc dirty; `commitPosition()` does.
- Removing a book leaves a marker that is final. Never delete the item itself.
- Scrolling never moves the place (`docs/adr/0001-scrolling-never-moves-the-place.md`).
- `jszip`, pdf.js, tesseract and Readability are imported on demand. Keep it that way.
- Text comes from files and web pages: long links and titles must wrap, and grids need `grid-cols-1` on a phone.

## Read when the task touches it

- `docs/books/reader.md`: the book page: display settings, scrolling, bars, menus
- `docs/books/player.md`: reading aloud, voices, Phonon and its model files
- `docs/books/library.md`: shelves, search page, highlights, listening stats
- `docs/books/formats.md`: reading EPUBs and PDFs, pictures, sentence numbering
- `docs/books/sources.md`: Gutenberg, Standard Ebooks, LibriVox, articles, pasted text, photos, followed sites
- `docs/books/sync.md`: the `books` doc, marks, book files online
- `docs/books/files.md`: what each file is for
