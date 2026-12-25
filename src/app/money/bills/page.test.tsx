// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, button, card, endPage, openPage, savedSavings, savedValue, seedMoney } from "@/test/moneyPage";
import { big, bill, pay, upi } from "@/test/money";
import BillsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/bills" }));
afterEach(endPage);

const rows = (name: string) => card(name).getAllByRole("listitem").map((li) => li.textContent);
const rent = bill("Rent", 22000, 2);
const net = bill("Internet", 1200, 27);
const sip = bill("Index SIP", 15000, 5, { kind: "saving", category: undefined });

describe("the list", () => {
  it("shows the plan, what is still to pay and what is paid", () => {
    seedMoney({
      txns: [upi("2026-12-02", "Rent", 22000, { category: "bills" }), upi("2026-11-28", "Video Club", 500, { category: "bills" }), pay("2026-12-07", "Video Club", 650, { category: "bills" })],
      savings: { recurring: [rent, net, sip, bill("Video Club", 500, 7), bill("Next", 10, 3, { startMonth: "2027-02" }), bill("Old", 20, 3, { endMonth: "2026-10" })], expenses: [big("Trip", 60000, "2027-05")] },
    });
    openPage(<BillsPage />);
    expect(screen.getByText("December, 2 of 4 paid")).toBeTruthy();
    expect(card("Your monthly plan").getByText("salary on the 1st")).toBeTruthy();
    // 1,20,000 − bills 23,700 − SIP 15,000 − 12,000 for the trip
    expect(card("Your monthly plan").getByText("₹69,300")).toBeTruthy();
    expect(card("Still to pay").getByText("Tap a bill to change or delete it.")).toBeTruthy();
    expect(rows("Still to pay")).toEqual(["Index SIP5 Dec, to savings₹15,000Paid", "Internet27 Dec₹1,200Paid"]);
    expect(rows("Paid")).toEqual(["Rent2 Dec, found in Google Pay₹22,000Undo", "Video Club7 Dec, was ₹500₹650Undo"]);
    expect(rows("Not this month")).toEqual(["NextStarts in February 2027₹10", "OldEnded in October 2026₹20"]);
  });

  it("ticks a bill, and takes a tick or a match back", () => {
    seedMoney({ txns: [upi("2026-12-02", "Rent", 22000)], savings: { recurring: [rent, net] } });
    openPage(<BillsPage />);
    fireEvent.click(button("Internet is paid"));
    expect(rows("Paid")[1]).toContain("27 Dec, you ticked it");
    expect(card("Still to pay").getByText("Everything for December is paid.")).toBeTruthy();
    fireEvent.click(button("Internet isn’t paid"));
    expect(savedSavings().ticks).toEqual([]);
    fireEvent.click(button("Rent isn’t paid"));
    expect(savedSavings().ticks).toMatchObject([{ id: "rent:2026-12", state: "unpaid" }]);
    expect(rows("Still to pay")).toHaveLength(2);
  });

  it("marks a skipped SIP, and a plan that is short or has no salary", () => {
    seedMoney({ savings: { recurring: [sip, bill("Huge", 200000, 1)], ticks: [{ id: "index-sip:2026-12", state: "paid", skip: true, updatedAt: 1 }] } });
    const { unmount } = openPage(<BillsPage />);
    expect(rows("Paid")[0]).toContain("Skipped this month");
    expect(card("Your monthly plan").getByText("₹95,000 short")).toBeTruthy();
    unmount();
    seedMoney({ values: [] });
    openPage(<BillsPage />);
    expect(screen.getByRole("link", { name: "Add your salary" })).toBeTruthy();
    expect(card("Still to pay").getByText(/Rent, subscriptions/)).toBeTruthy();
  });

  it("asks whether a payment made three months running is a bill", () => {
    const gym = ["09", "10", "11"].map((m) => upi(`2026-${m}-06`, "City Gym", 1500, { category: "health" }));
    const phone = ["09", "10", "11"].map((m) => upi(`2026-${m}-11`, "Phone Co", 400, { category: "other" }));
    seedMoney({ txns: [...gym, ...phone] });
    openPage(<BillsPage />);
    fireEvent.click(card("Is Phone Co a bill?").getByRole("button", { name: "No" }));
    expect(savedValue("notbill:phone co")).toBe(1);
    expect(screen.queryByRole("region", { name: "Is Phone Co a bill?" })).toBeNull();
    fireEvent.click(card("Is City Gym a bill?").getByRole("button", { name: "Add it" }));
    const s = within(screen.getByRole("dialog"));
    expect((s.getByLabelText("Name") as HTMLInputElement).value).toBe("City Gym");
    expect((s.getByLabelText("Amount") as HTMLInputElement).value).toBe("1,500");
    fireEvent.click(s.getByRole("button", { name: "Add" }));
    expect(savedSavings().recurring).toMatchObject([{ name: "City Gym", amount: 1500, day: 6, match: "City Gym", startMonth: "2026-09" }]);
    expect(screen.queryByRole("region", { name: "Is City Gym a bill?" })).toBeNull();
  });
});

