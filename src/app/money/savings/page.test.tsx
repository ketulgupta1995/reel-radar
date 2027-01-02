// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, VALUES, button, card, endPage, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import { big, val } from "@/test/money";
import type { Holding, Snapshot } from "@/lib/money/savings";
import YourMoneyPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings" }));
afterEach(endPage);

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fund: Holding = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
const fd = (extra: Partial<Holding["fd"]> = {}, more: Partial<Holding> = {}): Holding => ({ id: "fd1", name: "City FD", categoryId: "fd", updatedAt: 1, ...more, fd: { deposit: 100000, start: "2026-02-10", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }], ...extra } });
const names = (c: string) => card(c).getAllByRole("listitem").map((li) => li.textContent);

describe("Your money", () => {
  it("shows the total, each account with what can be used, the target and what is ahead", () => {
    const of = (id: string, name: string, categoryId: string): Holding => ({ id, name, categoryId, updatedAt: 1 });
    const holdings = [{ ...SALARY_BANK, everyday: 25000 }, fund, of("nps", "NPS", "other"), of("ppf", "PPF", "pf-ppf"), of("second", "City savings", "bank"), of("new", "Gold", "gold"), fd({ start: "2026-06-10" })];
    seedMoney({ values: [...VALUES, val("target", 1000000), val("goal", 30000)], savings: { holdings, snapshots: [snap("bank-1", "2026-11", 90000), snap("bank-1", "2026-12", 100000), snap("fund", "2026-11", 40000), snap("fund", "2026-12", 50000), snap("nps", "2026-12", 20000), snap("ppf", "2026-12", 30000), snap("second", "2026-12", 10000)], expenses: [big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12" })] } });
    openPage(<YourMoneyPage />);
    expect(screen.getByText(/can be used soon/).textContent).toMatch(/^₹2\.\d lakh can be used soon, ₹50,000 is locked$/);
    expect(card("You have").getByText(/^₹3\.\d lakh$/)).toBeTruthy();
    expect(card("You have").getByText(/^You saved/)).toBeTruthy();
    expect(names("Accounts")).toEqual(["Salary bank₹25,000 to spend, the rest in its FD₹1.0 L", expect.stringMatching(/^City FDFD at 7%, ends 10 Jun₹1\.0 L$/), "Index fundUp ₹10,000 this month₹50,000", "City savingsSavings account₹10,000", "PPFLocked until its term ends₹30,000", "NPSLocked, mostly until you’re 60₹20,000"]);
    expect(card("Accounts").getByRole("link", { name: /^PPF/ }).getAttribute("href")).toBe("/money/savings/holding/ppf");
    expect(card("Gold has no amount yet").getByRole("link", { name: "Record December" }).getAttribute("href")).toBe("/money/savings/update");
    const target = card("Your target").getByRole("link");
    expect(target.getAttribute("href")).toBe("/money/what-if");
    expect(target.textContent).toMatch(/^Target ₹10 lakh3\d% \w+ 20\d\d/);
    expect(card("Big expenses ahead").getByText("Keep ₹10,000 a month and it is ready on time.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Past months" }).getAttribute("href")).toBe("/money/savings/history");
    expect(screen.getByRole("link", { name: "Banks and tax" }).getAttribute("href")).toBe("/money/savings/details");
  });

  it("says when the target is reached, far away or not set, and offers to change a recorded month", () => {
    const say = (values: ReturnType<typeof val>[]) => {
      seedMoney({ values: [...VALUES, ...values], savings: { holdings: [SALARY_BANK, fund], snapshots: [snap("fund", "2026-12", 50000), snap("bank-1", "2026-12", 80000)] } });
      const { unmount } = openPage(<YourMoneyPage />);
      const text = screen.getByRole("region", { name: "Your target" }).textContent;
      expect(screen.getByRole("link", { name: "Change December’s amounts" })).toBeTruthy();
      unmount();
      return text;
    };
    expect(say([val("target", 50000), val("goal", 1000)])).toContain("100% You’re there.");
    expect(say([val("target", 9000000000), val("goal", 1)])).toContain("Not within 60 years");
    expect(say([])).toContain("Set a target");
  });

  it("says when it lost value and money was taken out", () => {
    seedMoney({ savings: { holdings: [SALARY_BANK, fund], snapshots: [snap("bank-1", "2026-08", 90000), snap("bank-1", "2026-12", 80000), snap("fund", "2026-08", 100000), snap("fund", "2026-12", 95000)] } });
    openPage(<YourMoneyPage />);
    expect(card("You have").getByText("You used ₹10,000")).toBeTruthy();
    expect(card("You have").getByText("It lost ₹5,000 since August")).toBeTruthy();
  });

  it("folds more than six accounts", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...fund, id: `f${i}`, name: `Fund ${i}` }));
    seedMoney({ savings: { holdings: many, snapshots: many.map((h, i) => snap(h.id, "2026-12", 1000 * (i + 1))) } });
    openPage(<YourMoneyPage />);
    expect(names("Accounts")).toHaveLength(6);
    fireEvent.click(button("Show all 8"));
    expect(names("Accounts")).toHaveLength(8);
    fireEvent.click(button("Show fewer"));
    expect(names("Accounts")).toHaveLength(6);
  });

  it("changes a big expense without leaving the page", () => {
    seedMoney({ savings: { holdings: [fund], expenses: [big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12" })] } });
    openPage(<YourMoneyPage />);
    fireEvent.click(button("Edit Trip"));
    const s = within(screen.getByRole("dialog", { name: "Trip" }));
    fireEvent.change(s.getByLabelText("Amount"), { target: { value: "70,000" } });
    fireEvent.click(s.getByRole("button", { name: "Save" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(card("Big expenses ahead").getByText(/^₹10,000 of ₹70,000\./)).toBeTruthy();
    fireEvent.click(button("Trip")); // the name opens it too
    expect(screen.getByRole("dialog", { name: "Trip" })).toBeTruthy();
  });

  it("starts with adding an account", () => {
    seedMoney({ savings: { holdings: [] } });
    openPage(<YourMoneyPage />);
    expect(card("Big expenses ahead").getByText(/Insurance, a trip/)).toBeTruthy();
    fireEvent.click(button("Add an account"));
    const s = within(screen.getByRole("dialog", { name: "Add an account" }));
    fireEvent.change(s.getByLabelText("Name"), { target: { value: "Gold coins" } });
    fireEvent.change(s.getByLabelText("Worth now"), { target: { value: "40000" } });
    fireEvent.click(s.getByRole("button", { name: "Add" }));
    expect(names("Accounts")).toEqual(["Gold coinsSavings account₹40,000"]);
  });
});

describe("a fixed deposit near its end", () => {
  it("can be set to renew", () => {
    seedMoney({ savings: { holdings: [fd()] } });
    openPage(<YourMoneyPage />);
    const c = card("A decision coming up");
    expect(c.getByText("City FD ends on 10 Feb")).toBeTruthy();
    expect(c.getByText(/It pays 7%, or 4\.8% after tax, just under 5% inflation/)).toBeTruthy();
    fireEvent.click(c.getByRole("button", { name: "Renew it" }));
    expect(savedSavings().holdings[0].fd!.autoRenew).toBe(true);
    expect(screen.queryByRole("region", { name: "A decision coming up" })).toBeNull();
  });
  it("can be money to use", () => {
    seedMoney({ savings: { holdings: [fd({}, { taxFree: true })] } });
    openPage(<YourMoneyPage />);
    expect(card("A decision coming up").getByText(/It pays 7%, ahead of 5% inflation/)).toBeTruthy();
    fireEvent.click(button("Use the money"));
    expect(savedSavings().holdings[0].useAtEnd).toBe(true);
    expect(screen.queryByRole("region", { name: "A decision coming up" })).toBeNull();
  });
  it("asks what happened to ones that have ended", () => {
    const ended = { start: "2025-06-10" };
    seedMoney({ savings: { holdings: [fd(ended), fd(ended, { id: "fd2", name: "Post FD" })] } });
    openPage(<YourMoneyPage />);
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
    const { unmount } = openPage(<YourMoneyPage />);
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
    openPage(<YourMoneyPage />);
    fireEvent.click(button("Yes, 7%"));
    expect(savedSavings().holdings[0].fd!.rates.at(-1)).toMatchObject({ rate: 7, confirmed: true });
  });
});
