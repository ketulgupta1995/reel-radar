"use client";

import { useState } from "react";
import { confirmFdRate } from "@/lib/savings";
import type { RenewalPrompt } from "@/lib/savingsMath";
import { FIELD } from "../shared";
import { parseRate } from "./amount";
import { longDate } from "./parts";

// "SBI FD renewed on 14 Dec 2026. Still 7.0%?" (spec §7.2). Yes keeps the rate; a typed new rate
// replaces it. Either adds a confirmed rate entry, so the prompt goes away.
export function RenewalCheck({ prompt, onDone }: { prompt: RenewalPrompt; onDone: () => void }) {
  const [rate, setRate] = useState("");
  const [error, setError] = useState("");
  const confirm = (value: number) => {
    confirmFdRate(prompt.holdingId, prompt.date, value);
    onDone();
  };
  const saveNew = () => {
    const n = parseRate(rate);
    if (n === null) return setError("Enter a rate from 0 to 100.");
    confirm(n);
  };
  return (
    <div role="group" aria-label={`${prompt.name} renewal`} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-gold/30 bg-gold/[.08] px-4 py-3 text-sm">
      <span className="min-w-0 flex-1 basis-60">
        {prompt.name} renewed on {longDate(prompt.date)}. Still <span className="tabular-nums">{prompt.rate}%</span>?
      </span>
      <button onClick={() => confirm(prompt.rate)} className="min-h-11 rounded-xl bg-gold px-4 font-semibold text-bf-ontag">
        Yes
      </button>
      <label className="flex items-center gap-2">
        <span className="sr-only">New rate</span>
        <input
          inputMode="decimal"
          placeholder="New rate %"
          value={rate}
          onChange={(e) => {
            setRate(e.target.value);
            setError("");
          }}
          className={`${FIELD} w-28 text-right tabular-nums`}
        />
      </label>
      <button onClick={saveNew} className="min-h-11 rounded-xl border border-bf-ink/20 px-4">
        Save
      </button>
      {error && (
        <p role="alert" className="basis-full text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
