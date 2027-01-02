# Money: Now, Spending, Your money

- **Money: Now, Spending, Your money** (simplified 2027-01-02: one big number or ring on each tab, the rest one tap away; the bank statement replaced the weekly check-in. Numbers only in `moneyNow`, `moneyPlan`, `moneyWealth`, `moneyTips`, `savingsMath` and `savingsAnalytics`; pages display them):
  - **The pages**: Now has what this month can still spend, everything you have, Update your money, and Suggestions in a card of their own.
    Spending has the ring and the categories; what compares is on `month/compare`, the months on `month/months`, limits, one-offs and changed bills on `month/all`. A laptop has the first two beside the ring.
    Your money has the total, each account as a card, the target and big expenses ahead. The amounts everything follows from are on `/money/plan` only.
  - **Everything you have** (`everything`) counts every account, the main bank included; only cash is left out.
    `accountCards` is one card an account, `yearTotals` the line over the last 12 months.
    `yearChange` splits the change since December (in January, the last 12 months) into saved and earned: a bank account's change is saved, an FD earns what is over its deposit, anything with a price earns whatever you didn't say you put in (`moved:<account>:<YYYY-MM>`).
  - **Start fresh** (Settings › Your data, `startFresh`): deletes the payments added before today (`freshSplit`: the import's time, else `updatedAt`; each can be moved between the two lists first), after a sync and a backup download, and stores `spend:from` (`at` = the start of that day).
    Typed balances are never touched.
    `gaps` and `unrecorded` only compare balances from then on, `billsToCome` skips bills due before it, and the payments kept are taken as all of that month so far, so it is a whole month; an earlier month (`partMonth`, `MonthPlan.part`) has no `left`, no saved amount and is never a usual month.
    The bank (and cash) balance is asked for when none was typed today, since the worked-out one leaned on the deleted payments.
  - **Target** (`target`, `goal`, `targetPlan`) is in today's prices, with big expenses taken off when they are due.
    What it assumes is in `assumed`, and each can be changed: growth after tax from your own accounts' rates (`grow`), 6% for shares and funds (`grow:funds`), prices (`inflation`) and a 5% raise a year (`raise`), which the saving follows.
    A raise isn't certain, so the date if the salary never rises is always shown beside it.
  - **What if** (`/money/what-if`, opened from the target): saving more, a raise, a big purchase and months without pay are only tried on the page (`Try`); nothing is stored until "Make this my plan".
    "Get there by a year" (`saveFor`) is the other way round: the least to save each month to be there by the end of a picked year.
    `lasts` says how long bank and FD money covers a usual month; locked money is left out.
  - **The month's plan** (`monthPlan`) goes by calendar month: budget = salary - `goal` (without a goal, `limit:total`).
    Spent = payments and bills recorded + what left the bank without a record (`notRecordedIn`, shared by days over a month's end), so payments never have to be complete.
    Bills still due are taken off;
    SIPs are savings.
  - **Still free to spend** (`stillFree`) is the lower of the plan and `freeToSpend`: the everyday part of the bank (`Holding.everyday`; what is over it is the sweep-in FD, `sweepOf`, never spending money) + cash - bills and SIPs due this month - what is kept for big expenses beyond what the sweep-in FD holds.
    "Can I afford it?" (`afford`) uses the same two.
  - **Who it was for** (`whoOf`): what the payment says (`Txn.member`, `Txn.home`), then what you said about the payee (`home:<payee>`), then the category.
    `budget:home` is the family's amount for the month and covers its members too.
  - **Spending** (`/money/month`): every number follows the Everyone, Family, member or Me choice (`entriesFor`).
    It compares with the same days of last month, or with a usual month once there are three whole ones (`baseOf`), and "What changed" (`whatChanged`) is by category; there is no list of top shops, since payments are typed without names.
    Which month and whose is in the address (`month/address.ts`): `?month=`, and the person after the `#`, which browsers don't send.
    "Month by month" (`monthBars`, for everyone) sets money in beside money spent, one-offs on top, for this month and the 6 before (12 on a laptop); its average (`averageMonth`) is of the last 6 finished months, incomplete ones left out.
    A finished month says what it saved (`monthEnd`), unless part of it was never imported.
  - **Update your money** (`/money/update`): import the bank statement; questions only when there is something to ask (`catchUp`: money with no record, the payday, names without a category); once a month the funds and other accounts (`toRecord`, `/money/savings/update`); or type the bank balance.
    Recording a month asks how much of an account's change you put in or took out (`moved:…`), not for an account's first amount, which is not counted as money moved.
    What is missing between two typed balances (`gaps`, from 100 rupees) can be placed on the family, you or savings (`placeMissing`), cash or unknown (`explainMissing`) on the balance page.
    `/money/check-in` and `/money/catch-up` only redirect here.
  - **What can be used** (`heldGroups`): ready, safe (FDs and the sweep-in FD), locked (`isLocked`: `Holding.locked`, else PF, PPF and NPS by kind or name). `liquidity` on Banks and tax goes by the same rule.
  - **Suggestions** (`moneyTips`, words in `app/money/suggestions/words.tsx`): rules on this device, most urgent first; investing waits until insurance and the safety fund are dealt with.
    They name kinds of products, never a company, a fund or a share, and nothing is sent anywhere.
    Answers are `tip:<id>` (Not now comes back after `LATER_DAYS`), what you told it `about:<key>`.
    Don't nag about selling shares.
  - **Balances**: `Holding.spend` marks the account you spend from ("bank") and the cash one ("cash", id `cash-in-hand`).
    A typed balance is the truth at that moment; only what happens after it moves the number, and a ticked bill without a payment still counts as paid.
    Saving a bank balance also saves that month's snapshot.
    Cash is left out of savings: use `savingAccounts(data)`, not `holdings`.
    A typed payment has no time, so one on the day of a typed balance counts as already in it; the balance page lets you say it came after (`sameDayPayments`).
    What typed and worked-out balances don't explain (from 100 rupees) is asked about.
  - **New data is additive**: fields on existing records, or entries in `money-settings` `values`, never a new top-level list (an older open tab drops one on merge).
    Keys: `salaryDay`, `income`, `goal`, `limit:<cat>`, `limit:total`, `target`, `budget:home`, `home:<payee>`, `raise`, `grow`, `grow:funds`, `moved:<account>:<YYYY-MM>`, `about:<key>`, `tip:<id>`, `setup:money`, `spend:from`, `salary:<YYYY-MM>`, `cover:<app>:<person>:<YYYY-MM>` (how far a statement reaches), `notbill:<payee>`, `varies:<payee>`.
    New record fields must go through `cleanSavings` or `cleanExtras`, or a restore loses them.
  - **Salary**: `salaryMonth()` takes money in within 10% of the salary and -7 to +10 days of payday as that month's salary, so a statement never counts it twice. A typed balance that is up by half a salary or more while one is due records it (`withBalance`).
  - **Import**: `saveImport` stamps a batch id, so `undoImport` can take one back; `typedTwins`/`joinTyped` join a typed payment with the statement's copy of it.
  - **FDs**: a month nobody typed gets its worked-out value (`withFdValues`, `updatedAt: 0`, never stored). `Holding.useAtEnd` is the choice between renewing and using the money, asked from 100 days before the end. Past months shares a typed total for a kind by the accounts' sizes (`shareTotal`).
  - **Tax** is the slab plus 4% cess (30% is 31.2%).
  - **Per device, not synced**: hide amounts (`reel-radar-money-hide`, the Hide/Show button on Now, kept until tapped again) and reminders (`reel-radar-money-reminders`).
  - **Sharing a statement** (installed Android app): the manifest's `share_target` POSTs to `/share`, which `public/sw.js` answers on the phone, so the file never reaches the server.
    PDFs (at most 5, 10 MB each) wait in Cache Storage `money-shared`, the page opens at `/money/import?shared=<n>&left=<n>` (counts only, never names) and Import takes them into its usual check before saving, emptying the cache; logging out empties it too.
    Shared text goes to `/todos?shared_…`.
    Without a service worker `app/share/route.ts` does the same for text and drops files.
    The proxy sends a signed-out POST to `/login` with a 303 and no `next`.
