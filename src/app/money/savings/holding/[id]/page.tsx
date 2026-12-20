"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  archiveHolding,
  deleteHolding,
  inflation,
  loadSavings,
  renewHolding,
  syncSavings,
  taxSlab,
  unarchiveHolding,
  useSavingsSync,
  type Holding,
  type SavingsDoc,
} from "@/lib/savings";
import {
  afterTax,
  categoryOf,
  fdReport,
  holdingHistory,
  monthOf,
  rateBars,
  rateHistory,
  realGap,
  renewalPrompts,
  taxRate,
  tdsNote,
  TDS_LIMIT,
  type FdReport,
} from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";
import { CARD, FIELD, MoneyShell, formatMonth, inr } from "../../../shared";
import { HoldingSheet } from "../../HoldingSheet";
import { RenewalCheck } from "../../RenewalCheck";
import { parseRate } from "../../amount";
import { Label, Pct, RatesCard, longDate } from "../../parts";
import { MoneyIcon } from "../../../MoneyIcon";

const pct2 = (n: number) => `${n.toFixed(2)}%`;
const signed = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(2)}%`;

function Stat({
  label,
  children,
  tone = "",
}: {
  label: string;
  children: ReactNode;
  tone?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl bg-bf-ink/[.04] p-3">
      <p className="text-xs text-bf-ink/60">{label}</p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${tone}`}>
        {children}
      </p>
    </div>
  );
}

