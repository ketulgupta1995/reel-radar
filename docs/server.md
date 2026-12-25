# Sync, login and free-tier rules

- **Sync** (`api/sync`, `lib/docStore.ts`, `lib/sync.ts`): data is split into docs (`library`, `history`, `planner-YYYY-MM`, `planner-daily`, `planner-log`, `planner-lists`, `planner-settings`, `planner-bin`, `money-YYYY-MM`, `money-settings`, `money-savings`, `books`, `piano-settings`, `piano-YYYY-MM`, `piano-song-<12 hex>`; the allowlist is `DOC_KEY`).
  Keep these properties:
  - Reads send the client's etag, and an unchanged doc comes back without its body. A failed read must surface as an error, never as "missing", or the client pushes over the doc.
  - Writes are conditional (`UPDATE ... WHERE etag = ?`). A push with no etag only creates a doc (`writeDoc(key, data, null)`), so a device that never pulled it can't replace it. A 409 carries the server copy; the client merges and retries.
  - `/api/sync` refuses more than 40 keys; `syncKeys()` splits longer lists into requests of `KEYS_PER_REQUEST`, and if one fails it applies none.
  - A sync's docs are read in one query (`readDocs`), and the usage counts are saved after the answer (`after()`).
  - Tables are created only when a query finds one missing, so a new table goes in `TABLES` and every database call goes through `query()`.
  - Pushes are batched through `markDirty()`; don't `fetch` the sync route from features directly. A sync must not write back what it just read.
  - Merges are three-way against the stored base (`merge3`), so deletes carry across devices. Planner items carry `updatedAt`; daily copies use the fixed id `<dailyId>:<date>`.
  - Without `TURSO_DATABASE_URL` everything falls back to `data/<doc>.json`.
  - `money-*` docs, the `calendar-link` doc (the secret Google Calendar address) and the `google-calendar` doc (OAuth client secret, refresh token) are encrypted at rest in `docStore` (`seal`/`unseal`: AES-256-GCM, `enc:v1:<iv>:<ciphertext+tag>`, the doc key as AAD), in Turso and `data/` alike.
    Etags hash the stored (encrypted) text.
    Never add a path that stores them unsealed or falls back to plain text when the key is missing.
    Plain legacy docs are sealed on read (the read query returns their body even for a matching etag).
    Tests set the key with `vi.stubEnv("MONEY_ENCRYPTION_KEY", ...)`.
  - `readDoc`/`writeDoc` count every call per half hour (`flushUsage()` saves the counts to the `usage` table, or `data/usage.json`; `/api/usage` serves them to the stats page). Any new code path that queries the `docs` table must go through them so it is counted.
- **Auth**: `lib/auth.ts` must stay Web Crypto–only (no Node `crypto`) so it stays portable between the proxy and route handlers.
  New API routes are protected automatically by the proxy matcher (`/api/push/send` is the exception, with its own secret).
  Unauthenticated `/api/*` requests get a 401 JSON response, and unauthenticated pages redirect to `/login?next=...`.
  Login guesses are capped (`beginLoginAttempt()`/`forgetLoginAttempt()` in `docStore`, `login_attempts` table or `data/login-attempts.json`): 10 failures an hour across all clients, then 429 even for the right password.
  Each attempt is recorded before the password is checked so parallel guesses count; if it can't be recorded, login answers 503 rather than skipping the cap.
- **Region**: `vercel.json` runs the functions in Mumbai (`bom1`), next to the Turso database and the owner; move both or neither.
- **Vercel usage**: TMDB GET routes answer through `cachedJson()` with `LIST_MAX_AGE` or `DETAIL_MAX_AGE`, which match the data-cache TTLs in `lib/reel-radar/tmdb.ts`, so change them together.
  Tonight builds the taste profile in the browser and posts it with up to 10 seeds, so `/api/tonight` never fetches watched titles (about 60 cached TMDB calls at most per request); keep it that way.
  Runtime and episodes are stored once per title (`enrichedAt`), so nothing refetches details for the whole history.
  Pick a `poster()` size that fits the slot.
  Every route that calls TMDB or the database sets `maxDuration`.
  Keep new routes the same (see "Free-tier usage and performance").
