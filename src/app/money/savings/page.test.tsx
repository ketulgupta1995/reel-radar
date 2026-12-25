// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import { big } from "@/test/money";
import type { Holding, Snapshot } from "@/lib/money/savings";
import FuturePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings" }));
afterEach(endPage);

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fund: Holding = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
const fd = (extra: Partial<Holding["fd"]> = {}, more: Partial<Holding> = {}): Holding => ({ id: "fd1", name: "City FD", categoryId: "fd", updatedAt: 1, ...more, fd: { deposit: 100000, start: "2026-02-10", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }], ...extra } });
const names = (c: string) => card(c).getAllByRole("listitem").map((li) => li.textContent);

describe("Your money", () => {
  it("shows what you could use, what is safe and what is locked", () => {
    const of = (id: string, name: string, categoryId: string): Holding => ({ id, name, categoryId, updatedAt: 1 });
    const holdings = [{ ...SALARY_BANK, everyday: 25000 }, fund, of("nps", "NPS", "other"), of("ppf", "PPF", "pf-ppf"), of("second", "City savings", "bank"), of("new", "Gold", "gold"), fd({ start: "2026-06-10" })];
    seedMoney({ savings: { holdings, snapshots: [snap("bank-1", "2026-12", 100000), snap("fund", "2026-11", 40000), snap("fund", "2026-12", 50000), snap("nps", "2026-12", 20000), snap("ppf", "2026-12", 30000), snap("second", "2026-12", 10000)], expenses: [big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12" })] } });
    openPage(<FuturePage />);
    expect(screen.getByText(/ in 6 places$/)).toBeTruthy();
    expect(card("What you could use").getByText(/could be used within days/).textContent).toMatch(/^₹2\.\d L could be used within days\. ₹50,000 is locked until you’re older\.$/);
    expect(names("Ready to use")).toEqual(["Salary bankFor bills and spending₹25,000", expect.stringMatching(/^Index fund\d+% of everything, up ₹10,000 this month₹50,000$/), "City savingsSavings account₹10,000"]);
    expect(names("Safe, earning interest")).toEqual([expect.stringMatching(/^City FDFD at 7%, ends 10 Jun/), "Salary bankSweep-in FD. Not counted as spending money₹75,000"]);
    expect(names("Locked")).toEqual(["PPFUntil its term ends₹30,000", "NPSMostly until you’re 60₹20,000"]);
    expect(card("No amount yet").getByText(/Gold has no amount yet/)).toBeTruthy();
    expect(card("Big expenses ahead").getByText(/₹10,000 kept so far\. Keep ₹10,000 a month/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Record Dec" }).getAttribute("href")).toBe("/money/savings/update");
    expect(screen.getByRole("link", { name: "Banks, tax and growth in detail" }).getAttribute("href")).toBe("/money/savings/details");
  });

  it("changes a big expense without leaving the page", () => {
    seedMoney({ savings: { holdings: [fund], expenses: [big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12" })] } });
    openPage(<FuturePage />);
    fireEvent.click(button("Edit Trip"));
    const s = within(screen.getByRole("dialog", { name: "Trip" }));
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "70,000" } });
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(card("Big expenses ahead").getByText("of ₹70,000")).toBeTruthy();
    fireEvent.click(button("Trip")); // the name opens it too
    expect(screen.getByRole("dialog", { name: "Trip" })).toBeTruthy();
  });

  it("starts with adding an account", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<FuturePage />);
    expect(card("Big expenses ahead").getByText(/Insurance, a trip/)).toBeTruthy();
    fireEvent.click(button("Add an account"));
    const s = within(screen.getByRole("dialog", { name: "Add an account" }));
    fireEvent.change(s.getByLabelText("Name"), { target: { value: "Gold coins" } });
    fireEvent.change(s.getByLabelText("Worth now"), { target: { value: "40000" } });
    fireEvent.click(s.getByRole("button", { name: "Add" }));
    expect(names("Ready to use")).toEqual(["Gold coinsSavings account₹40,000"]);
  });
});

describe("a fixed deposit near its end", () => {
  it("can be set to renew", () => {
    seedMoney({ savings: { holdings: [fd()] } });
    openPage(<FuturePage />);
    const c = card("A decision coming up");
    expect(c.getByText("City FD ends on 10 Feb")).toBeTruthy();
    expect(c.getByText(/It pays 7%, or 4\.8% after tax, just under 5% inflation/)).toBeTruthy();
    fireEvent.click(c.getByRole("button", { name: "Renew it" }));
    expect(savedSavings().holdings[0].fd!.autoRenew).toBe(true);
    expect(screen.queryByRole("region", { name: "A decision coming up" })).toBeNull();
  });
  it("can be money to use", () => {
    seedMoney({ savings: { holdings: [fd({}, { taxFree: true })] } });
    openPage(<FuturePage />);
    expect(card("A decision coming up").getByText(/It pays 7%, ahead of 5% inflation/)).toBeTruthy();
    fireEvent.click(button("Use the money"));
    expect(savedSavings().holdings[0].useAtEnd).toBe(true);
    expect(screen.queryByRole("region", { name: "A decision coming up" })).toBeNull();
  });
  it("asks what happened to ones that have ended", () => {
    const ended = { start: "2025-06-10" };
    seedMoney({ savings: { holdings: [fd(ended), fd(ended, { id: "fd2", name: "Post FD" })] } });
    openPage(<FuturePage />);
    const c = card("Decisions coming up");
    expect(c.getByText("City FD ended on 10 Jun")).toBeTruthy();
    fireEvent.click(c.getAllByRole("button", { name: "Renew it" })[0]);
    const rate = c.getByLabelText("New rate (%)");
    fireEvent.change(rate, { target: { value: "abc" } });
    fireEvent.click(c.getByRole("button", { name: "Renew" }));
    expect(c.getByText(/A number from 0 to 100/)).toBeTruthy();
    fireEvent.change(rate, { target: { value: "6.8" } });
    fireEvent.click(c.getByRole("button", { name: "Renew" }));
    const [old, , next] = savedSavings().holdings;
    expect(old.renewedTo).toBe(next.id);
    expect(next.fd).toMatchObject({ start: "2026-06-10", rates: [{ rate: 6.8 }] });
    fireEvent.click(card("A decision coming up").getByRole("button", { name: "The money has moved" }));
    expect(savedSavings().holdings[1].archivedMonth).toBeTruthy();
  });
  it("asks for the rate after one renewed by itself", () => {
    const renewed = fd({ start: "2025-12-10", autoRenew: true, rates: [{ from: "2025-12-10", rate: 7, confirmed: true }] });
    seedMoney({ savings: { holdings: [renewed] } });
    const { unmount } = openPage(<FuturePage />);
    const c = card("City FD renewed");
    fireEvent.click(c.getByRole("button", { name: "New rate" }));
    fireEvent.submit(c.getByLabelText("New rate (%)").closest("form")!);
    expect(c.getByText(/A number from 0 to 100/)).toBeTruthy();
    fireEvent.change(c.getByLabelText("New rate (%)"), { target: { value: "6.5" } });
    fireEvent.click(c.getByRole("button", { name: "Save" }));
    expect(savedSavings().holdings[0].fd!.rates).toMatchObject([{ rate: 7 }, { from: "2026-12-10", rate: 6.5, confirmed: true }]);
    expect(screen.queryByRole("region", { name: "City FD renewed" })).toBeNull();
    unmount();
    seedMoney({ savings: { holdings: [renewed] } });
    openPage(<FuturePage />);
    fireEvent.click(button("Yes, 7%"));
    expect(savedSavings().holdings[0].fd!.rates.at(-1)).toMatchObject({ rate: 7, confirmed: true });
  });
});
