"use client";

import { useState } from "react";
import { MAX_NAME, MAX_TERM_MONTHS } from "@/lib/money/savingsLimits";
import { BUILT_IN_CATEGORIES, saveBalance, saveCategory, saveHolding, saveSnapshots, setSpendAccount, type FdTerms, type Holding, type SavingsCategory } from "@/lib/money/savings";
import { isLocked } from "@/lib/money/savingsAnalytics";
import { monthOf } from "@/lib/money/savingsMath";
import { formatAmount, parseAmount, parseRate } from "./savings/amount";
import { Btn, Chips, Field, SelectField, Switch } from "./ui";

const ONE: Record<string, string> = { fd: "Fixed deposit", "mutual-funds": "Mutual fund", "pf-ppf": "PF or PPF" };
export const kindName = (c: SavingsCategory) => (BUILT_IN_CATEGORIES.some((b) => b.id === c.id && b.name === c.name) ? (ONE[c.id] ?? c.name) : c.name);
const NEW_COLORS = ["#f87171", "#fb923c", "#a3e635", "#2dd4bf", "#38bdf8", "#818cf8", "#e879f9", "#fb7185"];
const text = (n: number | undefined) => (n === undefined ? "" : String(n));

// Add an account, or change one's details (archiving and deleting are on its page).
export function AccountForm({ holding, categories, today, onSaved }: { holding?: Holding; categories: SavingsCategory[]; today: string; onSaved: (id: string) => void }) {
  const fd = holding?.fd;
  const [name, setName] = useState(holding?.name ?? "");
  const [kind, setKind] = useState(holding ? (categories.some((c) => c.id === holding.categoryId) ? holding.categoryId : "other") : "bank");
  const [newKind, setNewKind] = useState<string | null>(null);
  const [worksOut, setWorksOut] = useState(holding ? !!fd : true);
  const [bank, setBank] = useState(holding?.bank ?? "");
  const [rate, setRate] = useState(text(holding?.rate));
  const [taxFree, setTaxFree] = useState(!!holding?.taxFree);
  const [worth, setWorth] = useState("");
  const [spend, setSpend] = useState(holding?.spend === "bank");
  const [deposit, setDeposit] = useState(fd ? formatAmount(fd.deposit) : "");
  const [fdRate, setFdRate] = useState(text(fd?.rates[0]?.rate));
  const [start, setStart] = useState(fd?.start ?? today);
  const [term, setTerm] = useState(text(fd?.termMonths));
  const [compounding, setCompounding] = useState<FdTerms["compounding"]>(fd?.compounding ?? "quarterly");
  const [payout, setPayout] = useState<FdTerms["payout"]>(fd?.payout ?? "cumulative");
  const [autoRenew, setAutoRenew] = useState(fd?.autoRenew ?? true);
  const [everyday, setEveryday] = useState(holding?.everyday === undefined ? "" : formatAmount(holding.everyday));
  const [locked, setLocked] = useState<boolean | null>(null); // as picked here; until then, what the account is
  const [error, setError] = useState("");
  const isFd = worksOut && (kind === "fd" || (!!fd && kind === holding!.categoryId));

  const isIn = isLocked({ ...(holding ?? { id: "", updatedAt: 0 }), name, categoryId: kind }, categories);
  const spends = !isFd && kind === "bank" && spend;

  const addKind = () => {
    const wanted = newKind!.trim();
    if (!wanted) return setNewKind(null);
    const have = categories.find((c) => c.name.toLowerCase() === wanted.toLowerCase());
    setKind(have?.id ?? saveCategory({ name: wanted, color: NEW_COLORS[categories.length % NEW_COLORS.length], order: categories.length }).id);
    setNewKind(null);
    setMade(have ? null : wanted);
  };
  const [made, setMade] = useState<string | null>(null); // a kind just added, until the page reads the list again

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Give the account a name.");
    const yearly = rate.trim() ? parseRate(rate) : undefined;
    const now = worth.trim() ? parseAmount(worth) : undefined;
    let terms: FdTerms | undefined;
    if (isFd) {
      const amount = parseAmount(deposit);
      const opening = parseRate(fdRate);
      const months = term.trim() ? Number(term) : undefined;
      if (!amount) return setError("Type the deposit, like 1,00,000.");
      if (opening === null) return setError("The rate is a number from 0 to 100, like 7.1.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start))) return setError("Pick the day it started.");
      if (months !== undefined && !(Number.isInteger(months) && months > 0 && months <= MAX_TERM_MONTHS)) return setError(`Months is a whole number, up to ${MAX_TERM_MONTHS}.`);
      const [first, ...later] = fd?.rates ?? [];
      terms = {
        deposit: amount,
        start,
        ...(months && { termMonths: months }),
        compounding,
        payout,
        autoRenew: holding?.renewedTo ? false : autoRenew,
        // The opening rate counts as confirmed once typed or changed; later entries stay unless they now start before the FD.
        rates: [{ from: start, rate: opening, confirmed: !first || first.rate !== opening || first.confirmed }, ...later.filter((x) => x.from > start)],
      };
    } else {
      if (yearly === null) return setError("The rate is a number from 0 to 100, like 7.1.");
      if (now === null) return setError("Type what it’s worth, like 50,000.");
    }
    const daily = spends && everyday.trim() ? parseAmount(everyday) : undefined;
    if (daily === null) return setError("Type the everyday part, like 25,000, or leave it blank.");
    const { rate: _r, fd: _f, bank: _b, taxFree: _t, everyday: _e, ...kept } = holding ?? ({} as Holding); // eslint-disable-line @typescript-eslint/no-unused-vars
    const saved = saveHolding({ ...kept, name: name.trim(), categoryId: kind, ...(bank.trim() && { bank: bank.trim() }), ...(taxFree && { taxFree: true }), ...(daily !== undefined && { everyday: daily }), ...(locked !== null && { locked }), ...(terms ? { fd: terms } : yearly !== undefined && { rate: yearly! }) });
    if (spend && !isFd) setSpendAccount(saved.id);
    if (now !== undefined && now !== null && !isFd) {
      if (spend) saveBalance(saved.id, now);
      else saveSnapshots(monthOf(today), { [saved.id]: now });
    }
    onSaved(saved.id);
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Name" value={name} maxLength={MAX_NAME} placeholder="City Bank FD" onChange={setName} />
      <div className="space-y-2.5">
        <h3 className="text-base font-extrabold">Kind</h3>
        <Chips label="Kind" value={kind} onChange={setKind} options={[...categories.map((c) => ({ id: c.id, label: kindName(c) })), ...(made && !categories.some((c) => c.id === kind) ? [{ id: kind, label: made }] : [])]} />
        {newKind === null ? (
          <Btn wide onClick={() => setNewKind("")}>New kind of my own</Btn>
        ) : (
          <div className="flex items-end gap-2">
            <div className="flex-1"><Field label="New kind" autoFocus value={newKind} maxLength={MAX_NAME} onChange={setNewKind} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKind(); } }} /></div>
            <Btn onClick={addKind}>Add kind</Btn>
          </div>
        )}
      </div>
      {(kind === "fd" || !!fd) && <Switch label="Work out its value for me" note="From the deposit, rate and dates, so you never type it" on={worksOut} onChange={setWorksOut} />}
      {isFd ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Deposit" inputMode="decimal" value={deposit} onChange={setDeposit} />
            <Field label="Rate a year (%)" inputMode="decimal" value={fdRate} onChange={setFdRate} />
            <Field label="Started" type="date" value={start} onChange={setStart} />
            <Field label="Months" inputMode="numeric" value={term} onChange={setTerm} note="Blank: no end" />
          </div>
          <div className="space-y-2.5">
            <h3 className="text-base font-extrabold">Interest</h3>
            <Chips label="Interest" value={payout} onChange={setPayout} options={[{ id: "cumulative", label: "Stays in the FD" }, { id: "monthly", label: "Paid monthly" }, { id: "quarterly", label: "Paid quarterly" }]} />
          </div>
          <SelectField label="Added up every" value={compounding} onChange={(v) => setCompounding(v as FdTerms["compounding"])}>
            <option value="monthly">Month</option>
            <option value="quarterly">Quarter</option>
            <option value="half-yearly">Half year</option>
            <option value="yearly">Year</option>
          </SelectField>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Rate a year (%)" inputMode="decimal" value={rate} onChange={setRate} note="Leave blank for funds and shares" />
          {!holding && <Field label="Worth now" inputMode="decimal" value={worth} onChange={setWorth} />}
        </div>
      )}
      <Field label="Bank" value={bank} maxLength={MAX_NAME} placeholder={isFd ? "City Bank" : ""} onChange={setBank} note="For the ₹5 lakh cover and TDS" />
      {isFd && (holding?.renewedTo ? <p className="text-sm text-bf-muted">Already renewed as a new FD, so this one can’t renew by itself.</p> : <Switch label="Renews by itself" on={autoRenew} onChange={setAutoRenew} />)}
      {!isFd && kind === "bank" && holding?.spend !== "bank" && <Switch label="I spend from this account" note="Its balance is what “free to spend” starts from" on={spend} onChange={setSpend} />}
      {spends && <Field label="Everyday part" inputMode="decimal" value={everyday} onChange={setEveryday} placeholder="25,000" note="Only if your bank moves the rest into a sweep-in FD. What is over this isn’t counted as spending money. Leave it blank if there is no sweep-in FD." />}
      {!isFd && kind !== "bank" && <Switch label="Locked until I’m older" note="NPS, PF, PPF: you can’t use it for years" on={locked ?? isIn} onChange={setLocked} />}
      <Switch label="Tax-free" note="PPF and the like" on={taxFree} onChange={setTaxFree} />
      {error && <p role="alert" className="text-sm text-bf-late">{error}</p>}
      <Btn look="main" wide type="submit">{holding ? "Save" : "Add"}</Btn>
    </form>
  );
}
