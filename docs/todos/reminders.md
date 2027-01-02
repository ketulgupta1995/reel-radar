# Planner: reminders

- **Reminders**: `public/sw.js` shows pushes; its `fetch` handler answers only `POST /share` (see Money, "Sharing a statement"), so private pages are never cached.
  Keep it that way.
  An outside scheduler calls `POST /api/push/send` every minute with `PUSH_CRON_SECRET`.
  It's the one data route `proxy.ts` skips, so it must check that secret itself, stay shut when the secret is unset, answer with counts only, and never log task text or endpoints.
  `push-subscriptions` goes through `readDoc`/`writeDoc` and stays out of `DOC_KEY`.
  Stored endpoints are limited to known push services (`PUSH_HOST`), because the server POSTs to them.
  The server works out what's due from the docs, so it counts today's repeating tasks that have no copy yet (`missingDailyTasks`).
  Code it shares with `lib/todos/todos.ts` belongs in `lib/todos/reminders.ts`, because a `"use client"` module can't be called from a route.
  **The planner asks** (`Checks {morning, night}`, per device in `reel-radar-planner-checks`, "off" = none, sent with the subscription; needs Reminders on): `dueChecks()` decides for the page and the server alike: the morning plan, the night sort-out, and between them a block that ended unticked (at most 3 a day) or two or more missed (at most 2), so about 7 a day, none of these last two during a calendar event.
  The push's `act` becomes `?do=`.
  Auto-plan is the morning plan and the re-plan (missed blocks are placed again).
  **Habit times**: `LogItemDef.remindAt` (additive, set by `setLogRemind`, water included) reminds at that minute, whatever the lead, if `dueHabits()` finds the habit not done, not on a day off and its week's target not met; at-most habits never remind.
  **Money's reminders** (`MoneyAsks {statements, balance, bills}`, Money › Settings, sent as `money` with the subscription; `lead` may then be null, and `stopPush()` keeps the subscription while the other app still needs it): at 9:00 local, the bank statement on the 1st and 15th, other accounts’ values (`balance`) on the 1st, bills due tomorrow.
  Their text never holds an amount or a name.
  Bills read `money-savings` and the month's doc once a day per device (`<date>:money-bills`).
  The server reads `planner-settings` each run and `planner-log` only when a habit's time has come.
  `dayStatus`/`valueOf` live in `lib/todos/reminders.ts` for that, and `plannerHabits.ts` re-exports them.
  **Travel** (`Todo.travel`, minutes): reminders count from `leaveAt()`, not `start`, and the travel time isn't free time for Auto-plan or goals.
  **Buttons** (`taskButtons`, pushed as `actions` and `on`): Done, 10 min later and Tomorrow on a block's reminder;
  Done and Tomorrow on "Did you finish?";
  Done on a tick habit; none on a calendar event; a repeating task has no Tomorrow.
  Chrome shows only the first two, so order matters.
  The service worker POSTs a tap to `/api/push/act` (session cookie, no window opened), `lib/todos/reminderActs.ts` edits the synced docs with a fresh `updatedAt`, and an open planner gets `{plannerChanged}` and syncs.
  `Todo.later` marks a block moved this way: no reminder before that minute, and `syncDailyFrom` leaves the repeat's own time alone; giving it a time in the planner clears it.
  Copies made by `loadTodosWithDaily` are saved with `updatedAt: 0` (`untouched`), so a tick from a notification beats a copy made before the first sync.
  Done on a repeating task also reads `planner-daily`, and writes it for an `after` task, so it comes back on the right day.
