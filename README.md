# Reel Radar 🎬

Five personal apps for one user, behind a single login and installable on your phone or laptop as **My Apps**:

- **Reel Radar**: a movie & TV tracker covering Indian and global cinema. Get three picks for tonight from what you loved, find new and popular titles, keep a watchlist, log what you've watched with a 👎/👍/❤️ reaction (down to the season for series), and see your taste in numbers.
- **Daily Planner**: each day on one timeline that opens at now (tasks without a time wait in an Any time tray; on a laptop a scheduled task opens in its place on the timeline, and any other task or a new one in a large window), repeating tasks and streaks, Help me start (10 minutes on one small step of a task you keep avoiding), deadlines, tasks that come back a set time after they were last done or stay hidden until a date, travel time ("leave by 5:30"), bills due from Money, yearly goals (numbers, levels, habits, limits and projects, checked against the pace they need; ideas for the steps, the habits that help and how they went this week, a week plan and offers in free time on Today; numbers can come from finished books, savings or spending), a morning plan, a re-plan when blocks are missed, an end-of-day sort-out, a "why did this move?" question with its counts in Stats, lists, a day log, search across everything, a weekly review, stats with a year in review, optional rain or white noise while you focus, and reminders that work with the app closed.
- **Money**: three main screens, each with one big number. **Now** shows what this month can still spend, everything you have and how much it grew, and what is worth doing next (insurance, a safety fund, spreading deposits: kinds of products only, worked out on the device). **Spending** says where a month's money went, for the family, each member and you; **Compare** and **Month by month** beside it say what changed. **Your money** has every account, what is locked, your target and the big expenses ahead; **What if** shows how the target moves if you save more, buy something big or stop earning. Importing your bank statement (ICICI, Google Pay or Paytm) keeps the numbers right, or you type your bank balance; once a month it asks for the funds and other accounts. Money that left without a record shows up as "not recorded", so nothing has to be complete. You can add several payments at once by hand and ask "Can I afford it?". Statements are read in the browser, with a check before saving and an undo; on an Android phone with the app installed, share the PDF to it from the phone's Share menu.
- **Books**: find free ebooks (Standard Ebooks, Project Gutenberg) by searching as you type (your own books show first, titles that match rank first, with covers), or upload an EPUB or PDF from **+ Add**. When a search finds nothing, Open Library is asked why: a book still under copyright says so and offers an upload, a misspelt title offers the real one. An EPUB's chapters come from its own contents list, its paragraphs are kept on screen and as short pauses in the voice, and footnote numbers are not read aloud (tap the sentence to see the note). Its pictures show where they belong in the text; tap one to enlarge it and zoom in (Gutenberg books added from the search come without pictures: upload the illustrated EPUB for those). Books are read aloud by Phonon, a natural voice that runs on the phone (Phonon 31M, or Phonon model files you downloaded), with quoted speech in a second voice if you like (switched on or off per book in ⋯; articles start off), or play a LibriVox recording. Web articles can be added too: paste a link in Books, or share a page to the Planner and pick "Read aloud in Books". Selected text shared to the Planner has "Read this text aloud in Books" there too (very long text, over a few thousand words, may be too much for the share menu: paste it instead). **+ Add** also takes pasted text (notes, a long message, an AI answer; Markdown signs are not read), which joins your articles, photos of printed pages (English; read on the phone, which downloads the reader the first time; put them in order, crop them, then check each page's text beside its photo, with doubtful words marked, before adding; the photos aren't kept), and follows a blog or newsletter from its address, when the site has an RSS or Atom feed: its new posts are listed under your articles, checked when you open the library (at most every 3 hours, or **Check now**), and each is fetched only when you tap **Add**. Posts behind a paywall come in cut short. A book's page has a strip of its chapters down the side, filled in as far as you are (on a laptop with their names, to go to one). Display settings give a calmer page (text size, spacing, font, margins, page colour); scrolling away from your place offers **Play from here** and **Back to my place**, and never moves your place by itself. The player bar shows how long is left in the chapter and the book at your speed, then back, Play, forward, a one-tap bookmark (with Undo) and ⋯, which holds speed, the skip step (1, 3 or 5 sentences), the dialogue voice, the sleep timer (it fades the voice out over its last seconds), chapters, Marks, display, voice and the recording. After a break of 10 minutes or more, Play starts 3 sentences back so you catch the thread ("My exact place" goes back). **Say it like** (⋯ › Voice) teaches the voice how to say a word in one book, such as a name it gets wrong; a word looked up in a sentence offers it too. The lock screen, the notification, the car and a laptop's media keys show the book, chapter and cover and play, pause, and go back or forward 3 sentences; on a laptop Space plays or pauses, ←/→ do the same step, B / H bookmark or highlight the sentence being read, M marks it for later, [ and ] change speed, and P pops out a small player window that stays on top of other windows (Chrome and Edge). Car mode is a full screen of big buttons (Play/Pause, back, forward, Mark for later) that keeps the screen on. Pausing from the lock screen, a headset or the car saves your place like Pause does and leaves a pause mark there; the Marks screen (top right of a book, or ⋯) lists your bookmarks, highlights and the pause marks to sort for 7 days, and sorting one plays it from 2 sentences before so you can keep it as a bookmark or highlight, or let it go (on a wide laptop screen the chapter's bookmarks and highlights sit in the margin beside their sentences, and Marks opens the whole list beside the text); while playing your place is also saved for your other devices every 3 minutes. The library is a bookshelf: the book you were reading faces out with its cover (the book's own, read from the file on that device, or a drawn tile) and a card (Play from my place, time left, and "Ready offline" when the book and the voice are on the device), and the others stand beside it as spines, thicker for a longer book, with a gold ribbon as long as the part you have read and a badge when a book is only online or not on the device. Tap a spine to turn that book face out. Finished books have their own shelf. Articles are a pile of numbered sheets you can reorder from ⋯ and hear back to back with **Play all**. Below them are the count of pause marks still to sort and one line for new posts; search is behind its button at the top. The Highlights tab gathers every book's highlights (filter by book, open one at its sentence, listen to them all, or save them as one file), and the Stats tab shows your listening (today and your streak first, the week, 14 days against the 5-minute line, books finished as covers), which can also fill in a Listening habit in the Planner. Phonon model files you downloaded can be picked in the book's Voice settings (⋯), which can also delete downloaded voices.
- **Piano**: practice with a USB MIDI keyboard: daily sessions, note, chord, rhythm and ear-training drills, songs with falling notes (melody + chords too), bar loops, record and replay, scales with an evenness-of-touch score, milestones, a metronome and a practice log, whose minutes can fill in a Planner habit (Log › Planner habit).

Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript** and **Tailwind CSS**, with live metadata from **TMDB**. Your data is kept in the browser and synced across devices through **Turso** (or to local JSON files during development).

---

## Quick start

**You need:** Node.js **22** (the version is pinned in `.nvmrc`) and a free [TMDB v3 API key](https://www.themoviedb.org/settings/api).

```bash
nvm use                      # Node 22 from .nvmrc
npm install
cp .env.example .env.local   # then fill in the values below
npm run dev                  # http://localhost:3000, then sign in
```

> **Real Turso credentials in `.env.local` mean the dev server reads and writes your live data.** To try changes safely, turn the store off for that run: `TURSO_DATABASE_URL= npx next dev -p 3001`. Data then goes to `data/` instead.

### Environment variables

| Variable | Required | What it does |
|---|---|---|
| `TMDB_API_KEY` | ✅ | TMDB v3 key. Used only on the server. |
| `APP_USERNAME` | ✅ | Login username. |
| `APP_PASSWORD` | ✅ | Login password. |
| `AUTH_SECRET` | ✅ | Signs the session cookie. Generate one with `openssl rand -hex 32`. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | optional | Enables cloud sync via Turso. Without the URL, data is saved under `data/`. |
| `MONEY_ENCRYPTION_KEY` | for Money and Google Calendar | Encrypts the Money docs, the saved Google Calendar address and the Google sign-in (OAuth client secret and refresh token) where they're stored (`openssl rand -base64 32`). Without it the Money app can't sync and the calendar address can't be saved. Use the same key locally and on Vercel, and keep a copy somewhere safe. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_CRON_SECRET` | for closed-app reminders | See [Reminders with the app closed](#reminders-with-the-app-closed). Without them, reminders only fire while the planner page is open. |
| `MONEY_MY_NAMES`, `MONEY_FAMILY` | no | The family the Money app starts with, so real names stay out of the repo: your statement names comma-separated, and family members split by `;` with each one's names by `,` (see `.env.example`). Server-only; served to signed-in users by `/api/money/family`. |
| `BLOB_READ_WRITE_TOKEN` | scripts only | Only for the scripts that read or clean up old Vercel Blob data (see [Troubleshooting](#move-old-blob-data-to-turso)). The app doesn't use it. |

If any of the three login variables is missing, nobody can sign in.

After 10 failed logins within an hour, login is locked for everyone (even with the right password) until the oldest failure is an hour old. Devices that are already signed in keep working. Attempts are recorded in Turso's `login_attempts` table, or `data/login-attempts.json` locally.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the dev server |
| `npm test` | Run the test suite (Vitest + Testing Library) |
| `npm run test:books` (or `piano`, `money`, `todos`, `movies`) | Run one app's tests |
| `npm run coverage` | Tests plus a coverage report (terminal, and HTML in `coverage/`); fails below the thresholds |
| `npx vitest` | Run tests in watch mode |
| `npx tsc --noEmit` | Quick typecheck |
| `npm run build` | Production build (also does a full typecheck) |
| `npm start` | Serve the production build |

---

## Features

`/` is the **home page**: one card per app. Inside an app, the header shows a ⌂ Home button and a ▾ menu to switch to another app. `/login` is the single-user sign-in; every other page and API route requires it.

### Reel Radar

Four tabs (a bottom bar on a phone, a left rail on a laptop), always in the dark Planner look:

| Page | What you can do |
|---|---|
| `/reel-radar` | **Tonight**: three picks with a match % and the reason ("Because you loved Zodiac"), from your ❤️ and 👍 titles. Filter by format, Indian / global, mood (Edge-of-seat, Laugh out loud, Feel-good, Dark & gritty, Mind-bending, Tearjerker, Epic, Family night, Comfort rewatch: your loved titles again) and length (Under 2 h, Long film, Episodes). **Shuffle** shows the next three. Watchlist titles that fit are mixed in. |
| `/reel-radar/find` | **Find**: search titles and people, or browse Popular / New releases / Top rated by format, region and genre. Titles you've watched or dismissed are hidden. |
| `/reel-radar/library` | **Library**: Watchlist (sorted by best match, recently added or shortest), Watched (with your reaction and date) and Not interested (restore one or all). The ⋯ menu has Export backup, Import backup, Rate your history and Reset all. `?tab=watched` or `?tab=dismissed` opens that list. |
| `/reel-radar/stats` | **Stats** for a year or all time: your persona, titles, hours (approximate for series) and % loved, loved vs didn't-like by genre, the Indian / global split, and the directors and actors you love most. Titles without a watch date count only in All time. |
| `/reel-radar/rate` | **Rate your history**: a poster grid of everything watched; each tap cycles no reaction → ❤️ → 👍 → 👎. Filter by unrated, decade, genre and region. |
| `/reel-radar/person/[id]` | An actor's or director's titles, marked with what you've seen and how you rated it |

Tap any poster to open the **title sheet** (a side panel on a laptop): trailer, overview, cast, director links, + Watchlist, Not interested, **Watched** (then "How was it?" and the date), season ticks for series, and More like this. Logging happens only there.

The old pages redirect: `/discover`, `/search`, `/similar` → Find; `/watchlist`, `/watched`, `/dismissed` → Library; `/analysis` → Stats; `/recommendations` → Tonight; `/person/[id]` → `/reel-radar/person/[id]`.

**Details stored once.** The first time the app opens after an update, titles saved without their runtime and episode count are filled in from TMDB, 40 at a time (`POST /api/titles`), and never asked for again.

**Backup.** Export your history and watchlist to a `.json` file, or import one to restore or merge, from Library's ⋯ menu. **Reset all** clears your Reel Radar data on every device, after a confirmation.

## How it works

### Data & sync

```
Browser localStorage  ──sync──▶  /api/sync  ──▶  Turso, table docs(key, data, etag)  (if TURSO_DATABASE_URL is set)
   (instant, offline)                        └─▶  data/<doc>.json                (local fallback)
```

Data is synced as separate docs, so a change only moves the doc it touches:

| Doc | Contents |
|---|---|
| `library` | `watched`, `watchlist`, `dismissed`: what you chose |
| `history` | `displayed` and `shown`: titles the old Discover and Recommendations pages showed. Kept for older copies; the current app doesn't add to them |
| `planner-YYYY-MM` | One month of todos |
| `planner-daily` | Repeating tasks |
| `planner-log` | Per-day wake and sleep time, weight, water, day log ticks and counts (with their times), review notes, and when a weekly review was finished |
| `planner-lists` | The planner's lists and their items (photos and voice notes only as references) |
| `planner-settings` | Tag changes, day templates, goals (with their plan, steps, stages and logged amounts, and `archivedAt` once archived; for a goal linked to Money only account or category ids, never amounts) and day log items with their targets (built-ins have no entry until changed; the water goal is kept as a removed item with the id `water`) |
| `planner-bin` | Tasks deleted, dropped or cleared in the last 7 days |
| `money-YYYY-MM` | One month of Money transactions (encrypted) |
| `money-settings` | Money people, target/goal/income, the family's amount and limits, answers to suggestions, money moved between accounts, payday and confirmed salaries, how far each statement reaches, tax slab, inflation, raise and growth, learned payee categories, and the months with data (encrypted) |
| `money-savings` | Money savings: categories, holdings, monthly snapshots, big expenses, recurring items and paid ticks (encrypted) |
| `books` | The Books library (title, author, source, a fingerprint of each file), your place in each book, its marks and Say it like words, and any LibriVox recording you chose. A removed book stays as a marker so other devices delete their copy |
| `bookfile-<id>-<n>` | A book's file, in pieces of up to 1.5 MB, so every device can open it. Stored once per book; another device downloads it the first time it opens the book |
| `piano-YYYY-MM` | One month of Piano practice records (drill rounds, song runs, manual entries) |
| `piano-settings` | Piano unlocks, slow limits, song progress, the months with data, milestones reached, and the index of imported songs |
| `piano-song-<id>` | One imported song (compact notes, up to 200 KB), never edited; a deleted song becomes a `{removed: true}` marker |
| `push-subscriptions` | Devices that get closed-app reminders. Server only: never served by `/api/sync` |
| `calendar-link` | The Google Calendar secret iCal address, encrypted like the Money docs, read and written only by `/api/calendar` (never `/api/sync`). The server fetches the feed (at most every 15 minutes per instance) and returns one day's events |
| `google-calendar` | The Google sign-in: OAuth client ID and secret, refresh token and the ticked calendar ids, encrypted like the Money docs, read and written only by `/api/calendar/google*` and read by `/api/calendar` (never `/api/sync`). Read fresh on each day request (one read); the access token is kept per instance for its hour |
| `media-<id>` | One photo, voice note or file (PDF, .txt, .md, .csv) on a list item or task, written once by `/api/media` and never through `/api/sync` |

Two more Turso tables sit beside `docs`, neither of them synced: `usage` (database reads and writes per half hour, for the stats page, served by `/api/usage`) and `login_attempts` (failed logins). Locally they're `data/usage.json` and `data/login-attempts.json`.

- **Writes are batched.** A change saves to `localStorage` at once and is pushed a few seconds later (5 s for the library and books, 3 s for the planner and piano), or when the tab is hidden. History changes ride along with the next push. Books saves your place locally after every sentence but only pushes when playback stops or the chapter changes.
- **Reads are cheap.** A page syncs on open, at most every 2 minutes, and again when the tab comes back into view after that. The client sends the etags it holds, so an unchanged doc comes back as `unchanged` with no body.
- **Merges are three-way.** Each device keeps the last copy it agreed on with the server, so a removal or a cleared history on one device carries to the others instead of coming back. A device that never pulled a doc can only create it, not replace it. Planner items carry `updatedAt`, so when both devices edited the same todo, the later edit wins.
- **Media is written once and cached for good.** Each photo, voice note or file gets a random id, is uploaded once to `/api/media/<id>` and served back with `Cache-Control: private, immutable` (text files always as `text/plain`, sandboxed). Deleting an item, a photo, or a list deletes its media too; a deleted task keeps its files in the Bin until the entry expires. Copying a task uploads its files again, so each copy owns its own.
- **Money docs are encrypted at rest.** The server seals them with AES-256-GCM (key from `MONEY_ENCRYPTION_KEY`, bound to the doc key) before writing to Turso or `data/`, so the database only holds `enc:v1:…` ciphertext. Without a valid key, money docs are neither written nor read, and nothing falls back to plain text. Your browser's copy and exports are plain, as the UI needs them.
- **Book files never leave the device.** EPUBs and PDFs live in the browser's IndexedDB; a book's id is a hash of its file, so the same file is the same book everywhere.
- Watch data lives in `localStorage` under `reel-radar-v1`. Each title is identified by `"<mediaType>:<tmdbId>"`, e.g. `movie:550` or `tv:1396`.

### Keeping Vercel usage low

- TMDB responses stay in Next's data cache for 6 hours (lists) or 7 days (details). TMDB-backed GET routes send `Cache-Control: private` for the same times, so the browser answers repeat requests itself. A list can therefore be up to 12 hours old, and a title or person up to 14 days.
- **Tonight** asks `/api/tonight` once per filter change or used-up Shuffle. The route makes at most about 60 TMDB calls (recommendations for up to 10 seed titles, a few discover lists, details for the top 45), nearly all from the data cache after the first time. The taste profile is built in the browser and sent with the request, so no watched title is fetched again.
- Posters load at a size that fits their slot: `w154` for list rows, `w342` for small thumbnails, and a `srcset` on title cards.
- Book search, Standard Ebooks downloads, LibriVox audio, the reading voice and Piano all run in the browser (the reading voice's Phonon package comes from jsDelivr through the app's proxy and its model from Hugging Face or your own files). The "why nothing was found" lookup asks Open Library from the browser. Only Gutenberg EPUBs, Gutendex (Gutenberg search and popular lists, raced against Gutenberg's own feed because it is often slow), the LibriVox and NoobNotes lookups go through small server routes (their sites don't allow cross-origin requests).
- The proxy skips static files and `/api/push/send`, and every route that calls TMDB, an outside site or the database sets `maxDuration`.
- `vercel.json` skips the build when a push only changes docs, tests or `data/`.
- Trailers are YouTube embeds and posters load straight from TMDB, so neither touches Vercel.

### Security

- **Login.** `src/proxy.ts` guards every page and API route except `/login`, `/api/auth/*`, and static files. Sessions last 30 days in an HMAC-signed cookie (`httpOnly`, `sameSite=lax`, `secure` in production). A wrong password waits 800 ms, on top of the hourly lockout.
- **`/api/push/send`** skips the login and checks `PUSH_CRON_SECRET` itself. It stays shut when the secret isn't set.
- **Outbound fetches are pinned.** The Gutenberg route only accepts a book number and only contacts gutenberg.org; the Gutendex route only contacts gutendex.com, with at most 100 characters of search; the LibriVox route only passes on archive.org audio links; the NoobNotes route only contacts noobnotes.net, redirects included.
- **Untrusted files.** Uploaded EPUBs, PDFs, MIDI files and statements are size-capped and parsed defensively; copy-protected EPUBs are refused, and PDFs load no fonts.
- **Headers.** Every response sends `X-Frame-Options`, a `frame-ancestors` CSP, `X-Content-Type-Options`, `Referrer-Policy`, and a `Permissions-Policy` that allows only this site's own microphone (for voice notes). See [`next.config.mjs`](next.config.mjs).
- **Private data.** The TMDB key stays on the server. Money docs are encrypted at rest, statements are read in the browser, and real names come from environment variables. Statement PDFs under `data/` are gitignored.
- **No offline page cache.** The service worker shows notifications and takes files shared from the phone (a statement PDF waits on the phone until Money's Import opens; if the worker isn't running yet, the server drops the file without keeping it and Import asks you to pick it); it never caches private pages.

### Indian vs Global

A title counts as **Indian** if its origin country is `IN` or its original language is one of `hi, te, ta, ml, kn, bn, mr, pa, gu`. This rule is defined once in [`src/lib/reel-radar/region.ts`](src/lib/reel-radar/region.ts), and Tonight, Find, Library, Stats and the title sheet all use it.

### How picks are scored

Your watched titles become a taste profile, each weighted by your reaction: ❤️ 3, 👍 1.5, no reaction 1, 👎 −2.5. The profile holds genres (split across a title's genres), directors and creators, the top five cast (half weight), keywords (half weight) and original language. 👎 titles pull similar ones down. Each candidate is scored:

```
score = 2·genre + 1.5·people + keywords + 0.8·language + 1.5·seeds/3 + 0.8·quality
match = clamp(round(45 + 11·score), 5, 99)
```

- **people** is capped at ±1.5 and **keywords** at ±1. **seeds** is how many of the sampled seed titles recommended it (at most 3).
- **quality** is (TMDB rating − 6.3) / 2, clamped to −1…0.5, and only counts with at least 20 votes.
- **seeds** are sampled each Shuffle from your titles: 6 loved, 3 liked and 2 of the 30 most recent unrated, from a seeded random order, kept to the chosen format and region when at least 3 fit.

Watched, watchlisted (mixed in separately with a boost), dismissed and already shown titles are never picked, and the mood, length, format and region filters remove candidates before scoring. The reason line names the seed titles, else a person you rate highly, else your top matching genre. The implementation is in [`src/lib/reel-radar/taste.ts`](src/lib/reel-radar/taste.ts) and [`src/app/api/tonight/route.ts`](src/app/api/tonight/route.ts).

---

## Project structure

```
src/
├── proxy.ts                      # Auth gate: pages redirect to /login, APIs return 401
├── app/
│   ├── layout.tsx, globals.css   # Root layout + Tailwind base
│   ├── page.tsx                  # Home: app launcher (cards from lib/apps.ts, plus a "Continue where you left off" card for the last book read, ContinueReading.tsx)
│   ├── reel-radar/               # Reel Radar: Tonight (page.tsx), find/, library/, stats/, rate/, person/[id]/,
│   │                             #   the shell (tabs, title sheet), movies.tsx (state provider)
│   ├── todos/                    # Daily Planner: one page, four tabs (Today, Calendar, Plans, Stats), a Settings panel behind the header gear, and their parts
│   ├── money/                    # Money: Now (+ update/, plan/, what-if/, suggestions/, worked/, sort/, more/, balance/, family/, payments/, accounts/, bills/, import/, settings/), month/ (Spending, + compare/, months/, all/), savings/ (Your money)
│   ├── share/                    # Fallback for the phone's Share menu when the service worker isn't there
│   ├── books/                    # Books: library, search and upload; [id]/ the player and LibriVox recordings; highlights/, stats/
│   ├── piano/                    # Piano: home, Stage, practice/ (today's session), Results, notes/ chords/ fingers/ rhythm/ ear/,
│   │                             #   songs/ (list, player, MIDI and NoobNotes import), scales/, metronome/, play/, log/
│   ├── login/
│   └── api/
│       ├── discover/        GET   TMDB discover feed (region filters, sort popular / new / top)
│       ├── tonight/         POST  Score candidates for Tonight against the posted taste profile
│       ├── titles/          POST  Details for up to 40 saved titles (runtime, episodes)
│       ├── similar/         GET   ?type=&id=&minYear=&maxYear=&limit=
│       ├── search/          GET   ?query=  (&people=1 adds people)
│       ├── title/           GET   Title details, credits, trailer
│       ├── person/[id]/     GET   Person credits
│       ├── sync/            GET ?keys=doc:etag,…  /  POST { key, data, baseEtag }
│       ├── media/           GET (every file's id, type, size) / DELETE {ids}  Attachments card in Stats
│       ├── media/[id]/      GET / PUT (raw file, ≤1.5 MB) / DELETE  Photos, voice notes and files for lists and tasks
│       ├── books/gutenberg/[id]/ GET  A Project Gutenberg book's no-illustrations EPUB (≤ 4.4 MB)
│       ├── books/gutendex/       GET  Gutenberg books from Gutendex by words or subject, most popular first
│       ├── books/librivox/  GET   LibriVox recordings for a title, or one recording's sections
│       ├── books/files/[id]/[part]  GET/PUT  One piece of a book's file stored online; books/files/[id] DELETE removes them all
│       ├── books/article/   GET   A web page's HTML for Books to turn into an article (http(s) only, never private addresses); &feed=1 also lets a site's feed through
│       ├── piano/noobnotes/ GET   ?url=  A noobnotes.net song page's title and note lines
│       ├── push/            GET key / POST / DELETE  This device's reminder subscription
│       ├── push/send/       POST (scheduler secret, no session)  Send the reminders that are due
│       ├── usage/           GET   Database reads and writes per half hour, for the stats page
│       ├── money/family/    GET   Starter family from MONEY_MY_NAMES and MONEY_FAMILY
│       └── auth/login, auth/logout   POST
├── components/
│   ├── AppSwitcher.tsx           # Header brand: Home link + switch-app menu
│   ├── PianoKeyboard.tsx         # SVG piano keyboard (held/target keys, finger numbers, tints)
│   └── LogoutButton.tsx
├── lib/
│   ├── apps.ts                   # App registry used by the home page and AppSwitcher
│   ├── auth.ts                   # HMAC session cookie (Web Crypto, edge-safe)
│   ├── sync.ts, syncDocs.ts      # Client sync engine (etags, batching, three-way merge); doc shapes and merges
│   ├── docStore.ts               # Server: docs as Turso rows, or data/ locally; money encryption; usage counts
│   ├── http.ts                   # cachedJson(): browser-cacheable API responses
│   ├── useWakeLock.ts            # Keeps the screen on (Books, Piano, Planner)
│   ├── reel-radar/               # Movies: TMDB client, picks, library changes, stats, region rule, state
│   ├── todos/                    # Daily Planner: tasks, lists, goals, habits, calendar, reminders and push
│   ├── money/                    # Money: payments, savings, plans, suggestions, statement readers
│   ├── books/                    # Books: EPUB and PDF readers, player and voices, catalogues, articles, sync
│   ├── piano/                    # Piano: MIDI and synth, timing, drills, songs, scales, session planner, log
│   └── *.test.ts                 # Vitest unit tests
├── test/                         # Shared test helpers: fixtures, fake PDFs, EPUBs, MIDI devices and files, audio
└── types/title.ts                # Title, MediaType, keyOf()
public/                           # Web app manifest (with a share target: text to the planner, statement PDFs to Money), icons, service worker (sw.js: notifications and shares, no page caching)
data/                             # storage.json backup (tracked); local fallback docs and statement PDFs (gitignored)
scripts/upload-storage.ts         # Upload data/storage.json to Turso as the library/history docs
scripts/migrate-blob-to-turso.ts  # One-off: copy the old Vercel Blob docs into Turso
```

Imports use the `@/` alias for `src/`. Every app shares one look: the planner's `bf-*` tokens and faces (Archivo, JetBrains Mono) with `gold` `#f6c453` as the accent; the planner is light or dark, Reel Radar, Piano, Books and Money always dark. Piano, Books and Money use `components/AppFrame.tsx` (a side rail on a laptop, a bottom tab bar on a phone), like Reel Radar's shell. Only Piano's keyboard drawings keep the `pn-*` tokens (ivory and ebony keys, crimson felt). The launcher and the login page use the same look.

`CLAUDE.md` has the rules for the whole repo, each app's own `CLAUDE.md` (in `src/app/<app>/`) its rules, and `docs/` the details.

---

## Testing

`npm test` runs every test (about 3,000), entirely offline; `npm run test:books`, `test:piano`, `test:money`, `test:todos` and `test:movies` run one app's. Coverage is about 99% of lines, 98% of statements and functions, and 94% of branches (`npm run coverage`; it fails below 97% of lines or statements, 95% of functions or 90% of branches). TMDB and `fetch` are mocked, sync runs against an in-memory libSQL database, and the storage tests write to a temporary directory, never to `data/`.

| Area | What's covered |
|---|---|
| `lib/reel-radar/taste`, `lib/reel-radar/library`, `lib/reel-radar/movieStats`, `lib/reel-radar/region`, `lib/reel-radar/tmdb` | Taste profile, scoring, reasons, moods and filters, seed sampling; logging, reactions and details catch-up; every stats figure and personas; TMDB normalisation, retry and errors |
| `lib/sync`, `lib/syncDocs`, `lib/docStore` | Three-way merge, batching, refocus sync, conflict retry, mid-push edits, encryption at rest |
| Planner (`lib/todos/todos`, `lib/todos/lists`, `lib/todos/planner*`, `lib/todos/autoSchedule`, `lib/todos/quickAdd`, `lib/todos/usageStats`) | Daily tasks, repeats, streaks, carry-over, deadlines, goals and their pace, reasons for postponing, day log, lists, search, stats, backup, proposed plans, add-box shorthand, spoken and shared text into it |
| `lib/money/money`, `lib/money/moneyNow`, `lib/money/moneySpend`, `lib/money/moneyPlan`, `lib/money/moneyWealth`, `lib/money/moneyTips`, `lib/money/moneyActions`, `lib/money/sharedFiles`, `lib/money/savings`, `lib/money/moneyFamily`, `lib/money/gpayStatement`, `lib/money/paytmStatement` | Spending and balances, the month's plan, everything you have and the target, suggestions, catching up, month summaries, shared statements, bills, big expenses, categories, backup and restore, starter family, statement parsing against generated fake PDFs |
| Books (`lib/books/books`, `lib/books/booksDoc`, `lib/books/epub`, `lib/books/pdf`, `lib/books/pdfText`, `lib/books/player`, catalogues, LibriVox) | EPUB and PDF reading (DRM, scans, outlines, headers and footers, columns), library sync and removal across devices, the sentence player, search merging and ranking, Gutendex and Open Library, recordings |
| Piano (`lib/piano/*`, every `/piano` page) | MIDI connection and hot-plug, timing engine, drills and unlocks, rhythm, songs in wait and play-along modes, chord charts, ladders, bar loops, record and replay, evenness of touch, ear training, milestones, scales, exercises, MIDI file and NoobNotes import, session planner, log and streaks, sync — driven by a fake MIDI device and clock |
| `lib/todos/reminders`, `lib/todos/push`, `lib/todos/webPush`, PWA | Reminder rules, subscribing, VAPID signing and payload encryption, manifest and service worker |
| `lib/auth`, `proxy`, security headers | Session signing and expiry, redirects, 401s, headers on every response |
| API routes | Validation, responses, cache headers, conditional reads and writes, migration, media, push, usage, outbound-host pinning |
| Every page | Rendered and driven through the UI against the real `lib/` code: Reel Radar pages, every planner tab, Money, Books and Piano |

---

## Deploying to Vercel

1. Import the repo into Vercel.
2. Add `TMDB_API_KEY`, `APP_USERNAME`, `APP_PASSWORD`, and `AUTH_SECRET` as environment variables.
3. Create a Turso database (`turso db create reel-radar`, `turso db show reel-radar --url`, `turso db tokens create reel-radar`) and add `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
4. Add `MONEY_ENCRYPTION_KEY` (`openssl rand -base64 32`), the same value as in `.env.local`.
5. Optional: add `MONEY_MY_NAMES` and `MONEY_FAMILY` for Money's starter family, and set up [reminders with the app closed](#reminders-with-the-app-closed).
6. Deploy.

Without a Turso database, sync on Vercel won't persist, because its filesystem is read-only and temporary.

---

## Install as an app

The site is an installable web app, named "My Apps" and opening on the home page. In Chrome or Edge, use the install icon in the address bar or **Add to Home screen** in the menu. On iPhone, use Share → **Add to Home Screen** in Safari; iOS only allows notifications for sites added this way.

## Reminders with the app closed

Turning on Reminders in the planner subscribes that device. Each device has its own setting. If push isn't set up or the browser can't do it, reminders still fire while the page is open. Logging out stops them on that device.

Vercel Hobby cron jobs only run daily, so an outside scheduler triggers the sending. To set it up:

1. **Generate the keys** (once; the command is also in `.env.example`):
   ```bash
   node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();console.log('VAPID_PUBLIC_KEY='+c.getPublicKey('base64url')+'\nVAPID_PRIVATE_KEY='+c.getPrivateKey('base64url'))"
   openssl rand -hex 32   # PUSH_CRON_SECRET
   ```
2. **Add them to Vercel** with `VAPID_SUBJECT` (`mailto:` plus an address of yours), then redeploy.
3. **Create the scheduled job**, for example on [cron-job.org](https://cron-job.org): `POST https://<your-app>/api/push/send`, every minute, with the header `Authorization: Bearer <PUSH_CRON_SECRET>`.
4. **Turn on Reminders** on each device: Daily Planner › Settings › Reminders › pick a time, and allow notifications. It should say "Reminders on, even with the app closed". "The planner asks" on the same screen sets when it offers the morning plan and the end-of-day sort-out. A habit can have its own reminder time (Settings › Habits & day log), which only fires if it isn't done yet. Money has its own three (Money › Settings): the statement on the 1st and 15th, funds and other accounts on the 1st, and bills due tomorrow, all at 9:00 and without amounts or names. On an iPhone, add the site to the Home Screen first and open it from there.
5. **Test it**: add a task that starts in about 10 minutes, wait a few seconds, and close the app.

If nothing comes, look at the job's last answer on cron-job.org: 200 with counts is right, 401 is a wrong header, 503 means `PUSH_CRON_SECRET` isn't in Vercel or the app wasn't redeployed. "Reminders on while this page is open" means the VAPID keys are missing or notifications couldn't be set up on this device.

A reminder has buttons that work without opening the app: **Done**, **10 min later** (moves the block, and reminds again then) and **Tomorrow**. Chrome shows the first two, so Tomorrow appears on "Did you finish?" instead; iPhones show none. After an update, open the planner once so the device picks up the new version. A tap costs one call, 1 to 3 reads and 1 or 2 writes, plus one to save the counts.

What a run costs, once per minute with at least one device subscribed: one function call and 4 database reads (subscriptions, daily tasks, settings, this month), so about 43,000 calls and 175,000 reads a month, plus up to one `usage` write a minute. A habit's reminder time adds one read a run for about 6 minutes a day. Money's bills reminder adds 2 reads and 1 write a day. Each reminder sent adds one read and one write, and so does each time the planner asks (at most about 7 a day per device). With no devices it's one read a run. A slower schedule costs less, but reminders can be late by up to its interval, and an interval over 5 minutes can miss "At start" reminders.

Task text is encrypted so that only the device can read it; the push service sees ciphertext. Changes need about 3 seconds to reach the server, so a task added on a device that's offline only gets a reminder once that device syncs. If you replace the VAPID keys, turn Reminders off and on again on each device.

## Google Calendar sign-in

Settings › Google Calendar can read any calendar your Google account sees, including one shared with it (a work calendar shared with your personal account), which a single iCal address can't. You bring your own OAuth client; its keys are pasted into Settings and stored encrypted in the database, so there are no extra environment variables. Setup, once:

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and turn on the **Google Calendar API**.
2. **OAuth consent screen**: External, add the scope `.../auth/calendar.readonly`, add your Gmail as a test user, then **Publish app** (In production). In Testing, Google ends the sign-in every 7 days. You can skip verification: when connecting, Google warns the app isn't verified; choose Advanced, then Continue.
3. **Credentials → Create OAuth client ID**, type Web application, with the redirect address Settings shows (`https://<your-app>/api/calendar/google/callback`, and `http://localhost:3000/api/calendar/google/callback` for local use).
4. Paste the client ID and secret into Settings › Google Calendar, **Save keys**, **Connect Google**, and tick the calendars to show.
5. Optionally pick a tag beside each ticked calendar (say, Work for the work calendar). Timed events from it then become planner tasks with that tag. Tasks already made keep their tag; to see a change at once, use **Sync now**.

If a work calendar is shared as "free/busy" only, its events show as "Busy" without titles; that's the sharing setting, not the app. Usage: opening a day reads one doc and makes one Google request per ticked calendar (plus a token refresh about once an hour); the page keeps each day for an hour.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `SyntaxError: Unexpected token '?'` when running `npx tsc` or `npm test` | Your Node is too old. Use Node 22 (`nvm use`). |
| Every page redirects to `/login` | Set `APP_USERNAME`, `APP_PASSWORD`, and `AUTH_SECRET` in `.env.local`, then restart the dev server. |
| Login says "Too many failed logins" | Wait the minutes it shows, or use a device that's still signed in. To unlock right away, clear the `login_attempts` table in Turso (or delete `data/login-attempts.json` locally). |
| `TMDB_API_KEY is not configured` / empty feeds | Add the key to `.env.local` and restart. |
| TMDB requests time out (common on WSL) | Requests already retry once. Check your network or DNS. |
| Piano says the keyboard isn't supported | Web MIDI needs Chrome or Edge (not Safari or iPhone). Allow MIDI access when asked, and check the USB cable. |
| Books won't read aloud | The voice runs as WebAssembly in the browser (Chrome works; some in-app browsers can't). The first Play downloads the voice (about 65 MB), so it needs a connection once. |

### Move old Blob data to Turso

One time, with `BLOB_READ_WRITE_TOKEN`, `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in `.env.local`. The script only reads Blob and skips docs Turso already has, unless you add `--overwrite`:

```bash
npx tsx scripts/migrate-blob-to-turso.ts          # list what would be copied
npx tsx scripts/migrate-blob-to-turso.ts --apply  # copy it
```

### Upload a backup to Turso

`data/storage.json` (a Reel Radar export) can be uploaded as the synced docs. The script merges it with what the store already holds, so nothing is lost:

```bash
npx tsx scripts/upload-storage.ts --dry-run  # show what would be written
npx tsx scripts/upload-storage.ts            # write it
# add --purge-old-planner to also delete the old per-day planner blobs under todos/ in Blob (needs BLOB_READ_WRITE_TOKEN)
```

---

*This product uses the TMDB API but is not endorsed or certified by TMDB.*
