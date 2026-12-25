# Movies (Reel Radar)

Pages: `src/app/reel-radar/`. Logic: `src/lib/reel-radar/`. Tests while working: `npm run test:movies`.

## Always

- **Title identity**: a title is identified by `keyOf(t)` → `"movie:123"` / `"tv:123"`. A TMDB id alone isn't unique across media types.
- **State shape** (`State` in `lib/reel-radar/storage.ts`): `watched`, `watchlist` (full `Title` objects), and `displayed`, `shown`, `dismissed` (key strings).
  `displayed`/`shown` (the `history` doc) came from the old Discover and Recommendations pages; nothing adds to them now, but keep them for older copies.
  A `Title` carries the additive `reaction` (love/like/dislike), `watchedAt`, `addedAt`, `runtime`, `episodes` and `enrichedAt`;
  `toStored` drops `match`, `why`, `trailerYoutubeId` and `similarityScore` and keeps at most 12 keywords.
  Change state only through `lib/reel-radar/library.ts` helpers inside `useMovies().change`.
  If you add a field, update all of these together in `lib/syncDocs.ts`: `empty()`, `libraryOf()`/`historyOf()` and `mergeLibrary()`/`mergeHistory()`, plus import/export.
- **localStorage key** `reel-radar-v1` holds user data. Don't rename it or change the shape in ways that break existing saved data. Make migrations additive.
- **Merging** (`mergeStates`) unions watched seasons. Keep it idempotent, because import and sync both depend on it.
- **Picks**: scoring in `lib/reel-radar/taste.ts` is deterministic for a given round (seeds come from a seeded RNG), and Tonight never shows watched, watchlisted (except as marked watchlist picks), dismissed or already shown titles.
  If you change weights, update the formula in the README and add or adjust a test.
- **Indian vs Global**: defined once in `lib/reel-radar/region.ts` (origin country `IN` or an Indian original language). Always call `isIndianTitle` / `isSouthIndianTitle`. Never write language lists inline. (`originCountry: "IN"` passed to `discover()` is a TMDB query filter, which is a separate thing.)
- **TMDB**: call it only from server code via `lib/reel-radar/tmdb.ts` (it has the timeout, retry, and data-cache TTLs: 6 h for lists, 7 days for details). Posters load from `image.tmdb.org`, the only allowed remote image host in `next.config.mjs`.

## Read when the task touches it

- `docs/reel-radar/files.md`: what each file is for
