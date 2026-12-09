// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { currentMonth } from "@/lib/money";
import { deleteHolding, loadSavings, renewHolding, saveHolding, saveSnapshots, setTaxSlab, setInflation, type FdTerms } from "@/lib/savings";
import { addMonths, shiftMonth } from "@/lib/savingsMath";
import { getTodayDate } from "@/lib/todos";

const nav = vi.hoisted(() => ({ id: "", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/holding/x", useParams: () => ({ id: nav.id }), useRouter: () => ({ push: nav.push }) }));

import HoldingPage from "./page";

const today = getTodayDate();
const terms = (extra: Partial<FdTerms> = {}, start = today): FdTerms => ({
  deposit: 321560,
  start,
  termMonths: 12,
  compounding: "quarterly",
  payout: "cumulative",
  autoRenew: true,
  rates: [{ from: start, rate: 7, confirmed: true }],
  ...extra,
});
const show = (id: string) => {
  nav.id = id;
  routeFetch();
  render(<HoldingPage />);
};
const ids = (name: string) => loadSavings().holdings.find((h) => h.name === name)!;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => nav.push.mockClear());

describe("HoldingPage: an FD", () => {
  it("shows the spec fixture numbers at the 30% slab", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", bank: "SBI", fd: terms() });
    setTaxSlab(30);
    show(h.id);
    expect(screen.getByRole("heading", { name: "SBI FD" })).toBeTruthy();
    expect(screen.getByTestId("fd-value").textContent).toBe("₹3,21,560");
    expect(screen.getByTestId("fd-rate").textContent).toBe("7%");
    expect(screen.getByTestId("fd-after").textContent).toBe("4.82%");
    expect(screen.getByTestId("fd-gap").textContent).toBe("▼ −0.18%");
    const term = screen.getByLabelText("This term");
    expect(term.textContent).toContain("₹23,107");
    expect(term.textContent).toContain("− ₹7,209");
    expect(term.textContent).toContain("₹15,898");
    expect(term.textContent).toContain("At term end, before tax₹3,44,667");
    expect(term.textContent).toContain("At term end, after tax₹3,37,458");
    expect(screen.getByText("Auto-renews")).toBeTruthy();
    expect(screen.getByLabelText("After-tax rate vs inflation").textContent).toContain("SBI FD4.82%");
  });

  it("says no TDS is expected under Rs 50,000 and that it is likely over it", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", bank: "SBI", fd: terms() });
    show(h.id);
    expect(screen.getByTestId("tds-note").textContent).toBe(
      "No TDS expected: your interest at SBI is about ₹23,107 a year, under ₹50,000. TDS is an advance on the same tax, not extra.",
    );
  });

  it("says TDS is likely when a bank's FDs earn over Rs 50,000 a year", () => {
    saveHolding({ name: "Other SBI FD", categoryId: "fd", bank: "SBI", fd: terms({ deposit: 400000 }) });
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", bank: "SBI", fd: terms() });
    show(h.id);
    expect(screen.getByTestId("tds-note").textContent).toMatch(/^TDS likely at SBI: your interest there is about ₹\d\d,\d{3} a year, over ₹50,000\./);
  });

  it("follows the slab and inflation, and a tax-free FD ignores the slab", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms() });
    const tf = saveHolding({ name: "PPF-like FD", categoryId: "fd", taxFree: true, fd: terms() });
    setTaxSlab(0);
    setInflation(6);
    show(h.id);
    expect(screen.getByTestId("fd-after").textContent).toBe("7.00%");
    expect(screen.getByTestId("fd-gap").textContent).toBe("▲ 1.00%");
    expect(screen.getByLabelText("This term").textContent).toContain("− ₹0");
    expect(screen.getByTestId("tds-note").textContent).toContain("at SBI FD"); // no bank: the name
    cleanup();
    setTaxSlab(30);
    show(tf.id);
    expect(screen.getByTestId("fd-after").textContent).toBe("7.00%");
    expect(screen.getByText("After tax (tax-free)")).toBeTruthy();
  });

  it("lists the rate history with the renewal check: Yes confirms the rate", () => {
    const start = addMonths(today, -12);
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({}, start) });
    show(h.id);
    const check = screen.getByRole("group", { name: "SBI FD renewal" });
    expect(check.textContent).toContain("Still 7%?");
    expect(screen.getByLabelText("Rate history").textContent).toContain("renewed");
    expect(screen.getByRole("img", { name: "rate not confirmed" })).toBeTruthy();
    fireEvent.click(within(check).getByText("Yes"));
    expect(ids("SBI FD").fd!.rates.at(-1)).toEqual({ from: addMonths(start, 12), rate: 7, confirmed: true });
    expect(screen.queryByRole("group", { name: "SBI FD renewal" })).toBeNull();
    expect(screen.queryByRole("img", { name: "rate not confirmed" })).toBeNull();
    expect(screen.getByLabelText("Rate history").textContent).toContain("Confirmed changes: 7% from");
  });

  it("saves a typed new rate from the renewal check, and rejects a bad one", () => {
    const start = addMonths(today, -12);
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({}, start) });
    show(h.id);
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByRole("alert").textContent).toBe("Enter a rate from 0 to 100.");
    type("New rate", "150");
    fireEvent.click(screen.getByText("Save"));
    type("New rate", "6.5");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByText("Save"));
    expect(ids("SBI FD").fd!.rates.at(-1)).toEqual({ from: addMonths(start, 12), rate: 6.5, confirmed: true });
    expect(screen.queryByRole("group", { name: "SBI FD renewal" })).toBeNull();
    expect(screen.getByTestId("fd-rate").textContent).toBe("6.5%");
  });

  it("offers Archive and Renew on a matured FD with auto-renew off; Renew makes a new FD", () => {
    const start = addMonths(today, -13);
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, start) });
    show(h.id);
    expect(screen.getByLabelText("Matured").textContent).toContain("Matured on");
    expect(screen.getByText("No auto-renew")).toBeTruthy();
    expect((screen.getByLabelText("New rate (%)") as HTMLInputElement).value).toBe("7");
    expect(screen.queryByTestId("tds-note")).toBeNull();
    type("New rate (%)", "x");
    fireEvent.click(within(screen.getByLabelText("Matured")).getByText("Renew"));
    expect(screen.getByRole("alert").textContent).toBe("Enter a rate from 0 to 100.");
    type("New rate (%)", "6.5");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(within(screen.getByLabelText("Matured")).getByText("Renew"));
    const d = loadSavings();
    const next = d.holdings.find((x) => x.id !== h.id)!;
    expect(d.holdings.find((x) => x.id === h.id)!.archivedMonth).toBe(shiftMonth(currentMonth(), -1));
    expect(next.name).toBe("SBI FD");
    expect(next.fd!.deposit).toBeGreaterThan(321560);
    expect(next.fd!.start).toBe(addMonths(start, 12));
    expect(next.fd!.rates).toEqual([{ from: addMonths(start, 12), rate: 6.5, confirmed: true }]);
    expect(d.holdings.find((x) => x.id === h.id)!.renewedTo).toBe(next.id);
    expect(nav.push).toHaveBeenCalledWith(`/money/savings/holding/${next.id}`);
  });

  it("shows where a renewed FD went and offers no Unarchive", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, addMonths(today, -13)) });
    const next = renewHolding(h.id, today)!;
    show(h.id);
    expect(screen.getByText(/^Renewed as/).querySelector("a")!.getAttribute("href")).toBe(`/money/savings/holding/${next.id}`);
    expect(screen.queryByText("Unarchive")).toBeNull();
    expect(screen.queryByText("Archive")).toBeNull();
  });

  it("keeps the renewal link when the renewed FD is edited", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, addMonths(today, -13)) });
    const next = renewHolding(h.id, today)!;
    show(h.id);
    fireEvent.click(screen.getByText("Edit details"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "SBI FD old" } });
    fireEvent.click(screen.getByText("Save holding"));
    expect(ids("SBI FD old").renewedTo).toBe(next.id);
    expect(screen.getByText(/^Renewed as/)).toBeTruthy();
    expect(screen.queryByText("Unarchive")).toBeNull();
  });

  it("disables the auto-renew switch on a renewed FD, with a note, and saving keeps it off", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, addMonths(today, -13)) });
    renewHolding(h.id, today);
    show(h.id);
    fireEvent.click(screen.getByText("Edit details"));
    const toggle = screen.getByRole("switch", { name: "Auto-renew" }) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/Already renewed as a new FD/)).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByText("Save holding"));
    expect(ids("SBI FD").fd!.autoRenew).toBe(false);
  });

  it("forces auto-renew off when saving an FD that was renewed while it read on", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: true }, addMonths(today, -13)), renewedTo: "gone" });
    show(h.id);
    fireEvent.click(screen.getByText("Edit details"));
    expect(screen.getByRole("switch", { name: "Auto-renew" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByText("Save holding"));
    expect(ids("SBI FD").fd!.autoRenew).toBe(false);
  });

  it("offers Unarchive again if the renewal was deleted", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, addMonths(today, -13)) });
    deleteHolding(renewHolding(h.id, today)!.id);
    show(h.id);
    expect(screen.getByText("Unarchive")).toBeTruthy();
  });

  it("says so when a renewal can't go ahead", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, addMonths(today, -13)) });
    show(h.id);
    renewHolding(h.id, today); // another tab renews it first
    fireEvent.click(within(screen.getByLabelText("Matured")).getByText("Renew"));
    expect(screen.getByRole("alert").textContent).toContain("Couldn't renew");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("hides the TDS note on a tax-free FD", () => {
    const h = saveHolding({ name: "PPF FD", categoryId: "fd", taxFree: true, fd: terms() });
    show(h.id);
    expect(screen.queryByTestId("tds-note")).toBeNull();
  });

  it("archives a matured FD from its card", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms({ autoRenew: false }, addMonths(today, -13)) });
    show(h.id);
    fireEvent.click(within(screen.getByLabelText("Matured")).getByText("Archive"));
    expect(ids("SBI FD").archivedMonth).toBe(currentMonth());
    expect(screen.getByText(/^Archived after/)).toBeTruthy();
    expect(screen.queryByLabelText("Matured")).toBeNull();
  });

  it("reaches an archived FD, which can be unarchived, edited and deleted", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms(), archivedMonth: shiftMonth(currentMonth(), -1) });
    show(h.id);
    expect(screen.getByText(/^Archived after/)).toBeTruthy();
    expect(screen.queryByRole("group", { name: "SBI FD renewal" })).toBeNull();
    fireEvent.click(screen.getByText("Edit details"));
    expect(within(screen.getByRole("dialog")).getByText("Edit holding")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close Edit holding"));
    fireEvent.click(screen.getByText("Unarchive"));
    expect(ids("SBI FD").archivedMonth).toBeUndefined();
    expect(screen.getByText("Archive")).toBeTruthy();
    fireEvent.click(screen.getByText("Delete…"));
    fireEvent.click(screen.getByText("Keep it"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByText("Delete…"));
    fireEvent.click(screen.getByText("Delete for good"));
    expect(loadSavings().holdings).toEqual([]);
    expect(nav.push).toHaveBeenCalledWith("/money/savings");
  });

  it("archives from the header and shows the month-by-month history", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms() });
    saveSnapshots(shiftMonth(currentMonth(), -1), { [h.id]: 300000 });
    saveSnapshots(currentMonth(), { [h.id]: 321560 });
    show(h.id);
    const list = within(screen.getByLabelText("Monthly history")).getAllByRole("listitem");
    expect(list).toHaveLength(2);
    expect(list[0].textContent).toContain("₹3,21,560");
    expect(list[0].textContent).toContain("▲ 7.2%");
    fireEvent.click(screen.getByText("Archive"));
    expect(ids("SBI FD").archivedMonth).toBe(currentMonth());
  });
});

