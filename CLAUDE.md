# CLAUDE.md

Rules for the whole repo. Each app has its own `CLAUDE.md`: read it before working on that app, and only that one.

## What this is

Reel Radar: a single-user Next.js 16 (App Router) app for movie/TV picks, discovery, watch tracking, taste stats, a daily todo planner, and a money tracker. Data comes from the TMDB v3 API. State lives in the browser (`localStorage`) and syncs to Turso (libSQL), or to `data/*.json` locally when Turso isn't configured.

Stack: Next.js 16, React 19, TypeScript (strict), Tailwind 3, Vitest 4, `@libsql/client`, `@mozilla/readability` (Books articles, imported on demand).

## Where things are

| App | Pages | Logic | Read first | Tests |
|---|---|---|---|---|
| Books | `src/app/books/` | `src/lib/books/` | `src/app/books/CLAUDE.md` | `npm run test:books` |
| Piano | `src/app/piano/` | `src/lib/piano/` | `src/app/piano/CLAUDE.md` | `npm run test:piano` |
| Money | `src/app/money/` | `src/lib/money/` | `src/app/money/CLAUDE.md` | `npm run test:money` |
| Planner | `src/app/todos/` | `src/lib/todos/` | `src/app/todos/CLAUDE.md` | `npm run test:todos` |
| Movies (Reel Radar) | `src/app/reel-radar/` | `src/lib/reel-radar/` | `src/app/reel-radar/CLAUDE.md` | `npm run test:movies` |

- Shared code: `src/lib/*.ts` (sync, `docStore`, auth, `http`, the app list), `src/components/`, `src/app/api/`, `src/proxy.ts`, `public/sw.js`. Test helpers are in `src/test/`.
- A new `lib` file goes in its app's folder. Only code with no app of its own goes straight in `src/lib/`.
- Import through the `@/` alias (`src/`), for example `@/lib/books/epub`; files in the same `lib` folder use `./`.
- To find code, use CodeGraph (`codegraph explore "<symbol or question>"`, or the MCP tool) before grep.
- Details are in `docs/`. Open only the page the task needs:
  - `docs/server.md`: before changing sync, `docStore`, login, or an API route that reads TMDB or the database
  - `docs/look.md`: before changing the shared look, `AppFrame`, or adding a page
  - `docs/testing.md`: before writing page tests (helpers, jsdom gaps)
  - `docs/files.md`: what the shared files and API routes are for
  - `docs/adr/`: decisions that would surprise a later reader

## Commands

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # vitest run
npm run coverage # tests + coverage report (fails below the thresholds in vitest.config.mts)
npm run build    # production build; also the full typecheck
npx tsc --noEmit # quick typecheck

npx vitest run src/lib/reel-radar/taste.test.ts  # one file
npx vitest run src/lib/sync.test.ts -t "409"     # tests whose name matches
npm run test:books                               # one app: pages, lib and API routes
                                                 # (also test:piano, test:money, test:todos, test:movies)
