"use client";

import { useState } from "react";
import { typeBalance } from "@/lib/moneyActions";
import { parseAmount } from "./savings/amount";
import { Btn, Field } from "./ui";

// Type what an account holds now and save it.
export function BalanceBox({ kind, label, note, button, onSaved }: { kind: "bank" | "cash"; label: string; note?: string; button: string; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      className="flex flex-col gap-3"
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
      <Field label={label} note={note} inputMode="decimal" value={text} onChange={setText} error={bad ? "Type the amount, like 80,300." : undefined} />
      <Btn look="main" wide type="submit" disabled={!text.trim()}>{button}</Btn>
    </form>
  );
}
