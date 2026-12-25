// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { button, card, endPage, meera, openPage, savedSettings, savedTxns, seedMoney } from "@/test/moneyPage";
import { upi, val } from "@/test/money";
import SortPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/sort" }));
beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(endPage);

const other = { category: "other" as const };
const asks = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("sorting imported payments", () => {
  it("files every payment to a payee at a tap, and can take it back", () => {
    seedMoney({ people: [meera], txns: [upi("2026-12-20", "Zed Traders", 100, { ...other, time: "10:05" }), upi("2026-12-22", "Zed Traders", 200, { ...other, note: "party" }), upi("2026-12-22", "Zed Traders", 70, { ...other, personId: "meera" }), upi("2026-12-21", "Quux", 50, other)] });
    openPage(<SortPage />);
    expect(asks()).toBe("Zed Traders?");
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect(screen.getByText("2 payments, ₹300").parentElement!.textContent).toBe("2 payments, ₹300 since 20 December");
    expect(card("To jog your memory").getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Tue 22 Dec, party₹200", "Sun 20 Dec, 10:05 AM₹100"]);
    fireEvent.click(button("Groceries"));
    expect(savedTxns().filter((t) => t.category === "groceries")).toHaveLength(2);
    expect(savedSettings().rules).toMatchObject([{ payee: "zed traders", category: "groceries" }]);
    expect(asks()).toBe("Quux?");
    fireEvent.click(button("Undo"));
    expect(savedTxns().filter((t) => t.category === "groceries")).toHaveLength(0);
    expect(savedSettings().rules).toEqual([]);
    expect(asks()).toBe("Zed Traders?");
    fireEvent.click(button("Keep as Other"));
    fireEvent.click(button("Education"));
    expect(asks()).toBe("All sorted");
    expect(screen.getByText("Quux is Education.")).toBeTruthy();
  });

  it("can skip, and come back to the skipped ones", () => {
    seedMoney({ txns: [upi("2026-12-21", "Quux", 50, other)] });
    openPage(<SortPage />);
    fireEvent.click(button("Skip for now"));
    expect(asks()).toBe("That’s all for now");
    fireEvent.click(button("Show the skipped ones"));
    expect(asks()).toBe("Quux?");
    expect(screen.getByText(/One tap files it, and every later payment/)).toBeTruthy();
  });

  it("asks about each payment for a payee where it varies", () => {
    seedMoney({ txns: [upi("2026-12-20", "Big Bazaar", 100, other), upi("2026-12-22", "Big Bazaar", 900, { ...other, time: "18:30" })] });
    openPage(<SortPage />);
    fireEvent.click(button("It varies, ask me"));
    expect(savedSettings().values.some((v) => v.key.startsWith("varies:"))).toBe(true);
    expect(screen.getByText("What did you buy from")).toBeTruthy();
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "It varies, ask me" })).toBeNull();
    fireEvent.click(button("Shopping"));
    expect(savedTxns().filter((t) => t.category === "shopping")).toHaveLength(1);
    expect(savedSettings().rules).toEqual([]);
    expect(asks()).toBe("Big Bazaar?");
    fireEvent.click(button("Undo"));
    expect(savedTxns().filter((t) => t.category === "shopping")).toHaveLength(0);
  });

  it("shows one long bar for many, and closes back to where you were", () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    window.history.pushState(null, "", "/money/sort");
    seedMoney({ values: [val("setup:money", 1)], txns: Array.from({ length: 13 }, (_, i) => upi("2026-12-20", `Shop ${"abcdefghijklm"[i]}x`, 10, other)) });
    openPage(<SortPage />);
    expect(screen.getByRole("progressbar", { name: "Payees sorted" }).children).toHaveLength(1);
    fireEvent.click(button("Close sorting"));
    expect(back).toHaveBeenCalled();
    back.mockRestore();
  });
});
