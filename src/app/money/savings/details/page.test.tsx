// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { VALUES, asLaptop, card, endPage, openPage, seedMoney } from "@/test/moneyPage";
import { val } from "@/test/money";
import type { Holding, Snapshot } from "@/lib/money/savings";
import DetailsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/savings/details" }));
afterEach(endPage);

const snap = (holdingId: string, month: string, value: number): Snapshot => ({ id: `${holdingId}:${month}`, holdingId, month, value, updatedAt: 1 });
const fd = (id: string, deposit: number, rate: number): Holding => ({ id, name: `${id} FD`, bank: `${id} Bank`, categoryId: "fd", updatedAt: 1, fd: { deposit, start: "2026-04-01", termMonths: 24, compounding: "yearly", payout: "monthly", autoRenew: false, rates: [{ from: "2026-04-01", rate, confirmed: true }] } });
const seed = () => seedMoney({
  values: [...VALUES, val("inflation", 5)],
  savings: {
    holdings: [fd("City", 600000, 9), fd("Town", 100000, 7), { id: "ppf", name: "PPF", categoryId: "pf-ppf", rate: 7.1, taxFree: true, updatedAt: 1 }, { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 }],
    snapshots: [snap("ppf", "2026-11", 200000), snap("ppf", "2026-12", 212500), snap("fund", "2026-11", 50000), snap("fund", "2026-12", 45000)],
  },
});
const list = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent);
const pairs = (name: string) => card(name).getAllByRole("term").map((dt) => dt.parentElement!.textContent);

it("says where the money is, what it earns and what moved", () => {
  seed();
  openPage(<DetailsPage />);
  expect(list("Where it’s kept").join("|")).toMatch(/City Bank63%, ₹1,00,000 over the cover₹6,00,000/);
  expect(list("Where it’s kept").join("|")).toMatch(/Town Bank10%, inside the ₹5 lakh cover/);
  expect(list("Where it’s kept").join("|")).toMatch(/government backed.*not a bank deposit/);
  expect(pairs("What it really earns")).toContain("City FD6.2%");
  expect(card("What it really earns").getByText(/Only .* are clearly ahead of it/)).toBeTruthy();
  expect(pairs("What moved in December")).toEqual(expect.arrayContaining(["PF and PPF+₹12,500", "Mutual funds−₹5,000"]));
  expect(card("How soon you can use it").getByText("In a few days")).toBeTruthy();
  expect(pairs("Tax on interest").map((p) => p!.replace(/₹.*/, ""))).toEqual(["Interest since April", "Tax at 31.2%", "Already cut by banks (TDS), about", "Still to pay"]);
});

it("uses tables on a laptop", () => {
  asLaptop();
  seed();
  openPage(<DetailsPage />);
  const row = (c: string, name: string) => within(card(c).getByRole("rowheader", { name }).closest("tr")!).getAllByRole("cell").map((x) => x.textContent);
  expect(row("Where it’s kept", "Town Bank")).toEqual(["₹1,00,000", "10%", "Covered"]);
  expect(row("What it really earns", "City FD")).toEqual(["9.0%", "6.2%", "+1.2%"]);
  expect(row("What it really earns", "Town FD")).toEqual(["7.0%", "4.8%", "−0.2%"]);
});

it("has little to say without accounts", () => {
  seedMoney({ savings: { holdings: [] } });
  openPage(<DetailsPage />);
  expect(card("Nothing yet")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Tax on interest" })).toBeNull();
});
