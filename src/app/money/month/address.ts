"use client";

import { useEffect, useState } from "react";
import { ME, monthOf, peopleOf } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import { FAMILY } from "@/lib/money/moneyPlan";
import { ALL } from "@/lib/money/moneySpend";

// Which month and whose spending the Spending pages show: ?month=YYYY-MM, nothing for this one, and whose after the #,
// which a browser keeps to itself (a member's id is made from their name).
export type Seen = { month: string; who: string };

export const spendingLink = (path: string, { month, who }: Seen, now: string) => `${path}${month === now ? "" : `?month=${month}`}${who === ALL ? "" : `#${encodeURIComponent(who)}`}`;

const read = () => {
  const m = new URLSearchParams(window.location.search).get("month");
  let who = "";
  try { who = decodeURIComponent(window.location.hash.slice(1)); } catch { /* not one of ours */ }
  return { month: m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : "", who };
};

// Read in an effect: the first render has no address. `go` shows another month or person, and puts it in the address.
export function useSeen(): { seenIn: (data: MoneyData) => Seen & { now: string; past: boolean }; go: (to: Seen, now: string) => void } {
  const [at, setAt] = useState({ month: "", who: "" });
  useEffect(() => {
    const again = () => setAt(read());
    again();
    window.addEventListener("popstate", again);
    window.addEventListener("hashchange", again);
    return () => {
      window.removeEventListener("popstate", again);
      window.removeEventListener("hashchange", again);
    };
  }, []);
  return {
    seenIn: (data) => {
      const now = monthOf(data.today);
      const month = at.month && at.month <= now ? at.month : now;
      const known = [FAMILY, ME, ...peopleOf(data.settings).map((p) => p.id)];
      return { month, now, past: month < now, who: known.includes(at.who) ? at.who : ALL };
    },
    go: (to, now) => {
      setAt(to);
      window.history.replaceState(null, "", spendingLink(window.location.pathname, to, now));
    },
  };
}
