# reel-radar: files

What each file is for, where its name doesn't say it. Not a full list: use CodeGraph to find code.

## Pages (`src/app/reel-radar/`)

The movie app (plan in `.scratch/movies-revamp/spec.md`): layout.tsx (fonts, `.bf` always dark, MoviesShell),
Shell.tsx (MoviesShell: MoviesProvider, the shared AppFrame with Rate your history at the rail's foot, the title sheet as a 420 px side panel from lg or a phone sheet; Esc and a route change close it),
movies.tsx (MoviesProvider/useMovies: state, `change(fn)` = load → fn → save, the selected title, `today` read in an effect; on mount syncs, then `fillDetails` posts unenriched titles to /api/titles 40 at a time (at most 20 batches, stops at a failure or offline); useLaptop/useMedia, date and runtime labels),
TitleSheet.tsx (the only place that logs: watched + reaction + date, seasons, watchlist, Not interested, trailer, More like this),
Poster,
Icon (inline SVG, `data-icon`; the tab icons are AppFrame's),
ui.tsx (Segment, chipClass; pages can't export extras).
Tabs: page.tsx Tonight (3 picks a page from /api/tonight, watchlist titles scored locally with a +5 boost, Comfort mood = loved titles without a fetch, Shuffle pages then asks again with the next round's seeds),
find/ (search with people, or the Popular / New / Top feed; hides watched and dismissed),
library/ (Watchlist / Watched / Not interested, sorts, ⋯ menu: backup, import, Rate your history, Reset all; dismissed titles' details via /api/titles),
stats/ (lib/reel-radar/movieStats),
plus rate/ (Rate your history grid) and person/[id]/.
The old pages redirect here (`movieRedirects` in next.config.mjs, query kept)

## Logic (`src/lib/reel-radar/`)

- **tmdb.ts**: TMDB client and normalization (server only)
- **storage.ts** also keeps Tonight's last unfiltered picks (`reel-radar-last-picks`, this device only): the page opens on them, less titles handled since, until the new list arrives.
- **taste.ts**: Reel Radar picks (pure): REACTION_WEIGHT, buildProfile (watched titles weighted by reaction), scoreTitle (score, match %, the person or genre behind it), reasonFor, MOODS and the mood/length/format/region filters (passesQuick before details, passes after), pickSeeds (seeded random sample of loved, liked and recent titles per round)
- **library.ts**: Reel Radar state changes (pure): markWatched, setReaction, setWatchedDate, setSeasons, unwatch, watchlist add/remove, dismiss/restore, needsDetails/applyDetails (the one-time details catch-up)
- **movieStats.ts**: The Stats tab (pure): computeStats for a year or all time (count, hours via minutesOf, % loved, genre loved vs disliked, Indian split, top directors and actors among loved, persona), yearsOf
- **genres.ts**: TMDB genre and language names (GENRE_NAMES, genreName, languageName)
- **region.ts**: Indian vs Global rule (isIndianTitle, isSouthIndianTitle)
- **storage.ts**: Reel Radar state: load/save, merge, export/import, syncWithServer()