describe("HoldingPage: other holdings", () => {
  it("shows name, category, rate, tax-free and bank, and a history list", () => {
    const h = saveHolding({ name: "HDFC savings", categoryId: "bank", bank: "HDFC", rate: 2.7 });
    setTaxSlab(30);
    saveSnapshots(currentMonth(), { [h.id]: 100000 });
    show(h.id);
    const details = screen.getByLabelText("Details");
    expect(details.textContent).toContain("CategoryBank");
    expect(details.textContent).toContain("BankHDFC");
    expect(details.textContent).toContain("Rate2.7%");
    expect(details.textContent).toContain("After 31.2% tax1.86%");
    expect(details.textContent).toContain("Against inflation 5%▼ −3.14% (−₹3,142 a year)");
    expect(details.textContent).toContain("Tax-freeNo");
    expect(screen.queryByLabelText("Value now")).toBeNull();
    expect(within(screen.getByLabelText("Monthly history")).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByLabelText("After-tax rate vs inflation")).toBeTruthy();
  });

  it("handles a tax-free holding with no rate and nothing recorded", () => {
    const h = saveHolding({ name: "Cash box", categoryId: "gone-category", taxFree: true });
    show(h.id);
    const details = screen.getByLabelText("Details");
    expect(details.textContent).toContain("CategoryOther");
    expect(details.textContent).toContain("Rate—");
    expect(details.textContent).toContain("Tax-freeYes");
    expect(screen.getByRole("link", { name: /^Record / }).getAttribute("href")).toBe(`/money/savings/update?month=${currentMonth()}`);
    expect(screen.queryByLabelText("After-tax rate vs inflation")).toBeNull();
  });

  it("shows a tax-free rate unchanged by the slab", () => {
    const h = saveHolding({ name: "PPF", categoryId: "pf-ppf", taxFree: true, rate: 7.1 });
    setTaxSlab(30);
    show(h.id);
    expect(screen.getByLabelText("Details").textContent).toContain("After tax (tax-free)7.10%");
  });

  it("says so for a holding that isn't there", () => {
    show("missing");
    expect(screen.getByText("Holding not found")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to savings" }).getAttribute("href")).toBe("/money/savings");
  });
});
