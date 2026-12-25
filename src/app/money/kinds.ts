import { ME, type CategoryId, type Txn } from "@/lib/money/money";
import { FAMILY } from "@/lib/money/moneyPlan";

// "What it was", as the forms offer it; "saved" is a transfer into your own savings.
export type What = "spend" | "refund" | "income" | "saved" | "transfer";
export const WHATS: { id: What; label: string }[] = [
  { id: "spend", label: "Spent" },
  { id: "refund", label: "Refund" },
  { id: "income", label: "Income" },
  { id: "saved", label: "Moved to savings" },
  { id: "transfer", label: "Don’t count" },
];
export const whatOf = (t: Txn): What => (t.kind === "settlement" ? "spend" : t.kind === "transfer" && t.saved ? "saved" : t.kind); // money sent to family is spending on them
// The fields a choice sets. A transfer needs to know which way the money went, to move the bank balance.
export const asKind = (w: What, dir: Txn["dir"] = "out"): Pick<Txn, "kind" | "saved" | "dir"> => (w === "saved" ? { kind: "transfer", saved: true, dir } : { kind: w, saved: undefined, dir: w === "transfer" ? dir : undefined });

// The fields a payment of yours gets for whom it was: FAMILY, a member's id or ME. "Money sent" to a member is a settlement,
// which is what a statement makes of it too.
export function forWhom(who: string, w: What, category: CategoryId, dir?: Txn["dir"]): Pick<Txn, "kind" | "saved" | "dir" | "personId" | "home" | "member"> {
  const member = who !== ME && who !== FAMILY;
  if (w === "spend" && category === "family" && member) return { kind: "settlement", saved: undefined, dir: undefined, personId: who, home: undefined, member: undefined };
  const spending = w === "spend" || w === "refund";
  return { ...asKind(w, dir), personId: ME, home: spending ? who !== ME : undefined, member: spending && member ? who : undefined };
}
