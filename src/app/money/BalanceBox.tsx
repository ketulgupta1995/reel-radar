"use client";

import { useState } from "react";
import { typeBalance } from "@/lib/money/moneyActions";
import { parseAmount } from "./savings/amount";
import { Btn, Field } from "./ui";

// Type what an account holds now and save it. `inline`: the button beside the box.
export function BalanceBox({ kind, label, note, button, inline = false, onSaved }: { kind: "bank" | "cash"; label: string; note?: string; button: string; inline?: boolean; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      className={inline ? "flex items-start gap-2" : "flex flex-col gap-3"}
      onSubmit={(e) => {
        e.preventDefault();
        const n = parseAmount(text);
        if (n === null) return setBad(true);
        typeBalance(kind, n);
        setText("");
        setBad(false);
        onSaved();
      }}
    >
      <div className="min-w-0 flex-1"><Field label={label} note={note} placeholder={inline ? "₹" : undefined} inputMode="decimal" value={text} onChange={setText} error={bad ? "Type the amount, like 80,300." : undefined} /></div>
      <span className={inline ? "mt-[22px]" : "contents"}><Btn look="main" wide={!inline} type="submit" disabled={!text.trim()}>{button}</Btn></span>
    </form>
  );
}
