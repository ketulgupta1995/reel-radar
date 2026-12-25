// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import { big, upi } from "@/test/money";
import type { Holding, Snapshot } from "@/lib/savings";
import FuturePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings" }));
afterEach(endPage);

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fund: Holding = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
const fd = (extra: Partial<Holding["fd"]> = {}, more: Partial<Holding> = {}): Holding => ({ id: "fd1", name: "City FD", categoryId: "fd", updatedAt: 1, ...more, fd: { deposit: 100000, start: "2026-02-10", termMonths: 12, compounding: "quarterly", payout: "cumulative", autoRenew: false, rates: [{ from: "2026-02-10", rate: 7, confirmed: true }], ...extra } });
const names = (c: string) => card(c).getAllByRole("listitem").map((li) => li.textContent);

describe("Future", () => {
  it("shows what you have, where it's heading and how soon you can use it", () => {
    seedMoney({ savings: { holdings: [{ ...SALARY_BANK, balances: undefined }, fund], snapshots: [snap("fund", "2026-10", 100000), snap("fund", "2026-12", 150000), snap("bank-1", "2026-12", 20000)], expenses: [big("Trip", 60000, "2027-05", { kept: 10000, keptMonth: "2026-12" })] } });
    openPage(<FuturePage />);
    const all = card("Your savings");
    expect(all.getByTitle("₹1,50,000").textContent).toBe("₹1.5 L"); // the account spent from isn't counted
    expect(all.getByText(/The account you spend from isn’t counted/)).toBeTruthy();
    expect(all.getByText("Up ₹50,000").parentElement!.textContent).toBe("Up ₹50,000 in 2 months");
    expect(all.getByRole("img").getAttribute("aria-label")).toMatch(/^Savings: Oct 2026 ₹1\.0 L, now ₹1\.5 L, Dec 2027 ₹/);
    expect(names("How soon can you use it?")).toEqual(["Within daysIndex fund₹1,50,000"]);
    expect(card("Big expenses ahead").getByText(/₹10,000 kept so far\. Keep ₹10,000 a month/)).toBeTruthy();
    const ahead = () => all.getByText(/^In a year, about/).textContent!;
    const planned = ahead();
    expect(planned).toContain("after your big expense");
    fireEvent.click(all.getByRole("button", { name: "+₹5,000" }));
    expect(ahead()).not.toBe(planned);
    expect(screen.getByRole("link", { name: "Record Dec" }).getAttribute("href")).toBe("/money/savings/update");
  });

  it("opens with an account that has no value recorded yet", () => {
    seedMoney({ savings: { holdings: [fund] } });
    openPage(<FuturePage />);
    expect(card("Your savings").getByTitle("₹0")).toBeTruthy();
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
    expect(card("Your savings").getByTitle("₹40,000")).toBeTruthy();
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

it("splits savings by how soon they can be used, and how long that would last", () => {
  const of = (id: string, name: string, categoryId: string): Holding => ({ id, name, categoryId, updatedAt: 1 });
  const holdings = [SALARY_BANK, fund, of("f2", "Gold fund", "mutual-funds"), of("f3", "Debt fund", "mutual-funds"), of("f4", "Tax fund", "mutual-funds"), of("ppf", "PPF", "pf-ppf"), fd({ start: "2026-06-10" })];
  seedMoney({ savings: { holdings, snapshots: ["fund", "f2", "f3", "f4", "ppf"].map((id) => snap(id, "2026-12", 30000)) }, txns: ["2026-09", "2026-10", "2026-11"].flatMap((m) => [upi(`${m}-01`, "Shop", 20000), upi(`${m}-30`, "Shop", 20000)]) });
  openPage(<FuturePage />);
  const soon = card("How soon can you use it?");
  expect(soon.getByText(/ and 2 more$/)).toBeTruthy();
  expect(soon.getByText("Early, with a penalty")).toBeTruthy();
  expect(soon.getByText("Locked for years")).toBeTruthy();
  expect(soon.getByText("about 3 months")).toBeTruthy();
});
