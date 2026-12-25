"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { seedFamily, syncMoney, useMoneySync } from "@/lib/money";
import { loadMoneyData } from "@/lib/moneyActions";
import { syncSavings, useSavingsSync } from "@/lib/savings";
import type { MoneyData } from "@/lib/moneyNow";
import { setAmountsHidden } from "./format";

// A payment added from the + in the bar isn't the page's own doing: this tells every open useMoney to read again.
const watching = new Set<() => void>();
export const moneyChanged = () => watching.forEach((f) => f());

// Everything a Money screen shows comes from one read of this browser's copy, again after each change, each sync and
// each return to the tab (the day may have turned). `synced`: the first sync has finished or failed.
export function useMoney(): { data: MoneyData | null; reload: () => void; synced: boolean; hidden: boolean } {
  const [data, setData] = useState<MoneyData | null>(null);
  const [synced, setSynced] = useState(false);
  const reload = useCallback(() => setData(loadMoneyData()), []);
  const { hidden } = useHidden();
  useEffect(() => {
    reload();
    let live = true;
    void (async () => {
      const [money] = await Promise.all([syncMoney(), syncSavings()]);
      if (money !== null) await seedFamily();
      if (!live) return;
      reload();
      setSynced(true);
    })();
    const onShow = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onShow);
    watching.add(reload);
    return () => {
      live = false;
      watching.delete(reload);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [reload]);
  useMoneySync(reload);
  useSavingsSync(reload);
  return { data, reload, synced, hidden };
}

// ---------------- Hide amounts ----------------
// Per device: with it on, amounts are dots until you tap Show, and again the next time Money is opened.

const HIDE_KEY = "reel-radar-money-hide";
const listeners = new Set<() => void>();
let shown = false; // tapped Show since Money was opened
const read = () => localStorage.getItem(HIDE_KEY) === "1" && !shown;
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
const tell = () => {
  setAmountsHidden(read());
  listeners.forEach((f) => f());
};

export const hideChosen = () => localStorage.getItem(HIDE_KEY) === "1";
export function chooseHide(on: boolean): void {
  if (on) localStorage.setItem(HIDE_KEY, "1");
  else localStorage.removeItem(HIDE_KEY);
  shown = false;
  tell();
}
export function showAmounts(on: boolean): void {
  shown = on;
  tell();
}

export function useHidden(): { hidden: boolean } {
  const hidden = useSyncExternalStore(subscribe, read, () => false);
  setAmountsHidden(hidden); // before the page's amounts are written out in this same render
  return { hidden };
}

const wide = "(min-width: 1024px)";
// Whether this is a laptop; false on the first render, so it matches the prerendered page.
export function useLaptop(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.(wide);
    if (!m) return;
    const set = () => setOn(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);
  return on;
}
