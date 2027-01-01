// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, TODAY, asLaptop, button, card, endPage, meera, openPage, savedTxns, seedMoney } from "@/test/moneyPage";
import { bank, pay } from "@/test/money";
import NowPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money" }));
afterEach(endPage);

const CASH = { ...bank([["2026-12-01", 500]]), id: "cash-in-hand", name: "Cash", spend: "cash" as const };
const open = () => {
  fireEvent.click(screen.getAllByRole("button", { name: "Add payments" })[0]);
  return within(screen.getByRole("dialog", { name: "Add payments" }));
};
const line = (n: number) => within(screen.getByRole("listitem", { name: `Payment ${n}` }));
const put = (n: number, label: string, value: string) => fireEvent.change(line(n).getByLabelText(label), { target: { value } });

it("saves several at once: an amount, a category and whom it was for", () => {
  seedMoney({ people: [meera] });
  openPage(<NowPage />);
  const s = open();
  expect((s.getByRole("button", { name: "Type an amount" }) as HTMLButtonElement).disabled).toBe(true);
  put(1, "Amount", "640");
  put(1, "Category", "groceries");
  fireEvent.click(s.getByRole("button", { name: "Another payment" }));
  put(2, "Amount", "1,200");
  put(2, "Category", "shopping");
  put(2, "Who it was for", "meera");
  put(2, "Day", "2026-12-23");
  fireEvent.click(line(2).getByRole("button", { name: "Name or note" }));
  put(2, "Name or note", "Shoes");
  fireEvent.click(s.getByRole("button", { name: "Another payment" }));
  expect((line(3).getByLabelText("Day") as HTMLInputElement).value).toBe("2026-12-23"); // the day of the one above
  put(3, "Amount", "500");
  put(3, "Category", "family");
  put(3, "Who it was for", "meera");
  fireEvent.click(s.getByRole("button", { name: "Another payment" }));
  put(4, "Amount", "180");
  put(4, "Category", "food");
  put(4, "Who it was for", "me");
  put(4, "Day", "2027-02-01"); // not yet: today
  fireEvent.click(s.getByRole("button", { name: "Another payment" })); // left empty: not saved
  expect(s.getByRole("status").textContent).toBe("Leaves ₹77,480 for December");
  fireEvent.click(s.getByRole("button", { name: "Save 4 payments, ₹2,520" }));
  const by = (n: number) => savedTxns().find((t) => t.amount === n)!;
  expect(savedTxns()).toHaveLength(4);
  expect(by(640)).toMatchObject({ payee: "Payment", category: "groceries", home: true, personId: "me", kind: "spend", source: "manual", date: TODAY });
  expect(by(640).member).toBeUndefined();
  expect(by(1200)).toMatchObject({ payee: "Shoes", member: "meera", date: "2026-12-23" });
  expect(by(500)).toMatchObject({ kind: "settlement", personId: "meera", payee: "Meera", category: "family" });
  expect(by(180)).toMatchObject({ home: false, date: TODAY });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(card("December").getByText("₹2,520")).toBeTruthy(); // the page under it has them at once
});

it("says what is missing, and removes a line", () => {
  seedMoney({ savings: { holdings: [SALARY_BANK, CASH] } });
  openPage(<NowPage />);
  const s = open();
  expect(line(1).queryByRole("button", { name: /Remove/ })).toBeNull();
  put(1, "Amount", "90");
  fireEvent.click(s.getByRole("button", { name: "Another payment" }));
  put(2, "Amount", "lots");
  fireEvent.click(s.getByRole("button", { name: /^Save 2/ }));
  expect(s.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Pick a category.", "Type an amount, like 640."]);
  expect(savedTxns()).toEqual([]);
  fireEvent.click(line(2).getByRole("button", { name: "Remove payment 2" }));
  put(1, "Category", "transport");
  fireEvent.change(s.getByLabelText("Paid with"), { target: { value: "cash" } });
  fireEvent.click(s.getByRole("button", { name: "Save 1 payment, ₹90" }));
  expect(savedTxns()).toMatchObject([{ payee: "Cash", source: "cash", category: "transport" }]);
});

it("keeps what was typed when it is closed by mistake, and starts with how you paid last", () => {
  seedMoney({ txns: [pay("2026-12-20", "Shop", 10, { source: "paytm", id: "0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a" })] });
  openPage(<NowPage />);
  let s = open();
  expect((s.getByLabelText("Paid with") as HTMLSelectElement).value).toBe("paytm");
  put(1, "Amount", "75");
  put(1, "Category", "food");
  fireEvent.click(s.getByRole("button", { name: "Close Add payments" }));
  s = open();
  expect((line(1).getByLabelText("Amount") as HTMLInputElement).value).toBe("75");
  fireEvent.click(s.getByRole("button", { name: "Save 1 payment, ₹75" }));
  s = open();
  expect((line(1).getByLabelText("Amount") as HTMLInputElement).value).toBe(""); // saved, so forgotten
});

it("is a row for each on a laptop, where Enter adds another", () => {
  asLaptop();
  seedMoney();
  openPage(<NowPage />);
  const s = open();
  const form = s.getByLabelText("Amount").closest("form")!;
  fireEvent.submit(form); // nothing typed yet
  expect(s.getAllByRole("listitem")).toHaveLength(1);
  put(1, "Amount", "50");
  put(1, "Name or note", "Tea");
  fireEvent.submit(form);
  expect(s.getAllByRole("listitem")).toHaveLength(2);
  put(1, "Amount", "");
  put(1, "Name or note", "");
  fireEvent.click(s.getByRole("button", { name: "Use the keypad" }));
  expect(screen.getByRole("dialog", { name: "Add a payment" })).toBeTruthy();
  fireEvent.click(button("Close Add a payment"));
  expect(savedTxns()).toEqual([]);
});

it("offers cash only once it has been counted", () => {
  seedMoney();
  openPage(<NowPage />);
  const choices = [...(open().getByLabelText("Paid with") as HTMLSelectElement).options].map((o) => o.text);
  expect(choices).toEqual(["Bank account", "Google Pay", "Paytm"]);
});
