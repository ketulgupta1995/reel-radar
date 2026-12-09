"use client";

import { useState } from "react";
import Link from "next/link";
import { MAX_NAME, MAX_TERM_MONTHS } from "@/lib/savingsLimits";
import { archiveHolding, deleteHolding, saveHolding, type FdTerms, type Holding, type SavingsCategory } from "@/lib/savings";
import { CHIP, FIELD, Sheet } from "../shared";
import { formatAmount, parseAmount, parseRate } from "./amount";

const COMPOUNDING: FdTerms["compounding"][] = ["quarterly", "monthly", "half-yearly", "yearly"];
const PAYOUT: FdTerms["payout"][] = ["cumulative", "monthly", "quarterly"];
const rateText = (n: number | undefined) => (n === undefined ? "" : String(n));

function Switch({ label, on, onChange, disabled = false }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm disabled:opacity-50"
    >
      <span>{label}</span>
      <span aria-hidden className={`${CHIP} ${on ? "border-gold/50 bg-gold/15 text-gold" : "border-white/10 text-white/55"}`}>
        {on ? "On" : "Off"}
      </span>
    </button>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs text-white/60">
      {label}
      <span className="mt-1 block text-sm text-white">{children}</span>
    </label>
  );
}

// Add a holding, or edit one (with Archive and Delete). `onChanged` runs after any write.
export function HoldingSheet({
  holding,
  categories,
  today,
  onClose,
  onChanged,
}: {
  holding?: Holding;
  categories: SavingsCategory[];
  today: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const fd = holding?.fd;
  const [name, setName] = useState(holding?.name ?? "");
  // A holding whose category is gone shows (and saves) as "other"; a new one starts as Bank, or FD once the switch is on.
  const [categoryId, setCategoryId] = useState(holding ? (categories.some((c) => c.id === holding.categoryId) ? holding.categoryId : "other") : "bank");
  const [picked, setPicked] = useState(!!holding);
  const [bank, setBank] = useState(holding?.bank ?? "");
  const [rate, setRate] = useState(rateText(holding?.rate));
  const [taxFree, setTaxFree] = useState(holding?.taxFree ?? false);
  const [isFd, setIsFd] = useState(!!fd);
  const [deposit, setDeposit] = useState(fd ? formatAmount(fd.deposit) : "");
  const [fdRate, setFdRate] = useState(rateText(fd?.rates[0]?.rate));
  const [start, setStart] = useState(fd?.start ?? today);
  const [term, setTerm] = useState(fd?.termMonths ? String(fd.termMonths) : "");
  const [compounding, setCompounding] = useState<FdTerms["compounding"]>(fd?.compounding ?? "quarterly");
  const [payout, setPayout] = useState<FdTerms["payout"]>(fd?.payout ?? "cumulative");
  const [autoRenew, setAutoRenew] = useState(fd?.autoRenew ?? true);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const submit = () => {
    if (!name.trim()) return setError("Give the holding a name.");
    const rateValue = rate.trim() === "" ? undefined : parseRate(rate);
    if (!isFd && rateValue === null) return setError("The rate must be a number from 0 to 100.");
    let terms: FdTerms | undefined;
    if (isFd) {
      const amount = parseAmount(deposit);
      const fdRateValue = parseRate(fdRate);
      const months = term.trim() === "" ? undefined : Number(term);
      if (!amount) return setError("Enter the deposit amount.");
      if (fdRateValue === null) return setError("The interest rate must be a number from 0 to 100.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start))) return setError("Enter the start date.");
      if (months !== undefined && !(Number.isInteger(months) && months > 0 && months <= MAX_TERM_MONTHS)) return setError(`The term must be a whole number of months, up to ${MAX_TERM_MONTHS}.`);
      const [first, ...later] = fd?.rates ?? [];
      const confirmed = !first || first.rate !== fdRateValue || first.confirmed;
      terms = {
        deposit: amount,
        start,
        ...(months && { termMonths: months }),
        compounding,
        payout,
        autoRenew: holding?.renewedTo ? false : autoRenew,
        // The opening rate counts as confirmed once typed or changed; later entries stay unless they now start before the FD.
        rates: [{ from: start, rate: fdRateValue, confirmed }, ...later.filter((x) => x.from > start)],
      };
    }
    saveHolding({
      ...(holding && { id: holding.id }),
      name: name.trim(),
      categoryId,
      ...(bank.trim() && { bank: bank.trim() }),
      ...(taxFree && { taxFree: true }),
      ...(holding?.archivedMonth && { archivedMonth: holding.archivedMonth }),
      ...(holding?.renewedTo && { renewedTo: holding.renewedTo }),
      ...(!isFd && rateValue !== undefined && rateValue !== null && { rate: rateValue }),
      ...(terms && { fd: terms }),
    });
    onChanged();
    onClose();
  };

  return (
    <Sheet title={holding ? "Edit holding" : "Add holding"} onClose={onClose}>
      <div className="space-y-3">
        {holding && (
          <Link href={`/money/savings/holding/${holding.id}`} className="flex min-h-11 items-center text-sm text-gold">
            Open the full page (rates, tax, history) →
          </Link>
        )}
        <Labelled label="Name">
          <input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} className={`${FIELD} w-full`} placeholder="e.g. SBI FD" />
        </Labelled>
        <Labelled label="Category">
          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPicked(true);
            }} className={`${FIELD} w-full bg-panel`}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Labelled>
        <Labelled label="Bank (optional)">
          <input value={bank} maxLength={MAX_NAME} onChange={(e) => setBank(e.target.value)} className={`${FIELD} w-full`} placeholder="Groups FDs for the tax estimate" />
        </Labelled>
        <Switch
          label="This is an FD"
          on={isFd}
          onChange={(on) => {
            setIsFd(on);
            if (!picked) setCategoryId(on ? "fd" : "bank");
          }}
        />
        {isFd ? (
          <div className="space-y-3 rounded-2xl border border-white/10 p-3">
            <Labelled label="Deposit (₹)">
              <input inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} />
            </Labelled>
            <Labelled label="Opening rate (% a year)">
              <input inputMode="decimal" value={fdRate} onChange={(e) => setFdRate(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} />
            </Labelled>
            <Labelled label="Start date">
              <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className={`${FIELD} w-full`} />
            </Labelled>
            <Labelled label="Term in months (optional)">
              <input inputMode="numeric" value={term} onChange={(e) => setTerm(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} placeholder="Blank keeps compounding" />
            </Labelled>
            <Labelled label="Compounding">
              <select value={compounding} onChange={(e) => setCompounding(e.target.value as FdTerms["compounding"])} className={`${FIELD} w-full bg-panel`}>
                {COMPOUNDING.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Labelled>
            <Labelled label="Payout">
              <select value={payout} onChange={(e) => setPayout(e.target.value as FdTerms["payout"])} className={`${FIELD} w-full bg-panel`}>
                {PAYOUT.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Labelled>
            <Switch label="Auto-renew" on={autoRenew && !holding?.renewedTo} onChange={setAutoRenew} disabled={!!holding?.renewedTo} />
            {holding?.renewedTo && <p className="text-xs text-white/60">Already renewed as a new FD, so this one can&apos;t renew itself (it would count twice).</p>}
          </div>
        ) : (
          <Labelled label="Rate (% a year, optional)">
            <input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={`${FIELD} w-full text-right tabular-nums`} />
          </Labelled>
        )}
        <Switch label="Tax-free (PPF and the like)" on={taxFree} onChange={setTaxFree} />
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button onClick={submit} className="min-h-11 w-full rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-ink">
          Save holding
        </button>
        {holding && !confirming && (
          <div className="flex gap-2">
            <button
              onClick={() => {
                archiveHolding(holding.id);
                onChanged();
                onClose();
              }}
              className="min-h-11 flex-1 rounded-xl border border-white/15 px-4 text-sm text-white/80"
            >
              Archive
            </button>
            <button onClick={() => setConfirming(true)} className="min-h-11 flex-1 rounded-xl border border-red-400/40 px-4 text-sm text-red-300">
              Delete…
            </button>
          </div>
        )}
        {holding && confirming && (
          <div className="space-y-2 rounded-2xl border border-red-400/40 p-3 text-sm">
            <p>Delete {holding.name} and all its recorded values? This can&apos;t be undone.</p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  deleteHolding(holding.id);
                  onChanged();
                  onClose();
                }}
                className="min-h-11 flex-1 rounded-xl bg-red-500 px-4 font-semibold text-white"
              >
                Delete for good
              </button>
              <button onClick={() => setConfirming(false)} className="min-h-11 flex-1 rounded-xl border border-white/15 px-4 text-white/80">
                Keep it
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
