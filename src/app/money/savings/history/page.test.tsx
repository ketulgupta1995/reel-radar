// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { routeFetch, stubLocation } from "@/test/pages";
import { currentMonth } from "@/lib/money";
import { archiveHolding, loadSavings, saveHolding, saveSnapshots } from "@/lib/savings";
import { shiftMonth } from "@/lib/savingsMath";
import { formatMonth } from "../../shared";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/history" }));

import HistoryPage from "./page";

const now = currentMonth();
const ago = (n: number) => shiftMonth(now, -n);
const cell = (name: string, month: string) => screen.getByLabelText(`${name}, ${formatMonth(month)}`) as HTMLInputElement;
const type = (name: string, month: string, value: string) => fireEvent.change(cell(name, month), { target: { value } });

function seed() {
  const bank = saveHolding({ name: "HDFC savings", categoryId: "bank" });
  const shares = saveHolding({ name: "Zerodha", categoryId: "shares" });
  saveSnapshots(ago(1), { [bank.id]: 178700, [shares.id]: 212500 });
  return { bank, shares };
}

describe("SavingsHistoryPage", () => {
  it("shows own values, and the carried value greyed in a blank cell", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<HistoryPage />);
    expect(cell("HDFC savings", ago(1)).value).toBe("1,78,700");
    expect(cell("HDFC savings", now).value).toBe("");
    expect(cell("HDFC savings", now).placeholder).toBe("1,78,700");
    expect(cell("HDFC savings", ago(2)).placeholder).toBe("");
    expect(screen.getByTestId(`total-${now}`).textContent).toBe("₹3,91,200");
    expect(screen.getByTestId(`total-${ago(2)}`).textContent).toBe("₹0");
    expect(screen.getByText(/^Save/).hasAttribute("disabled")).toBe(true);
    const label = new Date(`${now}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
    expect(document.querySelector(`tr[data-month="${now}"] th`)!.textContent).toBe(label);
  });

  it("fills old months, clears one, and saves them in one write", () => {
    routeFetch();
    stubLocation();
    const { bank, shares } = seed();
    render(<HistoryPage />);
    type("HDFC savings", ago(5), "1,20,000");
    type("Zerodha", ago(5), "₹1,50,000");
    expect(screen.getByTestId(`total-${ago(5)}`).textContent).toBe("₹2,70,000");
    expect(cell("HDFC savings", ago(4)).placeholder).toBe("1,20,000");
    expect(screen.getByTestId(`total-${ago(3)}`).textContent).toBe("₹2,70,000");
    type("Zerodha", ago(1), "");
    type("HDFC savings", ago(1), "1,78,701");
    type("HDFC savings", ago(1), "178700"); // back to what was saved: not a change

    const writes = vi.spyOn(Storage.prototype, "setItem");
    fireEvent.click(screen.getByText("Save 3 changes"));
    expect(writes.mock.calls.filter(([k]) => k === "reel-radar-money-savings")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("Saved 3 values.");
    const snaps = loadSavings().snapshots.map((s) => [s.id, s.value]).sort();
    expect(snaps).toEqual(
      [
        [`${bank.id}:${ago(1)}`, 178700],
        [`${bank.id}:${ago(5)}`, 120000],
        [`${shares.id}:${ago(5)}`, 150000],
      ].sort()
    );
    expect(cell("Zerodha", ago(1)).placeholder).toBe("1,50,000");
  });

  it("refuses text that isn't an amount", () => {
    routeFetch();
    stubLocation();
    seed();
    render(<HistoryPage />);
    type("Zerodha", ago(3), "lots");
    expect(cell("Zerodha", ago(3)).getAttribute("aria-invalid")).toBe("true");
    fireEvent.click(screen.getByText("Save 1 change"));
    expect(screen.getByRole("alert").textContent).toContain("Zerodha");
    expect(loadSavings().snapshots.some((s) => s.month === ago(3))).toBe(false);
  });

  it("shows earlier months on request and marks months after an archive", () => {
    routeFetch();
    stubLocation();
    const { bank } = seed();
    archiveHolding(bank.id, ago(2));
    render(<HistoryPage />);
    expect(screen.queryByLabelText(`Zerodha, ${formatMonth(ago(12))}`)).toBeNull();
    fireEvent.click(screen.getByText("Show 12 earlier months"));
    type("Zerodha", ago(20), "10");
    expect(screen.queryByLabelText(`HDFC savings, ${formatMonth(now)}`)).toBeNull();
    expect(screen.getAllByText("archived")).toHaveLength(2);
    expect(cell("HDFC savings", ago(2))).toBeTruthy();
  });

  it("asks for a holding first when there are none", () => {
    routeFetch();
    stubLocation();
    render(<HistoryPage />);
    expect(screen.getByText(/Add a holding first/)).toBeTruthy();
  });
});
