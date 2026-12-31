# Planner: look and layout

- **Planner look** (`/todos`, plan in `.scratch/planner-revamp/`, all done and live): styled only with the `bf-*` tokens (`bf-bg`, `bf-s1`, `bf-s2`, `bf-ink`, `bf-muted`, `bf-line`, `bf-late`, `bf-water`, `bf-water-ink`, and `bf-ontag` for text on a tag colour) and the `font-bfd`/`font-bfm` faces.
  The tokens are CSS variables on the `.bf` wrapper in `globals.css`, light by default and dark under `prefers-color-scheme` unless Settings › Appearance chose light (`.bf[data-theme="light"]`), or always dark with `data-theme="dark"`;
  Tailwind's `dark:` variant follows the same rules (`darkMode` in `tailwind.config.ts`), so never use `white/…` or `black/…` there except inside the always-dark header (and the dark clock popover).
  **Today, timeline first** (2026-12-23, replaces the card-and-list Today): the header is one dark row on every tab (h-14; a laptop's also has the New task button on Today): AppSwitcher `compact`, date kicker and title, search, settings, sync dot; a phone's drops the kicker and the week strip once scrolled past 40 px.
  A phone then has, top to bottom, the habit rings (finished ones fold into "n done"), one heads-up line, and the line; tasks without a time wait in the **Any time** tray, whose bar is always above the tab bar and opens by tap, pull, +, N or /.
  From lg there are two columns, from xl three (calendar, heads-up and habits / the line / Any time, Left from earlier and progress).
  One DOM placed by CSS, but parts that differ pick with `useLaptop()`, so page tests are the phone's unless they stub `matchMedia`.
  WeekCalendar mounts only from xl, after the first render; it reads other days' repeat copies with `previewTodosWithDaily`, which never saves them, unlike `loadTodosWithDaily`, so never call that for a day you aren't editing.
  **Laptop sizes are compact** (2026-12-23, owner's pick): 48 px one-line blocks, a card at now of about 130 px, the check-in on one line, 40 px Any time rows, columns 240 / fluid / 330.
  **Task details** have three looks (`TaskDetails` `look`): a phone's sheet; on a laptop a task with a time opens in its place on the line (`inline`, a `region`; under the card for the one at now; goal, list and move behind a button), any other in the large centred `Window` (`window`, a modal `dialog`), as do tasks opened from the hour view, from another day's deadline, or whose time is cleared while open.
  A task opened in the window stays there when it's given a time.
  **New task** (`NewTask`, laptop only: the header button, or the add box's More options, which hands over what was typed) uses the same window; attachments upload as picked and are deleted if it's cancelled;
  Esc and a click beside it close it only while it's empty.
  The page **opens at now** (the `[data-now-anchor]` line under the header), keeps seeking it for up to 2.5 s while things load, and stops at the first touch, wheel or key; it stays at the top while the check-in is open, on other days, and after Back.
  The check-in is open boxes while unfilled, one line once filled (`checkInOpen`).
  **Bedtime**: on today before 6 PM the check-in's bedtime is last night's, saved in the day before's log; from 6 PM it is tonight's (`bedtimeDay`).
  **Dragging**: on touch, holding a task 350 ms picks it up (`useHold`): out of the tray or off its block onto a time (`data-slot-time` elements, shown only while dragging), or up and down inside the tray to reorder; a mouse uses the browser's own drag.
  Left from earlier's Hide until tomorrow hides it for the rest of today on this device (it returns the next day or when a new task lands in it); it runs oldest day first.
  L jumps to the check-in.
  **Calendar, Plans, Stats** (revamp 2 tickets 4 to 6): the phone week is a card a day (past days summed up; today and later days list blocks, deadlines due that day from `loadAllTodos()`, "+ n unscheduled"); the laptop week's To do strip has a fixed height that scrolls inside itself, so the columns stay aligned, and marks deadlines with ⚑.
  Plans and Stats → Habits pick their laptop layout with `useLaptop()` (not CSS), so a page test is the phone's unless it stubs `matchMedia`, and each section renders once (no hidden duplicates for queries to trip on).
  Plans opens on All, which is Goals on a laptop.
  A laptop's Plans shows one section at a time in two halves (`Halves`): plain rows on the left, everything about the picked one on the right, so details never repeat under each row.
  Goals puts what needs something first (`needs`: behind, over, ended or without a next step), in the owner's own order inside each group; red there is only for behind and over.
  The New button for the section is in Plans' header (`adding`), and Edit is a plain button, not only in the ⋯ menu.
  Tapping the open tab again takes it to its start: Today to today, Calendar to this week, Plans to All, and each to the top.
  Goal and list actions sit in ⋯ menus (`role="menu"`, items `menuitem`).
  **Type, corners, icons, motion** (Today's screens): text below 15 px uses only four sizes, `text-[11px]`, `text-xs`, `text-[13px]` and `text-sm` (the timeline's 46 px Done lane keeps 9-9.5 px so its marks fit); corners are `rounded-2xl` for cards, `rounded-xl` for tiles and `rounded-lg` for buttons and inputs, plus `rounded-full` for pills; icons are `<Icon name>` from `todos/Icon.tsx` (inline SVG, `data-icon` for tests), never emoji or text symbols, except emoji a user picked (event emoji).
  Titles (page, section, day) are the only wide capitals, plus the small mono labels; buttons, tabs and switches are in sentence case.
  `font-bfm` is for times, counts and dates, not for sentences.
  On Today the card at now is the only large block of colour, and gold means now or the one main action, so a prompt (`MomentStrip`) is a plain card with a gold button and a list's repeated buttons are `bg-bf-s2`.
  A goal's colour is its card's left edge and its progress bar, never the whole card.
  Animations run only when `motionOK()` says the device has no reduced-motion preference (false without `matchMedia`, so tests get instant changes unless they stub it): a ticked row draws its check (`.bf-check`) and strikes its text (`.bf-strike`) for `TICK_MS`, then ticks through `withTransition` so rows slide; the day's last tick on today shows `Celebration` (1.6 s burst).
  The time-of-day tint changes only `--bf-bg`, from `data-daypart` set by `useDaypart()` in an effect (globals.css has light, forced-dark and system-dark values).
  **Theme** (`todos/theme.ts`): the choice is `"light" | "dark"` in localStorage `reel-radar-planner-theme` (no key = System), per device, never synced, planner only.
  `useTheme()` always renders System first and reads the key in an effect, which puts `data-theme` on the layout's `.bf` wrapper (so a forced choice may flash a frame on load); tests that check the attribute add a `.bf` div to the document.
  **Navigation** (`page.tsx`): every screen has its own address, Today the bare path, then `#calendar` (`#calendar/month`, `#calendar/year`), `#plans` (`#plans/goals`, `/lists`, `/events`, `/review`), `#stats`, and `#search`/`#settings` over the tab.
  Going to a screen `pushState`s a new entry (`go()`), so a phone's Back returns to the screen before (popstate → `screenOf(hash)`), and a reload opens the tab in the address; a reload with `#search` or `#settings` opens Today and clears it.
  From an overlay the new screen replaces the overlay's entry, and going to the tab under it is Back.
  The week/month and Plans section switches replace the entry (the review pushes).
  An entry keeps the scroll it was left at (`history.state.y`, with `scrollRestoration` manual while the page is open); a new screen starts at the top.
  A day opened from Calendar, Plans or Stats carries `from`, which shows "‹ Calendar" (etc.) before the date's kicker; it calls Back.
  Calendar keeps its own anchor (`calDate`), set to the day shown when the tab is opened from elsewhere, so paging weeks never moves Today's day.
  A sideways swipe (≥ 60 px, not a mouse) on the date row or the WeekStrip moves the day; the ‹ › buttons are a laptop's, and "Go to today" is hidden on a phone while the strip shows today.
  The phone tab bar shows an icon over each label (`sun`, `calendar`, `checklist`, `chart`).
  `src/test/setup.ts` clears the hash after each test.
  **Settings** opens to `#settings`, so a phone's Back closes it, Esc closes it, and tabs, search and the gear close it.
  Page tests for it fake only `Date` (`vi.useFakeTimers({ toFake: ["Date"] })`), and `layout.test.tsx` mocks `next/font/google` (every other test gets `src/test/nextFont.ts`, aliased in `vitest.config.mts`; add a face there when a layout loads a new one).
  A row swipe is ignored for a mouse (`pointerType`); tests send `pointerdown`/`pointermove`/`pointerup` as `MouseEvent`s, which have none.
  After a swipe or a drag, any row ignores a tap for 400 ms (by `Date.now()`), so those tests run at a different fake time from the rest.
