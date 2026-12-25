# Money: the savings doc

- **Money savings** (`lib/money/savings.ts`, spec in `.scratch/savings/spec.md`): one encrypted doc `money-savings` (localStorage `reel-radar-money-savings`) holds `categories`, `holdings`, `snapshots` (id `holdingId:YYYY-MM`), `expenses`, `recurring` and `ticks` (id `recurringId:YYYY-MM`).
  Every list merges by `id` with `merge3`, newest `updatedAt` wins; a delete just removes the record (no tombstones).
  Write only through the helpers (`saveHolding`, `saveSnapshots`, `editSnapshots`, `deleteHolding`, ...): each saves and calls `markDirty` once, so pages save on blur or Save, never per keystroke.
  `loadSavings()` adds the seven built-in categories (fixed ids, `BUILT_IN_CATEGORIES`) when nothing is stored for them; writes start from the stored doc so a built-in is stored only once changed.
  A built-in category can be renamed but not removed, and a category with holdings can't be removed.
  `taxSlab` (default 30) and `inflation` (default 5) are `money-settings` values (`setTaxSlab`, `setInflation` store a 0 through `setValue`'s `keepZero`).
  Every Money page syncs through `useMoney()` (`syncMoney` and `syncSavings`).
  **Tax rules live in `savingsMath`** (`taxRate`, `afterTax`, `fdReport`, `fyInterest`/`tdsEstimate`/`taxDue`, `tdsNote`, `renewalPrompts`/`confirmRenewal`, `renewedFd`, `rateBars`); pages only display them, never recompute.
  A renewal check is a confirmed `rates` entry dated the renewal (`confirmFdRate`); the opening rate counts as confirmed.
  `renewHolding` renews a matured FD (auto-renew off): a new FD from the end value starting at the maturity date, the old one archived as of last month and linked by `renewedTo` (the holding page then shows "Renewed as ..." and no Unarchive; `fdInterestBetween` doesn't cut a renewed FD's interest at the archive month), plus this month's snapshot for the new one so the total doesn't dip.
  The holding page also serves archived holdings (Unarchive there); a renewed FD's auto-renew switch is disabled (and saved off) so it can't count twice.
  Big expenses: `payExpense(id, today)` sets `paidOn` and, for a yearly one, adds next year's in the same write (never a spending transaction);
  `upcomingExpenses`/`pastExpenses`/`saveEachMonthTotal`/`dueIn12`/`fdEvents` in `savingsMath` feed the big-expenses page and Your money (each expense has a visible Edit on both, `BigRow`'s `onEdit`).
  Save each month counts every unpaid item, Due in 12 months only those due within 12 months (this month = month 1).
  Recurring items (spec §8.3-8.4): an item is active from `startMonth` to `endMonth`;
  `paidState` decides paid-ness, and a tick (`setTick`, id `recurringId:YYYY-MM`) always overrides a match, so a tick decides.
  With no tick it is paid when that month has a spend, settlement or transfer whose normalized payee contains the whole words of `normalizeName(match ?? name)` and whose amount is 0.5x to 1.5x the estimate (the closest wins); each transaction pays at most one item (`allocate`: items ticked paid claim theirs first, the rest pair closest amount first), so two identical SIPs need two payments;
  Undo on an automatic match writes `unpaid`, on a hand tick it removes the tick (`clearTick`) so a later import can still match; ticking never adds a transaction.
  `monthlyPlan`/`recurringChecklist`/`leftOverWith` (savingsMath) feed the Bills page and its form; pages don't recompute.
  The TDS note judges a bank by what its taxable, unmatured FDs earn in a year (`tdsNote`), while `taxDue` uses the financial-year projection (`tdsEstimate`).
