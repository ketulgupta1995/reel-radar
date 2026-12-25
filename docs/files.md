# Shared files

What each file is for, where its name doesn't say it. Not a full list: use CodeGraph to find code.

## App

- **proxy.ts**: Auth gate for every route except /login, /api/auth/*, /api/push/send (own secret) and static files; also serves the player's Phonon package at /vendor/phonon-tts/
- **app/**: Pages: / (app launcher; ContinueReading.tsx is its "Continue where you left off" card: the most recently read unfinished book with a place, from the synced `books` doc via `loadShelf`, read in an effect, then `syncBooks()` (a read only when the doc is due) and `useBooksSync`),
reel-radar (the movie app, below),
todos,
money (and its pages, below),
share (the phone's Share menu, when the service worker isn't there: `route.ts`),
books (tabs Library, Highlights and Stats),
books/[id],
books/highlights,
books/stats,
piano,
login
- **app/api/**: Route handlers: discover (sort popular/new/top),
tonight (POST: candidates from TMDB recommendations of the posted seeds + discover lists, top 45 enriched with details, filtered and scored against the posted profile),
titles (POST up to 40 keys → details),
similar,
search (`people=1` adds people),
title,
person/[id],
sync,
media (list all, bulk delete),
media/[id],
books/gutenberg/[id],
books/gutendex,
books/librivox,
books/files/[id] (DELETE) and books/files/[id]/[part] (GET/PUT, book files online),
books/article (GET a web page's HTML for Books),
usage,
push,
push/send,
push/act (a notification's button),
money/family (starter family from the env),
calendar (Google Calendar: saved secret iCal link; GET ?date&tz for one day's events from the link and the Google sign-in),
calendar/google (OAuth keys, status, calendar ticks and per-calendar tags, disconnect),
calendar/google/connect and callback (the sign-in round trip, state in a cookie),
auth/login,
auth/logout
- **components/**: LogoutButton, AppSwitcher,
AppFrame (the shared rail and tab bar, below),
ServiceWorker (registers `public/sw.js` on every page, for sharing; reminders are still opt-in),
bfFonts (Archivo and JetBrains Mono, loaded once for every `.bf` layout: Planner, Reel Radar, Piano, Books, Money, login, the launcher),
PianoKeyboard (SVG keyboard: shaded ivory and ebony keys under a crimson felt rail; `fill` stretches it to its parent's height, `minKey` the narrowest white key in px)

## Logic (`src/lib/`)

- **apps.ts**: App registry (home page cards + AppSwitcher menu)
- **sync.ts**: Client sync engine (etags, batched pushes, three-way merge, refocus)
- **syncDocs.ts**: Doc shapes, merge3(), toStored(); shared by client, server and script
- **docStore.ts**: Server-only doc storage: one Turso row per doc, or data/ locally
- **http.ts**: cachedJson() for browser-cacheable API responses
- **auth.ts**: Session signing/verification via Web Crypto
- **useWakeLock.ts**: Keeps the screen on while playing ("use client")

## Other

- **types/title.ts**: Title / MediaType types and keyOf()
- **data/**: storage.json (tracked backup of the watch history) + local fallback docs (<doc>.json, gitignored)
- **scripts/upload-storage.ts**: Upload data/storage.json to the doc store (run with tsx; see README)
- **scripts/migrate-blob-to-turso.ts**: One-off copy of the old Vercel Blob docs into Turso
