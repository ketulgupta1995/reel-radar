import type { Txn } from "@/lib/money/money";

// "What it was", as the forms offer it; "saved" is a transfer into your own savings.
export type What = "spend" | "refund" | "income" | "settlement" | "saved" | "transfer";
export const WHATS: { id: What; label: string }[] = [
  { id: "spend", label: "Spent" },
  { id: "refund", label: "Refund" },
  { id: "income", label: "Income" },
  { id: "settlement", label: "Paid back" },
  { id: "saved", label: "Moved to savings" },
  { id: "transfer", label: "Don’t count" },
];
export const whatOf = (t: Txn): What => (t.kind === "transfer" && t.saved ? "saved" : t.kind);
// The fields a choice sets. A transfer needs to know which way the money went, to move the bank balance.
export const asKind = (w: What, dir: Txn["dir"] = "out"): Pick<Txn, "kind" | "saved" | "dir"> => (w === "saved" ? { kind: "transfer", saved: true, dir } : { kind: w, saved: undefined, dir: w === "transfer" ? dir : undefined });
