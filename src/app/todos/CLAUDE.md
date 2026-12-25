# Planner

Pages: `src/app/todos/`. Logic: `src/lib/todos/`. Tests while working: `npm run test:todos`.

## Always

- One page, four tabs (Today, Calendar, Plans, Stats). Old sub-pages redirect to `/todos`.
- Tasks are one doc per month (`planner-YYYY-MM`). Pull a day's month first (`syncPlanner([date])`) before adding to it.
- Items carry `updatedAt`; a repeating task's copy has the fixed id `<dailyId>:<date>`.
- Code shared with the server belongs in `lib/todos/reminders.ts`: a `"use client"` module can't be called from a route.
- `public/sw.js` must never cache private pages.
- The Planner is the only app with a light mode: use `bf-*` tokens, never `white/…` or `black/…` outside the always-dark header.
- Phone and laptop layouts differ (`useLaptop()`); check both.

## Read when the task touches it

- `docs/todos/tasks.md`: tasks, repeats, postponing, deadlines, tags, lists, bin, events, search
- `docs/todos/goals.md`: goals, steps, links to other apps, archive
- `docs/todos/day-log.md`: day log items, habits, streaks, bedtime
- `docs/todos/attachments.md`: photos, voice notes and files
- `docs/todos/reminders.md`: reminders, push, the notification buttons, the scheduler
- `docs/todos/look.md`: Today's timeline, header, tray, windows, Stats, Settings
- `docs/todos/files.md`: what each file is for
