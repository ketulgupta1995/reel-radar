// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { asLaptop, button, card, endPage, goTo, openPage, savedSavings, seedMoney } from "@/test/moneyPage";
import type { Holding, Snapshot } from "@/lib/money/savings";
import PastMonthsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/history" }));
afterEach(endPage);

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fund = (id: string, name: string): Holding => ({ id, name, categoryId: "mutual-funds", updatedAt: 1 });
const fd: Holding = { id: "fd", name: "City FD", categoryId: "fd", updatedAt: 1, fd: { deposit: 50000, start: "2026-10-01", termMonths: 24, compounding: "yearly", payout: "monthly", autoRenew: false, rates: [{ from: "2026-10-01", rate: 7, confirmed: true }] } };
const gold: Holding = { id: "gold", name: "Coins", categoryId: "gold", archivedMonth: "2026-10", updatedAt: 1 };
const seed = () => seedMoney({ savings: { holdings: [fund("a", "Fund A"), fund("b", "Fund B"), fd, gold], snapshots: [snap("a", "2026-10", 30000), snap("b", "2026-10", 10000), snap("gold", "2026-10", 5000)] } });
const box = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const set = (label: string, value: string) => fireEvent.change(box(label), { target: { value } });
const saved = (id: string) => savedSavings().snapshots.find((s) => s.id === id)?.value;

describe("on a laptop", () => {
  it("shares a typed total between a kind's accounts, and saves every change at once", () => {
    asLaptop();
    seed();
    openPage(<PastMonthsPage />);
    expect(screen.getByTestId("total-2026-10").textContent).toBe("₹95,000");
    expect(box("Mutual funds, November 2026").value).toBe("");
    expect(box("Mutual funds, November 2026").placeholder).toBe("40,000");
    expect(screen.getAllByText("archived").length).toBeGreaterThan(0);
    set("Mutual funds, November 2026", "60,000");
    expect(screen.getByTestId("total-2026-11").textContent).toBe("₹1,10,000");
    expect(screen.getByTestId("total-2026-12").textContent).toBe("₹1,10,000"); // the month after follows
    set("Mutual funds, October 2026", "oops");
    fireEvent.click(button("Save 2 changes"));
    expect(screen.getByRole("alert").textContent).toContain("Mutual funds, October 2026: type an amount");
    expect(saved("a:2026-11")).toBeUndefined();
    set("Mutual funds, October 2026", "");
    fireEvent.click(button("Save 2 changes"));
    expect(screen.getByRole("status").textContent).toBe("Saved 2 changes.");
    // Shared as they stood when the page was opened, before October was emptied.
    expect([saved("a:2026-11"), saved("b:2026-11")]).toEqual([45000, 15000]);
    expect(saved("a:2026-10")).toBeUndefined();
  });

  it("shows each account, cancels, and goes further back", () => {
    asLaptop();
    seed();
    openPage(<PastMonthsPage />);
    fireEvent.click(button("Show each fund and account"));
    set("Fund B, October 2026", "12,000");
    expect((button("Show one total for each kind") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button("Cancel"));
    expect(box("Fund B, October 2026").value).toBe("10,000");
    set("Fund B, October 2026", "10000"); // the same amount written another way
    expect(button("Save")).toBeTruthy();
    expect(screen.queryByTestId("total-2025-12")).toBeNull();
    fireEvent.click(button("Add months before 2026"));
    expect(screen.getByTestId("total-2025-01")).toBeTruthy();
  });
});

describe("on a phone", () => {
  it("does one month at a time", () => {
    goTo("/money/savings/history?month=2026-10");
    seed();
    openPage(<PastMonthsPage />);
    const c = () => card("October 2026");
    expect(c().getByText("Fixed deposits")).toBeTruthy();
    expect(box("Mutual funds").value).toBe("40,000");
    set("Mutual funds", "44,000");
    fireEvent.click(button("Save October"));
    expect([saved("a:2026-10"), saved("b:2026-10")]).toEqual([33000, 11000]);
    fireEvent.click(button("November 2026"));
    expect(box("Mutual funds").placeholder).toBe("44,000");
    set("Mutual funds", "1");
    fireEvent.click(button("October 2026"));
    set("Gold", "1");
    expect(button("Save 2 changes")).toBeTruthy();
    fireEvent.click(button("Jan to Jun"));
    expect(card("June 2026")).toBeTruthy();
    fireEvent.click(button("Go to 2025"));
    expect(card("December 2025")).toBeTruthy();
    fireEvent.click(button("Go to 2026"));
    expect(card("January 2026")).toBeTruthy();
  });
  it("can open on each account, and says when there are none", () => {
    goTo("/money/savings/history?each=1");
    seed();
    const { unmount } = openPage(<PastMonthsPage />);
    expect(box("Fund A").placeholder).toBe("30,000");
    unmount();
    seedMoney({ savings: { holdings: [] } });
    openPage(<PastMonthsPage />);
    expect(card("Nothing to fill in")).toBeTruthy();
  });
});
