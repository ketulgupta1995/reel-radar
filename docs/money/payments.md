# Money: payments, family, backup

- **Money**: transactions are one doc per month plus `money-settings`, which also lists the months that have data (a new device learns which month docs to pull from it).
  Amounts are positive rupees;
  `kind` says what they count toward (`spentOf()`, `balances()`).
  What you owe a family member (`balances()`) is what they've spent since your last payment to them (`lastPayments()`), not an all-time net.
  Imported rows use the id `gpay:<UPI id>` (Paytm's too: its "UPI Ref No" is the same number), which is what dedupes re-imports and the two sides of a payment to family, even when one side came from Paytm.
  Paytm draws text as literal `(...)` strings, Google Pay as hex `<...>`;
  `readPdfText` handles both.
  The real statement PDFs in `data/` are personal and gitignored; tests build fake ones with `src/test/gpayPdf.ts` (`gpayPdf`, `paytmPdf`).
  A statement name belongs to the person whose alias matches it with the most words (`matchPerson`), so give someone their full name as an alias when it contains another person's.
  The review queue (`reviewQueue()`, `/money/sort`) lists imported spending with no learned rule for its payee that is still "other" or matches several categories (`categoryMatches()`); answering calls `fileUnder()`, which saves a rule (even for "other"), so a payee with a rule is never asked again.
  "It varies" (`payeeVaries()`, value `varies:<payee>`) asks about each payment to them on its own from that month on, and the answer marks the payment `sorted` instead of saving a rule;
  `unsort()` takes an answer back.
  `exportMoney()`/`exportMoneyCsv()`/`restoreMoney()` are the backup: `{ app: "money", version: 2, settings, txns, savings? }` (`savings` is the stored `SavingsDoc`; version 1 files have none and still restore; the CSV is transactions only); restore syncs first, then merges and never deletes, returns `{ txns, savings, skipped }` counts (the settings page shows "(N skipped)"), caps the file at `MAX_BACKUP_CHARS` (30M characters), and runs the savings part through `cleanSavings` (`lib/money/savings.ts`: checks ids, `YYYY-MM`/`YYYY-MM-DD`, finite bounded numbers, enums, finite bounded numbers, long strings cut to the `savingsLimits` caps rather than dropped, list caps, copies only known fields, drops records of the wrong shape, clamps `updatedAt` to now; an unknown category id is kept (shown as "other"), a snapshot needs a holding that exists) before `mergeSavings`.
  `deleteAllMoney()` first pulls and empties `money-savings` (`deleteAllSavings`, pushed sealed like any money doc), then the rest; offline it deletes nothing.
  Cash entries have `source: "cash"` and payee "Cash" unless named; recategorizing them doesn't save a rule.
  `seedFamily()` adds the starter family once, only after a successful sync, and the synced `seeded:family` value stops it re-adding anyone you remove.
