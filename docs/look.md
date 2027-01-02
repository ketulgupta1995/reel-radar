# Shared look and frame

- **Styling**: Tailwind with the theme tokens `ink` (#07070c, background), `panel` (#11111a), and `gold` (#f6c453, accent) for the AppSwitcher and the Log out button.
  The launcher (`/`, app icons from `FrameIconSvg`) and the login page (its own `layout.tsx`) use the shared `bf` look below.
  Use tokens rather than raw hex values.
  The UI must work on phone widths.
  In Books, text comes from files and web pages, so its layout sets `break-words` (long links and words wrap), and a grid needs its columns stated on a phone too (`grid-cols-1`), or one long `truncate`d title widens the page.
  Books adds `bk-*` (the shelf plank and the articles' paper sheets) and its own reading face, Source Serif 4 (`--font-reading`, first in the `serif` stack, loaded by its layout).
  Every app uses the planner's `bf-*` tokens and faces (`font-bfd` Archivo, `font-bfm` JetBrains Mono, from `components/bfFonts.ts` or the app's own layout) with `gold` as the accent: the Planner light or dark, Reel Radar, Piano, Books and Money always dark (`data-theme="dark"` on the layout's `.bf` wrapper).
  Inside those, don't use `white/…`, `black/…`, `ink` or `panel`.
- **Shared frame** (`components/AppFrame.tsx`, Reel Radar, Piano, Books and Money): from lg a 220 px side rail (AppSwitcher, then the tabs, the current one `bg-gold/15 text-gold`), below lg a top row with the AppSwitcher and a fixed 70 px bottom tab bar (none for a single tab, as in Books), so the switcher renders twice (tests use `getAllBy…`).
  A tab is current by its `match(path)`, else by exact href, else by the longest href the path starts with; a server layout can't pass `match` (a function).
  `status` (Piano's connection dot) renders once, at the end of the top row, which on a laptop holds only it.
  `hidden` (a mounted Piano Stage) hides the rail, the row and the bar;
  `barOnTabs` shows the phone's bar, and `railOnTabs` the laptop's rail, only on a tab's own page (Books: neither on a book).
  `more` lists further pages under a line in the rail only (Money's Update, Your plan, Payments, Bills, Accounts, Family, Suggestions, Settings).
  A tab with `phone: true` is in the phone's bar only (Money's More), and `action` puts a button in the middle of that bar (Money's +).
  `railFooter` sits at the foot of the rail and `aside` adds a 420 px third column from lg (both Reel Radar's: Rate your history and the title panel).
  Fixed bottom bars and buttons must clear the tab bar on a phone and the rail from lg (`lg:left-[220px]`).
  The site-wide Log out sits above the tab bar in Reel Radar and Piano (`max-lg:bottom-[84px]`), is hidden on a phone in the Planner, which offers it in its Settings, and on every Money page (Money's Settings has it on any screen), and is left out of Piano's practice screens (every `/piano` path but the tab pages /piano, songs, scales and log) and a book's page (its player bar).
  `BackLink` ("‹ Songs", gold, chevron icon) is the way back from a page below a tab, as on Reel Radar's person page.
  Page look: titles `text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl`, small labels `font-bfm text-[11px] font-bold uppercase tracking-[0.08em]`, cards `rounded-2xl bg-bf-s1` (Money's `CARD`), tiles inside a card `rounded-xl bg-bf-s2` with no border, chips picked as solid ink (`border-bf-ink bg-bf-ink text-bf-bg`, Money's `Chips` in `ui.tsx`, Reel Radar's `chipClass`), secondary buttons `rounded-lg bg-bf-s2 font-extrabold`, icons as inline SVG (Money's `MoneyIcon`: one per spending category, cash, file, close, back), never emoji, primary buttons `rounded-2xl bg-gold font-black text-bf-ontag`, page column `px-4 pt-3 lg:px-8 lg:pt-7`.
- **Money's own look**: the same dark `bf-*` tokens and gold, but its own face, Plus Jakarta Sans (`app/money/layout.tsx`), and rounder shapes: cards `rounded-[22px]` without borders, pill buttons (`Btn`), round icons in colour (`IconTile`, colours from `colors.ts` and the `mn-*` tokens).
  Gold is for the one number that matters, the main button and what is picked.
  `AppFrame`'s `solid` fills the picked item of the rail with gold.
  Titles are `TITLE` in `shared.tsx`; build pages from `ui.tsx`, not from classes of their own.
