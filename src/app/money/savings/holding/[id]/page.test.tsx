// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import type { Holding, Snapshot } from "@/lib/money/savings";
import AccountPage from "./page";

const nav = vi.hoisted(() => ({ id: "fd", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/holding/fd", useParams: () => ({ id: nav.id }), useRouter: () => ({ push: nav.push }) }));
afterEach(() => { nav.id = "fd"; nav.push.mockReset(); endPage(); });

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fd = (extra: Partial<Holding["fd"]> = {}, more: Partial<Holding> = {}): Holding => ({ id: "fd", name: "City FD", bank: "City Bank", categoryId: "fd", updatedAt: 1, ...more, fd: { deposit: 100000, start: "2026-02-10", termMonths: 12, compounding: "yearly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }], ...extra } });
const open = (h: Holding, snapshots: Snapshot[] = [], more: Holding[] = []) => {
  nav.id = h.id;
  seedMoney({ savings: { holdings: [h, ...more], snapshots } });
  return openPage(<AccountPage />);
};
const pairs = (name: string) => card(name).getAllByRole("term").map((dt) => dt.parentElement!.textContent);
const saved = (id = "fd") => savedSavings().holdings.find((h) => h.id === id);

describe("a fixed deposit", () => {
  it("shows what it earns, its term and what happens at the end", () => {
    open(fd());
    expect(card("Worth today").getByText("Put in ₹1,00,000 on 10 Feb 2026")).toBeTruthy();
    expect(card("Is it beating inflation?").getByText(/Just under/)).toBeTruthy();
    expect(pairs("This term")).toEqual(["Interest a year₹7,000", "Tax on it₹2,184", "You keep₹4,816", "On 10 Feb, before tax₹1,07,000", "After tax₹1,04,816"]);
    expect(card("This term").getByText(/No TDS expected/)).toBeTruthy();
    expect(pairs("Rate history")).toEqual([expect.stringMatching(/^10 Feb 2026, .*7%$/)]);
    fireEvent.click(card("When it ends").getByRole("button", { name: "Use the money" }));
    expect(card("When it ends").getByText("You’ll use the money: about ₹1,07,000 on 10 Feb.")).toBeTruthy();
    fireEvent.click(screen.getByRole("switch", { name: "Renew by itself" }));
    expect(saved()!.fd!.autoRenew).toBe(true);
    expect(saved()!.useAtEnd).toBeUndefined();
    fireEvent.click(screen.getByRole("switch", { name: "Renew by itself" }));
    expect(saved()!.useAtEnd).toBe(true);
  });

  it("renews one that has ended and opens the new one", () => {
    open(fd({ start: "2025-06-10" }));
    expect(card("This FD has ended").getByText(/On 10 Jun/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Is it beating inflation?" })).toBeNull();
    fireEvent.click(card("What now?").getByRole("button", { name: "Renew it" }));
    fireEvent.click(button("Renew"));
    const next = savedSavings().holdings[1];
    expect(nav.push).toHaveBeenCalledWith(`/money/savings/holding/${next.id}`);
    expect(screen.getByRole("link", { name: next.name }).getAttribute("href")).toBe(`/money/savings/holding/${next.id}`);
    expect(screen.queryByRole("button", { name: "Bring it back" })).toBeNull();
  });

  it("warns about TDS, leaves tax out for a tax-free one, and has no end without a term", () => {
    const { unmount } = open(fd({ deposit: 900000 }));
    expect(card("This term").getByText(/TDS likely: City Bank pays you about ₹63,000 a year/)).toBeTruthy();
    unmount();
    open(fd({ termMonths: undefined }, { taxFree: true }));
    expect(card("Is it beating inflation?").getByText("Tax-free")).toBeTruthy();
    expect(card("Is it beating inflation?").getByText(/Yes, by 1\.9%|Yes, by 2\.0% a year/)).toBeTruthy();
    expect(card("This term").getByText(/no end date/)).toBeTruthy();
    expect(pairs("This term")).toEqual(["Interest a year₹7,000"]);
  });
});

describe("any other account", () => {
  const ppf: Holding = { id: "ppf", name: "PPF", categoryId: "pf-ppf", rate: 5.2, taxFree: true, updatedAt: 1 };
  it("shows its months, and is archived and brought back", () => {
    open(ppf, Array.from({ length: 8 }, (_, i) => snap("ppf", `2026-${String(i + 5).padStart(2, "0")}`, 1000 * (i + 1))));
    expect(card("Worth today").getByText("₹8,000")).toBeTruthy();
    expect(card("Is it beating inflation?").getByText(/Just about/)).toBeTruthy();
    expect(pairs("Month by month")).toHaveLength(6);
    fireEvent.click(button("Show all 8 months"));
    expect(pairs("Month by month")).toHaveLength(8);
    fireEvent.click(button("Show fewer"));
    expect(screen.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe("/money/savings/history?each=1");
    fireEvent.click(button("Archive"));
    expect(saved("ppf")!.archivedMonth).toBeTruthy();
    expect(screen.getByText(/^Archived after/)).toBeTruthy();
    fireEvent.click(button("Bring it back"));
    expect(saved("ppf")!.archivedMonth).toBeUndefined();
  });
  it("is edited in a sheet and deleted after a question", () => {
    open({ ...ppf, rate: 3 });
    expect(card("Is it beating inflation?").getByText(/^No\./)).toBeTruthy();
    expect(card("Month by month").getByText("Nothing recorded yet.")).toBeTruthy();
    fireEvent.click(button("Edit"));
    const s = within(screen.getByRole("dialog", { name: "Edit PPF" }));
    fireEvent.change(s.getByLabelText("Name"), { target: { value: "PPF at post" } });
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("PPF at post");
    fireEvent.click(button("Delete"));
    fireEvent.click(button("Delete it"));
    expect(savedSavings().holdings).toEqual([]);
    expect(nav.push).toHaveBeenCalledWith("/money/accounts");
  });
  it("sends the bank to its balance, and says when an account is gone", async () => {
    const { unmount } = open(SALARY_BANK);
    expect(screen.getByRole("link", { name: "Type your bank balance" })).toBeTruthy();
    unmount();
    nav.id = "gone";
    openPage(<AccountPage />);
    expect(await screen.findByRole("region", { name: "No such account" })).toBeTruthy();
  });
});