describe("the form", () => {
  const form = () => within(screen.getByRole("dialog"));
  const set = (label: string, value: string) => fireEvent.change(form().getByLabelText(label), { target: { value } });
  const says = (words: string) => { fireEvent.submit(form().getByLabelText("Name").closest("form")!); expect(form().getByRole("alert").textContent).toContain(words); };

  it("checks each box and shows what is left", () => {
    seedMoney({ txns: ["09", "10", "11"].map((m) => pay(`2026-${m}-10`, "Cafe", 9000)) });
    openPage(<BillsPage />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add a bill or SIP" })[0]);
    says("Give it a name");
    set("Name", "Rent");
    says("Type the amount");
    set("Amount", "22,000");
    expect(form().getByText("₹98,000")).toBeTruthy();
    expect(form().getByText("You usually spend about ₹9,000 a month.")).toBeTruthy();
    set("Day of the month", "40");
    says("1 to 31");
    set("Day of the month", "2");
    set("First month", "");
    says("Pick the first month");
    set("First month", "2026-12");
    set("Last month", "2026-05");
    says("can’t be before");
    set("Last month", "");
    fireEvent.click(form().getByRole("button", { name: "More" }));
    fireEvent.click(form().getByRole("button", { name: "Health" }));
    set("Name in statements", "Landlord");
    fireEvent.click(form().getByRole("button", { name: "Add" }));
    expect(savedSavings().recurring).toMatchObject([{ name: "Rent", amount: 22000, day: 2, kind: "expense", category: "health", match: "Landlord", startMonth: "2026-12" }]);
  });

  it("links a SIP to an account, and changes or deletes one", () => {
    seedMoney({ savings: { holdings: [SALARY_BANK, { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 }], recurring: [net] } });
    openPage(<BillsPage />);
    fireEvent.click(button("Internet"));
    set("Amount", "2,00,000");
    expect(form().getByText("₹80,000 short")).toBeTruthy();
    fireEvent.click(form().getByRole("button", { name: "Goes to savings" }));
    expect(within(form().getByLabelText("Goes into")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Not linked to an account", "Index fund"]);
    set("Goes into", "fund");
    set("Last month", "2027-03");
    fireEvent.click(form().getByRole("button", { name: "Save" }));
    expect(savedSavings().recurring).toMatchObject([{ id: "internet", kind: "saving", holdingId: "fund", endMonth: "2027-03" }]);
    expect(savedSavings().recurring[0].category).toBeUndefined();
    fireEvent.click(button("Internet"));
    fireEvent.click(form().getByRole("button", { name: "Delete" }));
    fireEvent.click(form().getByRole("button", { name: "Delete it" }));
    expect(savedSavings().recurring).toEqual([]);
  });
});
