import { MAX_AMOUNT } from "@/lib/money/savingsLimits";
// Amounts typed or shown in Indian format ("3,21,560").

/** Read typed text as a non-negative amount: commas, spaces and ₹ are ignored; anything else is null. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[₹,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) && Number(clean) <= MAX_AMOUNT ? Number(clean) : null;
}

/** An amount as editable text with Indian digit grouping. */
export const formatAmount = (n: number): string => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** A rate typed as a percent: null unless it is a number from 0 to 100. */
export const parseRate = (text: string): number | null => {
  const n = Number(text.trim());
  return text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};
