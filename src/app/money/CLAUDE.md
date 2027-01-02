# Money

Pages: `src/app/money/`. Logic: `src/lib/money/`. Tests while working: `npm run test:money`.

## Always

- **Every change needs the security check** in the root `CLAUDE.md` ("Money security review"), with its result reported.
- The GitHub repo is public: no real names, amounts, account numbers or statement rows in code, tests or docs. Tests use `src/test/money.ts`, `moneyPage.tsx` and `gpayPdf.ts`.
- Numbers are worked out only in `lib/money/` (`moneyNow`, `moneyPlan`, `moneyWealth`, `moneyTips`, `savingsMath`, `savingsAnalytics`). Pages display them.
- Amounts are positive rupees; `kind` says what they count toward.
- Transactions are one doc per month. Imported rows use the id `gpay:<UPI id>`, which stops duplicates.
- Statements and restored backups are untrusted: check their shape and size, and show their text as text only.
- Don't put a person's id or name in a path or query.

## Read when the task touches it

- `docs/money/screens.md`: Now, Spending, Your money, update, plan, suggestions, target, what if, start fresh
- `docs/money/payments.md`: payments, categories, sorting, family, import, backup and restore
- `docs/money/savings.md`: the savings doc: holdings, monthly snapshots, big expenses, bills
- `docs/money/files.md`: what each file is for