function Row({
  label,
  children,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 text-sm ${strong ? "font-bold" : ""}`}
    >
      <span>{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  );
}

export default function HoldingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [doc, setDoc] = useState<SavingsDoc | null>(null);
  const [today, setToday] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const reload = useCallback(() => setDoc(loadSavings()), []);

  useEffect(() => {
    setToday(getTodayDate());
    reload();
    syncSavings().then((changed) => {
      if (changed) reload();
    });
  }, [reload]);
  useSavingsSync(reload);

  if (!doc || !today) return <MoneyShell active="savings" />;
  const holding = doc.holdings.find((h) => h.id === id);
  if (!holding) {
    return (
      <MoneyShell active="savings" wide={false}>
        <section className={`${CARD} text-center`}>
          <h1 className="font-semibold">Holding not found</h1>
          <p className="mb-4 mt-1 text-sm text-bf-ink/60">
            It may have been deleted.
          </p>
          <Link href="/money/savings" className="inline-flex min-h-11 items-center text-gold">
            Back to savings
          </Link>
        </section>
      </MoneyShell>
    );
  }

  const slab = taxSlab();
  const rateOfTax = taxRate(slab);
  const infl = inflation();
  const month = monthOf(today);
  const report = fdReport(holding, today, rateOfTax, infl);
  const category = doc.categories.find(
    (c) => c.id === categoryOf(holding, doc.categories),
  );
  const history = holdingHistory(holding, doc.snapshots, today);
  const prompts =
    holding.fd && !holding.archivedMonth
      ? renewalPrompts([holding], month)
      : [];
  const archived = !!holding.archivedMonth;
  const renewedTo = holding.renewedTo
    ? doc.holdings.find((h) => h.id === holding.renewedTo)
    : undefined;

  const doArchive = () => {
    archiveHolding(holding.id);
    reload();
  };
  const doRenew = (rate: number) => {
    const next = renewHolding(holding.id, today, rate);
    if (next) return router.push(`/money/savings/holding/${next.id}`);
    setNotice(
      "Couldn't renew: this FD is no longer matured, or was already renewed.",
    );
    reload();
  };
  const doDelete = () => {
    deleteHolding(holding.id);
    router.push("/money/savings");
  };

  return (
    <MoneyShell active="savings">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/money/savings"
            aria-label="Back to savings"
            className="flex h-11 w-9 items-center text-gold"
          >
            <MoneyIcon name="back" size={24} />
          </Link>
          <h1 className="min-w-0 truncate text-[28px] font-black leading-tight tracking-tight [font-stretch:112%] lg:text-4xl">
            {holding.name}
          </h1>
          {holding.fd && !archived && (
            <span
              className={`rounded-lg border px-2 py-0.5 text-xs ${holding.fd.autoRenew ? "border-emerald-300/50 text-emerald-300" : "border-bf-ink/20 text-bf-ink/70"}`}
            >
              {holding.fd.autoRenew ? "Auto-renews" : "No auto-renew"}
            </span>
          )}
          {archived && (
            <span className="rounded-lg border border-bf-ink/20 px-2 py-0.5 text-xs text-bf-ink/70">
              Archived after {formatMonth(holding.archivedMonth!)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setEditing(true)}
            className="min-h-11 rounded-xl border border-bf-line px-4 text-sm"
          >
            Edit details
          </button>
          {archived && renewedTo ? null : archived ? (
            <button
              onClick={() => {
                unarchiveHolding(holding.id);
                reload();
              }}
              className="min-h-11 rounded-xl border border-bf-line px-4 text-sm"
            >
              Unarchive
            </button>
          ) : (
            <button
              onClick={doArchive}
              className="min-h-11 rounded-xl border border-bf-line px-4 text-sm"
            >
              Archive
            </button>
          )}
          <button
            onClick={() => setConfirming(true)}
            className="min-h-11 rounded-xl border border-red-400/40 px-4 text-sm text-red-300"
          >
            Delete…
          </button>
        </div>
      </div>

      {renewedTo && (
        <p className="text-sm text-bf-ink/70">
          Renewed as{" "}
          <Link
            href={`/money/savings/holding/${renewedTo.id}`}
            className="text-gold"
          >
            {renewedTo.name}
          </Link>
          . This one is kept for its history.
        </p>
      )}
      {notice && (
        <p role="alert" className="text-sm text-red-400">
          {notice}
        </p>
      )}

      {confirming && (
        <div
          role="alertdialog"
          aria-label="Delete holding"
          className="space-y-2 rounded-2xl border border-red-400/40 p-4 text-sm"
        >
          <p>
            Delete {holding.name} and all its recorded values? This can&apos;t
            be undone.
          </p>
          <div className="flex gap-2">
            <button
              onClick={doDelete}
              className="min-h-11 rounded-xl bg-red-500 px-4 font-semibold text-bf-ink"
            >
              Delete for good
            </button>
            <button
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-xl border border-bf-line px-4 text-bf-ink/80"
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      {prompts.map((p) => (
        <RenewalCheck key={p.date} prompt={p} onDone={reload} />
      ))}

      {report && holding.fd ? (
        <FdBody
          holding={holding}
          report={report}
          doc={doc}
          today={today}
          slab={slab}
          infl={infl}
          rateOfTax={rateOfTax}
          archived={archived}
          onRenew={doRenew}
          onArchive={doArchive}
        />
      ) : (
        <section aria-label="Details" className={`${CARD} space-y-3`}>
          <Label>Details</Label>
          <Row label="Category">{category?.name}</Row>
          {holding.bank && <Row label="Bank">{holding.bank}</Row>}
          <Row label="Rate">
            {holding.rate === undefined ? "—" : `${holding.rate}%`}
          </Row>
          {holding.rate !== undefined && (
            <>
              <Row
                label={
                  holding.taxFree
                    ? "After tax (tax-free)"
                    : `After ${+(slab * 1.04).toFixed(2)}% tax`
                }
              >
                {pct2(afterTax(holding.rate, rateOfTax, holding.taxFree))}
              </Row>
              <RealGap
                value={history[0]?.value ?? 0}
                after={afterTax(holding.rate, rateOfTax, holding.taxFree)}
                infl={infl}
              />
            </>
          )}
          <Row label="Tax-free">{holding.taxFree ? "Yes" : "No"}</Row>
        </section>
      )}

      {holding.rate !== undefined && !holding.fd && (
        <RatesCard
          bars={rateBars(doc.holdings, today, rateOfTax)}
          inflation={infl}
          slab={slab}
          highlight={holding.id}
        />
      )}

      <section aria-label="Monthly history" className={`${CARD} space-y-2`}>
        <Label>Month by month</Label>
        {history.length === 0 ? (
          <p className="text-sm text-bf-ink/60">
            Nothing recorded yet.{" "}
            <Link
              href={`/money/savings/update?month=${month}`}
              className="text-gold"
            >
              Record {formatMonth(month)}
            </Link>
          </p>
        ) : (
          <ul className="divide-y divide-bf-line/60">
            {history.map((r) => (
              <li
                key={r.month}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <span className="text-bf-ink/70">{formatMonth(r.month)}</span>
                <span className="flex items-center gap-3 tabular-nums">
                  <span className="w-20 text-right text-xs">
                    <Pct change={r.change} />
                  </span>
                  <span className="w-28 text-right">{inr(r.value)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing && (
        <HoldingSheet
          holding={holding}
          categories={doc.categories}
          today={today}
          onClose={() => setEditing(false)}
          onChanged={reload}
        />
      )}
    </MoneyShell>
  );
}

function RealGap({
  value,
  after,
  infl,
}: {
  value: number;
  after: number;
  infl: number;
}) {
  const gap = realGap(value, after, infl);
  return (
    <Row label={`Against inflation ${infl}%`}>
      <span className={gap.pct < 0 ? "text-rose-300" : "text-emerald-300"}>
        {gap.pct < 0 ? "▼" : "▲"} {signed(gap.pct)}
        {value > 0 && ` (${inr(Math.round(gap.rupees))} a year)`}
      </span>
    </Row>
  );
}

function FdBody({
  holding,
  report: r,
  doc,
  today,
  slab,
  infl,
  rateOfTax,
  archived,
  onRenew,
  onArchive,
}: {
  holding: Holding;
  report: FdReport;
  doc: SavingsDoc;
  today: string;
  slab: number;
  infl: number;
  rateOfTax: number;
  archived: boolean;
  onRenew: (rate: number) => void;
  onArchive: () => void;
}) {
  const fd = holding.fd!;
  const note = tdsNote(doc.holdings, holding, today);
  const rows = rateHistory(fd, today);
  const rows$ = (n: number) => inr(Math.round(n));
  const [renewRate, setRenewRate] = useState(String(r.rate));
  const [rateError, setRateError] = useState("");
  const renew = () => {
    const n = parseRate(renewRate);
    if (n === null) return setRateError("Enter a rate from 0 to 100.");
    onRenew(n);
  };
  return (
    <>
      <section
        aria-label="Value now"
        className={`flex flex-wrap items-end gap-x-8 gap-y-4 rounded-2xl bg-bf-s1 p-5 sm:p-6`}
      >
        <div>
          <Label>Value now</Label>
          <p
            className="mt-1.5 text-4xl font-bold tabular-nums sm:text-5xl"
            data-testid="fd-value"
          >
            {rows$(r.value)}
          </p>
          <p className="mt-1 text-[13px] text-bf-ink/60">
            Term {r.termNo}, from {longDate(r.termStart)} · deposited{" "}
            {rows$(fd.deposit)} on {longDate(fd.start)}
          </p>
        </div>
        <div>
          <Label>Interest rate</Label>
          <p
            className="mt-1.5 text-3xl font-bold tabular-nums"
            data-testid="fd-rate"
          >
            {r.rate}%
          </p>
        </div>
        <div>
          <Label>
            {holding.taxFree
              ? "After tax (tax-free)"
              : `After ${+(slab * 1.04).toFixed(2)}% tax`}
          </Label>
          <p
            className="mt-1.5 text-3xl font-bold tabular-nums text-gold"
            data-testid="fd-after"
          >
            {pct2(r.afterRate)}
          </p>
        </div>
        <div>
          <Label>vs inflation {infl}%</Label>
          <p
            className={`mt-1.5 text-3xl font-bold tabular-nums ${r.gap.pct < 0 ? "text-rose-300" : "text-emerald-300"}`}
            data-testid="fd-gap"
          >
            {r.gap.pct < 0 ? "▼" : "▲"} {signed(r.gap.pct)}
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-bf-ink/60">
            {r.gap.rupees < 0 ? "−" : "+"}
            {rows$(Math.abs(r.gap.rupees))} a year
          </p>
        </div>
      </section>

      {r.matured && !archived && (
        <section aria-label="Matured" className={`${CARD} space-y-3`}>
          <p className="text-sm">
            Matured on {longDate(r.matured)} at{" "}
            <span className="font-semibold tabular-nums">{rows$(r.value)}</span>
            . Renew it for another term, or archive it once the money has moved.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-bf-ink/70">
              New rate (%)
              <input
                inputMode="decimal"
                value={renewRate}
                onChange={(e) => {
                  setRenewRate(e.target.value);
                  setRateError("");
                }}
                className={`${FIELD} w-24 text-right tabular-nums`}
              />
            </label>
            <button
              onClick={renew}
              className="min-h-11 rounded-xl bg-gold px-5 text-sm font-semibold text-bf-ontag"
            >
              Renew
            </button>
            <button
              onClick={onArchive}
              className="min-h-11 rounded-xl border border-bf-line px-5 text-sm"
            >
              Archive
            </button>
          </div>
          {rateError && (
            <p role="alert" className="text-sm text-red-400">
              {rateError}
            </p>
          )}
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <div className="space-y-5">
          <section aria-label="This term" className={`${CARD} space-y-3`}>
            <Label>
              {r.end
                ? `This term, to ${longDate(r.end.date)}`
                : "This term (no end date)"}
            </Label>
            <div className="grid grid-cols-3 gap-2.5">
              <Stat label="Interest a year">{rows$(r.interestYear)}</Stat>
              <Stat label="Tax on it" tone="text-rose-300">
                − {rows$(r.tax)}
              </Stat>
              <Stat label="You keep">{rows$(r.keep)}</Stat>
            </div>
            {r.end && (
              <>
                <Row label="At term end, before tax">{rows$(r.end.before)}</Row>
                <Row label="At term end, after tax" strong>
                  <span className="text-gold">{rows$(r.end.after)}</span>
                </Row>
              </>
            )}
            {!holding.taxFree && !r.matured && (
              <p
                data-testid="tds-note"
                className="rounded-xl bg-bf-ink/[.04] px-3 py-2.5 text-xs leading-relaxed text-bf-ink/60"
              >
                {note.likely
                  ? `TDS likely at ${note.bank}: your interest there is about ${rows$(note.annual)} a year, over ${inr(TDS_LIMIT)}. TDS is an advance on the same tax, not extra.`
                  : `No TDS expected: your interest at ${note.bank} is about ${rows$(note.annual)} a year, under ${inr(TDS_LIMIT)}. TDS is an advance on the same tax, not extra.`}
              </p>
            )}
          </section>

          <section aria-label="Rate history" className={`${CARD} space-y-3`}>
            <Label>Rate history</Label>
            {rows.map((x) => (
              <div
                key={x.date}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="tabular-nums text-bf-ink/60">
                  {longDate(x.date)} · {x.label}
                </span>
                <span className="tabular-nums">
                  {rows$(x.principal)} at {x.rate}%{" "}
                  {x.pending && (
                    <span
                      role="img"
                      aria-label="rate not confirmed"
                      className="text-gold"
                    >
                      ?
                    </span>
                  )}
                </span>
              </div>
            ))}
            {fd.rates.length > 1 && (
              <p className="text-xs text-bf-ink/60">
                Confirmed changes:{" "}
                {fd.rates
                  .slice(1)
                  .map((x) => `${x.rate}% from ${longDate(x.from)}`)
                  .join(", ")}
              </p>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section aria-label="Details" className={`${CARD} space-y-3`}>
            <Label>Details</Label>
            <Row label="Deposited">{rows$(fd.deposit)}</Row>
            <Row label="Opening rate">{fd.rates[0]?.rate}%</Row>
            <Row label="Started">{longDate(fd.start)}</Row>
            <Row label="Term">
              {fd.termMonths ? `${fd.termMonths} months` : "No end"}
            </Row>
            <Row label="Compounding">{fd.compounding}</Row>
            <Row label="Payout">{fd.payout}</Row>
            {holding.bank && <Row label="Bank">{holding.bank}</Row>}
            <Row label="Auto-renew">{fd.autoRenew ? "On" : "Off"}</Row>
            <Row label="Tax-free">{holding.taxFree ? "On" : "Off"}</Row>
          </section>
          <RatesCard
            bars={rateBars(doc.holdings, today, rateOfTax)}
            inflation={infl}
            slab={slab}
            highlight={holding.id}
          />
        </div>
      </div>
    </>
  );
}
