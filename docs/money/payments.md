# Money: payments, family, backup

- **Money**: transactions are one doc per month plus `money-settings`, which also lists the months that have data (a new device learns which month docs to pull from it).
  Amounts are positive rupees;
  `kind` says what they count toward (`spentOf()`).
  Every payment says whom it was for: the family as a whole (the default), one member (`Txn.member`) or you (`whoOf` in `moneyPlan.ts`).
  Money sent to a member (`settlement`) is spending on them, in the category shown as "Money sent".
  Nobody owes anybody: the app doesn't track what members pay from their own money.
  A payment on a member's own statement (`isTheirs`) stays visible if it was saved before, but counts nowhere.
  A member's statement, or someone else's, is now only looked at (`import/Look.tsx`): nothing is saved, learned or synced.
  The + opens several payments at once (`AddSeveral`): amount and category are needed, the name is not, and an unnamed one is called by its category (`unnamed`, `titleOf`).
  Imported rows use the id `gpay:<UPI id>` (Paytm's too: its "UPI Ref No" is the same number), which is what dedupes re-imports and the two sides of a payment to family, even when one side came from Paytm.
  Paytm draws text as literal `(...)` strings, Google Pay as hex `<...>`;
  `readPdfText` handles both.
  The real statement PDFs in `data/` are personal and gitignored; tests build fake ones with `src/test/gpayPdf.ts` (`gpayPdf`, `paytmPdf`).
  A statement name belongs to the person whose alias matches it with the most words (`matchPerson`), so give someone their full name as an alias when it contains another person's.
  The review queue (`reviewQueue()`, `/money/sort`) lists imported spending with no learned rule for its payee that is still "other" or matches several categories (`categoryMatches()`); answering calls `fileUnder()`, which saves a rule (even for "other"), so a payee with a rule is never asked again.
  "It varies" (`payeeVaries()`, value `varies:<payee>`) asks about each payment to them on its own from that month on, and the answer marks the payment `sorted` instead of saving a rule;
  `unsort()` takes an answer back.
  `exportMoney()`/`exportMoneyCsv()`/`restoreMoney()` are the backup: `{ app: "money", version: 2, settings, txns, savings? }` (`savings` is the stored `SavingsDoc`; version 1 files have none and still restore; the CSV is transactions only, with whom each was for); restore syncs first, then merges and never deletes, returns `{ txns, savings, skipped }` counts (the settings page shows "(N skipped)"), caps the file at `MAX_BACKUP_CHARS` (30M characters), and runs the savings part through `cleanSavings` (`lib/money/savings.ts`: checks ids, `YYYY-MM`/`YYYY-MM-DD`, finite bounded numbers, enums, finite bounded numbers, long strings cut to the `savingsLimits` caps rather than dropped, list caps, copies only known fields, drops records of the wrong shape, clamps `updatedAt` to now; an unknown category id is kept (shown as "other"), a snapshot needs a holding that exists) before `mergeSavings`.
  `deleteAllMoney()` first pulls and empties `money-savings` (`deleteAllSavings`, pushed sealed like any money doc), then the rest; offline it deletes nothing.
  "Paid with" starts on what the last typed payment used, else the bank account (`source: "manual"`). Cash is offered only once it has been counted; a cash payment from before that reads as paid from the bank (`withoutUncountedCash`, on load; the stored payment keeps its source).
  ICICI's Excel statement (`iciciStatement.ts`, tests build one with `src/test/iciciXlsx.ts`) has everything that left the account, without times and with names cut to 10 letters.
  UPI rows share their id with Google Pay and Paytm; the rest get `gpay:icici:<date>:<amount>:<balance>`. Every balance has to follow from the one before (`adds`, `breakAt`).
  What you typed wins over what the bank's short name suggests (`joinTyped`), exact matches aren't asked about, and several rows can be one typed payment (`typedLumps`).
  An FD is a transfer without `dir`, since the balance typed for the bank includes FDs. Real statements are never committed.
  Cash entries have `source: "cash"` and payee "Cash" unless named; recategorizing them doesn't save a rule.
  `seedFamily()` adds the starter family once, only after a successful sync, and the synced `seeded:family` value stops it re-adding anyone you remove.
