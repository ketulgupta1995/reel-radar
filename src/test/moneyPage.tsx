import type { ReactElement } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import { ME, type MoneySettings, type Person, type Txn } from "@/lib/money/money";
import type { SavingsDoc } from "@/lib/money/savings";
import { routeFetch } from "./pages";
import { bank, val } from "./money";

// Render tests of the Money pages: put made-up data in this browser's copy, open a page on a fixed day, look at what it saved.

export const TODAY = "2026-12-24";
export const meera: Person = { id: "meera", name: "Meera Demo", aliases: ["Meera D"], updatedAt: 1 };
export const vikram: Person = { id: "vikram", name: "Vikram Demo", aliases: [], updatedAt: 1 };
export const me: Person = { id: ME, name: "Me", aliases: ["Arjun Demo"], updatedAt: 1 };

const put = (key: string, doc: unknown) => localStorage.setItem(`reel-radar-${key}`, JSON.stringify(doc));
const get = (key: string) => JSON.parse(localStorage.getItem(`reel-radar-${key}`) ?? "null");

// Set up: a salary of 1,20,000 on the 1st that has come, and 80,000 in the bank typed this morning.
export const VALUES = [val("setup:money", 1), val("income", 120000), val("salaryDay", 1), val("salary:2026-12", 120000)];
export const SALARY_BANK = bank([[TODAY, 80000]]);

export function seedMoney({ txns = [], people = [], values = VALUES, rules = [], savings = {}, today = TODAY }: { txns?: Txn[]; people?: Person[]; values?: MoneySettings["values"]; rules?: MoneySettings["rules"]; savings?: Partial<SavingsDoc>; today?: string } = {}) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T12:00:00`));
  const months = [...new Set(txns.map((t) => t.date.slice(0, 7)))];
  for (const m of months) put(`money-${m}`, { items: txns.filter((t) => t.date.startsWith(m)) });
  put("money-settings", { people: people.length ? [me, ...people] : [], values, rules, months });
  put("money-savings", { categories: [], holdings: [SALARY_BANK], snapshots: [], expenses: [], recurring: [], ticks: [], ...savings });
}

export const savedTxns = (month = TODAY.slice(0, 7)): Txn[] => get(`money-${month}`)?.items ?? [];
export const savedValue = (key: string): number | undefined => (get("money-settings") as MoneySettings | null)?.values.find((v) => v.key === key)?.value;
export const savedSettings = (): MoneySettings => get("money-settings");
export const savedSavings = (): SavingsDoc => get("money-savings");

export const goTo = (address: string) => window.history.replaceState(null, "", address);
export function asLaptop() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024"), addEventListener: () => {}, removeEventListener: () => {} }));
}

export function openPage(page: ReactElement, routes: Parameters<typeof routeFetch>[0] = {}) {
  const fetch = routeFetch(routes);
  return { fetch, ...render(page) };
}
export const card = (name: string | RegExp) => within(screen.getByRole("region", { name }));
export const button = (name: string | RegExp) => screen.getByRole("button", { name });

export function endPage() {
  cleanup(); // before the clock and the address go back, or the page reads them again
  vi.useRealTimers();
  vi.unstubAllGlobals();
  goTo("/");
}
