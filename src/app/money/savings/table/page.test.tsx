// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { routeFetch, stubLocation } from "@/test/pages";
import { currentMonth } from "@/lib/money";
import { saveHolding, saveSnapshots } from "@/lib/savings";
import { shiftMonth } from "@/lib/savingsMath";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/table" }));

import GrowthTablePage from "./page";

const now = currentMonth();
const m = (n: number) => shiftMonth(now, -n);
const mon = (month: string) => new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

function seed(months = 3) {
  const sbi = saveHolding({ name: "SBI FD", categoryId: "fd" });
  const hdfc = saveHolding({ name: "HDFC FD", categoryId: "fd" });
  const bank = saveHolding({ name: "HDFC savings", categoryId: "bank" });
  for (let i = months - 1; i >= 0; i--) saveSnapshots(m(i), { [sbi.id]: 300000 + (months - i) * 1000, [hdfc.id]: 200000, [bank.id]: i === 0 ? 150000 : 160000 });
}
const show = () => {
  routeFetch();
  stubLocation();
  render(<GrowthTablePage />);
};

describe("GrowthTablePage", () => {
  it("shows the total and each category with its change, and opens a category to show its holdings", () => {
    seed();
    show();
    const table = within(screen.getByLabelText("Growth by holding")).getByRole("table");
    expect(Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent)).toEqual(["Holding", mon(m(2)), mon(m(1)), mon(now)]);
    expect(table.querySelector('[data-row="total"]')?.textContent).toBe("Total₹6,61,000—₹6,62,000▲ 0.2%₹6,53,000▼ 1.4%");
    expect(table.querySelector('[data-row="fd"]')?.textContent).toBe("▸FD₹5,01,000—₹5,02,000▲ 0.2%₹5,03,000▲ 0.2%");
    expect(screen.queryByText("SBI FD")).toBeNull();

    const fd = screen.getByRole("button", { name: /FD/ });
    expect(fd.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(fd);
    expect(fd.getAttribute("aria-expanded")).toBe("true");
    expect(within(table).getByText("SBI FD")).toBeTruthy();
    expect(within(table).getByText("HDFC FD")).toBeTruthy();
    fireEvent.click(fd);
    expect(screen.queryByText("SBI FD")).toBeNull();
  });

  it("lists the change by rupees for the latest month, biggest rise first", () => {
    seed();
    show();
    const list = screen.getByLabelText("Change by amount");
    expect(list.textContent).toContain(`${mon(now)} vs ${mon(m(1))}, by ₹`);
    expect(Array.from(list.querySelectorAll("div")).map((d) => d.textContent)).toEqual([
      "FD▲ +₹1,000",
      "Bank▼ −₹10,000",
      "Total▼ −₹9,000",
    ]);
  });

  it("narrows or widens the months shown", () => {
    seed(8);
    show();
    const head = () => Array.from(document.querySelectorAll("thead th")).length - 1;
    expect(head()).toBe(6);
    fireEvent.change(screen.getByLabelText("Months shown"), { target: { value: "2" } });
    expect(head()).toBe(8);
  });

  it("says so when nothing is recorded", () => {
    show();
    expect(screen.getByText(/Nothing recorded yet/)).toBeTruthy();
    expect(screen.getByLabelText("Back to savings").getAttribute("href")).toBe("/money/savings");
  });

  it("shows no change when the latest month matches the one before", () => {
    const h = saveHolding({ name: "Cash", categoryId: "bank" });
    saveSnapshots(m(1), { [h.id]: 1000 });
    saveSnapshots(now, { [h.id]: 1000 });
    show();
    expect(screen.getByLabelText("Change by amount").textContent).toContain("no change");
  });

  it("marks a rise from nothing as new", () => {
    const a = saveHolding({ name: "Cash", categoryId: "bank" });
    const b = saveHolding({ name: "Gold bar", categoryId: "gold" });
    saveSnapshots(m(1), { [a.id]: 1000 });
    saveSnapshots(now, { [a.id]: 1000, [b.id]: 500 });
    show();
    expect(document.querySelector('[data-row="gold"]')?.textContent).toContain("▲ new");
  });
});
