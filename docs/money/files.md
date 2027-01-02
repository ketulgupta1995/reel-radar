# money: files

What each file is for, where its name doesn't say it. Not a full list: use CodeGraph to find code.

## Pages (`src/app/money/`)

Money, three tabs (rules in "Money: Now, Spending, Your money"): page.tsx Now (NowParts: this month's ring, everything you have, suggestions; Afford "Can I afford it?"; FirstTime until it is set up),
update/ (the statement, what is missing, the month's other accounts),
plan/ (target, salary, saving, the family's amount),
check-in/ and catch-up/ (redirects to update/),
suggestions/ (the list, [id]/ one of them or `about`, the questions; words.tsx what each says),
worked/ how "Can spend" is made up,
more/ a phone's list of the pages the laptop's rail has,
sort/ one question at a time for payments with an unsure category (Undo, It varies),
balance/ typing the bank and cash balance (BalanceBox) and explaining what doesn't add up,
family/ (a person is `#<id>`, never in the path, since ids are made from names),
payments/ every payment (search, filters),
accounts/ (AccountForm),
what-if/ (try changes to the target, save them as the plan),
import/ (page the steps, Check.tsx the check before saving your own, Look.tsx someone else's, only looked at; undo),
month/ = the Spending tab (address.ts which month and whose; Compare.tsx; parts.tsx: DayChart, MonthChart, Saved, Watch),
month/compare/, month/months/,
month/all/ "Limits and one-offs" and month/[category]/,
bills/ (BillForm),
settings/ (backup, reminders, StartFresh, Log out),
savings/ = the Money tab ("Your money"): page,
expenses/ (ExpenseForm),
update/ (record this month),
history/ (Past months: a grid on a laptop, by kind or by account),
details/ (Banks and tax),
holding/[id]/,
CategorySheet,
boxes,
parts,
amount.ts (Indian-format parse/format).
Shared: useMoney.ts (`useMoney()` = one `MoneyData` per reload plus the sync; hide amounts; `useLaptop`),
ui.tsx (buttons, cards, rows, fields, bars),
charts.tsx (Ring, LineGraph),
colors.ts (a colour for each icon),
shared.tsx (MoneyShell, the tabs and the rail's list),
Sheet.tsx,
format.ts (amounts and dates),
words.tsx and kinds.ts (what a payment is called),
AddSeveral (what the + opens: several payments on one screen),
AddPayment (the + itself, and the form for one payment: a number pad on a phone, a wide two-column form with an amount box on a laptop),
EditPayment,
MoneyIcon,
layout.tsx (fonts, `.bf` always dark)

## Logic (`src/lib/money/`)

- **money.ts**: Money model: transactions, people, limits, categories, import plan, sync ("use client")
- **savingsLimits.ts**: Size limits shared by the Savings forms and the backup restore check (`MAX_NAME`, `MAX_NOTE`, `MAX_AMOUNT`, `MAX_TERM_MONTHS`, `MAX_BACKUP_CHARS`); no imports
- **savings.ts**: Money Savings doc (`money-savings`): categories, holdings, monthly snapshots, big expenses, recurring items, ticks; write helpers, merge, sync, taxSlab/inflation settings ("use client")
- **payeeName.ts**: normalizeName() (no "use client", so the server's bill reminder can use it)
- **moneyNow.ts**: What the Money screens say, as pure functions over one `MoneyData`: pay period, balance, gaps between typed balances, bills to come and bill ideas, money kept for big expenses, freeToSpend, monthFlow, statement gaps, a usual month, forecast, typed payments a statement repeats, a year ahead
- **moneySpend.ts**: Spending over the same `MoneyData` (pure): usualDay, afford, repeats, catchUp, dayBars, entriesFor, compared, payeesFor, monthBars, monthEnd
- **moneyPlan.ts**: A month's plan (pure): whoOf, homeOf, monthPlan, stillFree, and whether the month's other accounts are still to record (`toRecord`)
- **moneyWealth.ts**: Everything you have (pure): everything, yearChange, yearTotals, accountCards, assumed, targetPlan, monthsTo, lasts, heldGroups
- **moneyTips.ts**: Suggestions (pure): which apply, in which order, and what you answered (`tips`)
- **sharedFiles.ts**: Statement PDFs shared from the phone, waiting in Cache Storage `money-shared`: takeShared (reads and empties it), forgetShared (on log out)
- **moneyActions.ts**: Money's writes that touch more than one list: typeBalance, placeMissing, saveMonth, explainMissing, answerTip, saveAbout, saveImport/undoImport, notABill, finishSetup; and loadMoneyData ("use client")
- **savingsMath.ts**: Every Savings number as pure functions (no "use client", `today` passed in): month totals and carry-forward, FD terms/value/interest/renewal check, rates after tax, FY interest, TDS and tax due, big expenses and what is kept for them, recurring paid state, the monthly plan, the growth table, `withFdValues`, `shareTotal`.
  Ignores orphans (snapshots with no holding, ticks with no recurring item) and files an unknown category under "other"
- **savingsAnalytics.ts**: Where savings are (`placesOf`: deposits by bank against `DEPOSIT_COVER`, the 5 L DICGC cover, the rest by kind), how soon they can be used (`liquidity`, `isLocked`), and `blendedReturn` (value-weighted after-tax rate)
- **moneyFamily.ts**: Parses the starter family from MONEY_MY_NAMES and MONEY_FAMILY (server only)
- **gpayStatement.ts**: Statement PDF reader (no PDF library), Google Pay rows, parseStatementPdf(); tested with src/test/gpayPdf.ts
- **paytmStatement.ts**: Paytm statement rows (year from the period, sign gives direction); same reader and test helper