```

When to run which tests (the full suite takes about a minute, so don't repeat it):

1. While working, run only the test file for what you changed, then that app's `npm run test:<app>`.
2. When the work is finished, run `npm test` once, and `npx tsc --noEmit` (or `npm run build`).
3. Before a push, run `npm run coverage`. It runs every test too, so it replaces step 2 when the push follows straight away.

Node 20.9+ is required. On this machine the system `node` is v12, which fails with `SyntaxError: Unexpected token '?'`. Shell state doesn't carry between Bash calls, so put nvm's Node 22 first on PATH in every command:

```bash
export PATH="$HOME/.nvm/versions/node/v22.20.0/bin:$PATH" && npm test
```

## Environment

Copy `.env.example` to `.env.local`. Never commit `.env.local` or print its values.

| Var | Required | Purpose |
|---|---|---|
| `TMDB_API_KEY` | yes | Every TMDB call goes through the server; it's never exposed to the client |
| `APP_USERNAME`, `APP_PASSWORD` | yes | Single-user login credentials |
| `AUTH_SECRET` | yes | HMAC key for the session cookie |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | no | Turns on Turso storage; without the URL, storage falls back to `data/` |
| `MONEY_ENCRYPTION_KEY` | for Money and Google Calendar | 32 bytes, base64. `docStore` encrypts `money-*` docs and the `calendar-link` and `google-calendar` docs with it; money reads and writes, and saving the calendar link or Google keys, fail without it |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_CRON_SECRET` | no | Closed-app reminders. The public key reaches the browser through `GET /api/push` behind the login; don't make any of these `NEXT_PUBLIC_` |
| `MONEY_MY_NAMES`, `MONEY_FAMILY` | no | Starter family for Money (`lib/money/moneyFamily.ts`), served by `api/money/family` and added once by `seedFamily()`. Keeps real names out of the public repo; never make them `NEXT_PUBLIC_` (static bundles aren't behind the login) |
| `BLOB_READ_WRITE_TOKEN` | scripts only | For the scripts that read or clean up old Vercel Blob data. The app doesn't use it |

## Keep away from live data

`.env.local` holds the real Turso credentials, and the owner often has their own `next dev` running from this repo against the live database.

- Start any dev server or script you run with the store turned off, on a different port: `TURSO_DATABASE_URL= npx next dev -p 3001`. An empty shell variable takes precedence over `.env.local`, and `docStore` then falls back to `data/`.
- Remember that edits to sync, storage or `docStore` code hot-reload into the owner's running server and their open tabs, so they can reach live data before any deploy.
- Ask before running `scripts/*.ts` without `--dry-run` or listing mode, or before anything else that writes to or deletes from Turso.
- When changing sync or storage, count the database reads and writes and the function calls the change adds (see "Free-tier usage and performance").

## Rules for every app

- **Sync**: change synced data through `markDirty()`, never by calling `/api/sync` from a feature. A failed read is an error, never "missing". Deletes are carried by three-way merges or removal markers. New doc keys go in `DOC_KEY`. Don't mark a doc dirty on every keystroke, answer or sentence.
- **Stored data**: don't rename localStorage or doc keys, and only add fields; older copies must still read.
- **Private docs** (`money-*`, `calendar-link`, `google-calendar`) are always encrypted in `docStore`. Never add a plain-text path.
- **API routes** are behind the login through `proxy.ts`, except `/api/push/send`, which checks its own secret. `lib/auth.ts` uses Web Crypto only.
- **First render**: anything that depends on the browser (`localStorage`, today's date, `window`) must not change it, or hydration fails. Read it in an effect or after a `mounted` flag.
- **Look**: use the `bf-*` tokens with `gold` as the accent, not raw colours. Pages must fit a 360 px phone.
- **Apps**: `/` is the launcher. Every app's header has the `AppSwitcher`; don't link straight to another app's pages from an app's nav. Register a new app in `lib/apps.ts`.
- **Code style**: TypeScript strict, functional React components, `"use client"` only where needed. Match the file you're editing.
- **Tests**: every new page, button, form or state gets a test that drives it through the UI, and logic gets unit tests, in the same change. Never hit the network. Don't lower the coverage thresholds.

## Don'ts

- Don't commit secrets, `.env.local`, or `.next/`.
- `data/storage.json` is intentionally tracked in git (it holds the owner's viewing history). Don't delete it, reset it, or overwrite it with test data. The other `data/*.json` files are local dev docs and stay gitignored.
- Don't run the dev server or scripts against the live Turso database to test changes (see "Keep away from live data").
- Don't add dependencies without a clear need. The dependency list is deliberately small.
- Don't send TMDB requests or the API key from client components.

## Money security review

The Money app holds personal financial data and the GitHub repo is public. Whenever you change the Money app or anything its data passes through (`app/money/`, `lib/money/`, the statement readers, `api/sync`, `lib/docStore.ts`, `lib/sync.ts`, `proxy.ts`, `lib/auth.ts`, `api/auth/*`, `next.config.mjs`), or propose such a change, check it for security concerns and report the result, even when there are none ("Security: no concerns, because ..."). Check at least:

- **Login gate**: money data is reachable only with a valid session. Every new route or page stays behind `proxy.ts` (watch its `matcher` exclusions and the `/login`, `/api/auth/` bypass), and no server component or route reads money docs without going through it.
- **Encryption at rest**: `money-*` docs are always sealed in `docStore`, with no plain-text path or missing-key fallback (see Sync above). A new money doc key must match the `/^money-/` encryption rule and the `DOC_KEY` allowlist.
- **No leaks**: money data, statement text, UPI ids, names, or amounts never go into logs, error responses, URLs/query strings, analytics, or third-party requests (TMDB included), and never into git: real statements stay in gitignored `data/`, and tests use fake data from `src/test/gpayPdf.ts`.
- **No real data in the repo**: personal names, emails, phone numbers, account numbers and statement rows don't go into code, tests, fixtures or docs. Real names come from `MONEY_MY_NAMES`/`MONEY_FAMILY`; tests use made-up ones.
- **Untrusted input**: imported PDFs and restored backups are untrusted. Validate their shape and size, and render their text as React text only (no `dangerouslySetInnerHTML`, no `eval`, no building HTML from it).
- **Auth and session**: don't weaken the cookie flags (`httpOnly`, `sameSite`, `secure`), the constant-time comparisons, the login delay, or the security headers in `next.config.mjs`. Don't add state-changing `GET` routes.
- **Dependencies**: a new dependency that touches money data needs a clear reason and a check for known vulnerabilities.

If you find a concern, say so before or alongside the change and propose a fix. Don't silently work around it.

## Free-tier usage and performance

The app runs on free or hobby plans (Vercel Hobby, Turso's free plan), so keep usage low without making it slower for the user.

- For every change, consider what it adds: function calls, proxy runs, database reads and writes, TMDB requests, bandwidth, and client bundle size.
- Prefer savings the user doesn't notice: browser and data caching, conditional reads, batched writes, static rendering, and doing work in the browser.
- Don't trade away perceived speed, sync freshness or correctness to save usage unless the owner agrees. Local changes must still feel instant.
- Don't add polling, cron jobs, or per-render or per-keystroke requests without counting their monthly cost.

When a task affects usage or performance, report this before the commit message:

- **Usage:** what changes, with numbers where possible (for example, "+1 read per page open, about 300 a month").
- **Performance:** what the user would notice, or "no noticeable change".
- **Trade-off:** what you chose and why, plus any option you rejected.

If a task affects neither, say so in one line: "Usage and performance: no impact, because ...".

## Finishing a change

- Always end with a ready-to-use commit message: a short imperative subject line (about 50–72 characters), a blank line, then a few bullets on what changed and why. Give it even when you weren't asked to commit. Don't commit or push unless asked.
- **Docs**: if the change breaks or adds a rule the code can't show, correct that one page in `docs/<app>/` in the same change. Write one sentence per line, and don't describe what the code already says or list files.
- Keep this file and the apps' `CLAUDE.md` short: only what nearly every task needs. Details go in `docs/`.
- `README.md` is for people. Update it only when setup, environment variables, scripts, API routes, a main feature or the scoring changes.
