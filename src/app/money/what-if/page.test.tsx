// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { SALARY_BANK, VALUES, asLaptop, button, card, endPage, openPage, savedSavings, savedValue, seedMoney } from "@/test/moneyPage";
import { pay, val } from "@/test/money";
import WhatIfPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/what-if" }));
afterEach(endPage);

const held = (id: string, value: number) => ({ id: `${id}:2026-12`, holdingId: id, month: "2026-12", value, updatedAt: 1 });
const fund = { id: "fund", name: "Index fund", categoryId: "mutual-funds", updatedAt: 1 };
// Nothing grows and no price rises, so the dates can be worked out by hand: 5,00,000 to go at 50,000 a month.
const STILL = [val("grow", 0), val("inflation", 0), val("raise", 0)];
const seed = (values = STILL, extra = {}) => seedMoney({ values: [...VALUES.filter((v) => !values.some((x) => x.key === v.key || (x.key === "income" && v.key.startsWith("salary:")))), val("target", 600000), val("goal", 50000), ...values, ...(values.some((v) => v.key === "income") ? [val("salary:2026-12", 50000)] : [])], savings: { holdings: [SALARY_BANK, fund], snapshots: [held("bank-1", 80000), held("fund", 20000)] }, ...extra });
const result = () => screen.getByRole("region", { name: "The result" }).textContent!;
const status = () => within(screen.getByRole("region", { name: "The result" })).getByRole("status").textContent;
const press = (name: string, times = 1) => { for (let i = 0; i < times; i++) fireEvent.click(button(name)); };
const type = (label: string, value: string) => { const box = screen.getByLabelText(label); fireEvent.focus(box); fireEvent.change(box, { target: { value } }); fireEvent.blur(box); };

it("shows how saving, a big purchase and months without pay move the date", () => {
  seed();
  openPage(<WhatIfPage />);
  expect(result()).toContain("You’d reach ₹6 lakh inOctober 2027The same month as your plan.");
  expect(button("Make this my plan")).toHaveProperty("disabled", true);
  type("Save each month", "1,00,000");
  expect(status()).toBe("5 months sooner than your plan");
  expect(card("What if you…").getByText("Your plan is ₹50,000. This leaves ₹20,000 of your salary to spend")).toBeTruthy();
  press("Undo all");
  press("Buy something big: more", 2);
  fireEvent.click(button("In 6 months"));
  expect(status()).toBe("2 months later than your plan");
  expect(result()).toContain("If your salary never risesDecember 2027");
  press("Undo all");
  type("Stop earning", "3");
  expect(status()).toBe("8 months later than your plan"); // three without the 50,000, and 2,10,000 of spending to save again
  expect(screen.getByText("Months without pay are only a test, so there is nothing to save.")).toBeTruthy();
  expect(button("Make this my plan")).toHaveProperty("disabled", true);
  type("Stop earning", "");
  press("Save each month: less", 20);
  expect(result()).toContain("This doesn’t reach your target within 60 years.");
  expect(savedValue("goal")).toBe(50000); // nothing is saved by trying
});

it("becomes the plan only when you say so", () => {
  seed();
  openPage(<WhatIfPage />);
  press("Save each month: more");
  fireEvent.click(button("7%"));
  press("Buy something big: more");
  fireEvent.click(button("2 years"));
  fireEvent.change(screen.getByLabelText("What is it?"), { target: { value: "Scooter" } });
  press("Stop earning: more");
  expect(screen.getByText("“Make this my plan” saves ₹55,000 a month, counts on a 7% raise each year and adds ₹50,000 to your big expenses. Months without pay are only a test.")).toBeTruthy();
  fireEvent.click(button("Make this my plan"));
  expect([savedValue("goal"), savedValue("raise")]).toEqual([55000, 7]);
  expect(savedSavings().expenses).toMatchObject([{ name: "Scooter", amount: 50000, due: "2028-12", yearly: false }]);
  expect(screen.getByText("This is your plan now.")).toBeTruthy();
  expect(status()).toBe("The same month as your plan.");
  fireEvent.click(button("No raise"));
  press("Buy something big: more");
  fireEvent.click(button("Make this my plan"));
  expect(savedValue("raise")).toBe(0); // kept as a real answer, not as "not set"
  expect(savedSavings().expenses.map((e) => e.name)).toContain("Big purchase");
});

it("says how long the money would last, shares apart", () => {
  seed(STILL, { txns: [pay("2026-11-05", "Shop", 8000)] });
  openPage(<WhatIfPage />);
  const c = card("If your pay stopped");
  expect(c.getByText("10 months")).toBeTruthy();
  expect(c.getByText("2 more months")).toBeTruthy();
  expect(card("What if you…").getByText("From next month, spending ₹8,000 a month")).toBeTruthy();
});

it("shows what it assumes, and changes each one", () => {
  seed([]);
  openPage(<WhatIfPage />);
  const c = card("What this assumes");
  expect(c.getByText("Shares and funds in it").parentElement!.textContent).toContain("6% a year");
  fireEvent.click(c.getByRole("button", { name: "Change these" }));
  type("Shares and funds in it (% a year)", "9");
  type("Prices rise (% a year)", "lots");
  expect(c.getByRole("alert").textContent).toBe("A number from 0 to 20.");
  type("Prices rise (% a year)", "4");
  type("Your money grows, after tax (% a year)", "7.5");
  expect(["grow:funds", "inflation", "grow"].map(savedValue)).toEqual([9, 4, 7.5]);
  fireEvent.click(c.getByRole("button", { name: "Work it out from my accounts" }));
  expect(savedValue("grow")).toBeUndefined();
  fireEvent.keyDown(screen.getByLabelText("Prices rise (% a year)"), { key: "Enter" });
  fireEvent.click(c.getByRole("button", { name: "Done" }));
  expect(c.getByText("Prices rise").parentElement!.textContent).toContain("4% a year");
});

it("has the choices beside the result on a laptop, and asks for a target first", () => {
  asLaptop();
  seed([...STILL, val("income", 50000)]);
  const { unmount } = openPage(<WhatIfPage />);
  expect(card("The result")).toBeTruthy();
  expect(card("If your pay stopped").getByText(/Once a month of spending is recorded/)).toBeTruthy();
  unmount();
  seedMoney();
  openPage(<WhatIfPage />);
  expect(card("No target yet").getByRole("link", { name: "Set a target" }).getAttribute("href")).toBe("/money/plan");
});

it("says what to save to get there by a year, and tries it", () => {
  seed();
  openPage(<WhatIfPage />);
  const c = card("Get there by a year");
  type("Reach it by the end of", "2027");
  // 5,00,000 in 12 months, in whole thousands.
  expect(c.getByRole("status").textContent).toBe("Save each month₹42,000₹8,000 less than your plan.");
  fireEvent.click(c.getByRole("button", { name: "Try this amount" }));
  expect(result()).toContain("December 2027");
  expect(c.getByRole("button", { name: "Shown in the result" })).toHaveProperty("disabled", true);
  expect(savedValue("goal")).toBe(50000);
  fireEvent.click(button("5%"));
  press("Reach it by the end of: more");
  expect(c.getByText(/^This goes up 5% a year/).textContent).toBe("This goes up 5% a year with your salary. If it never rises, it’s ₹21,000 a month.");
  type("Reach it by the end of", "20");
  expect(c.getByText("Pick a year from 2027 to 2085.")).toBeTruthy();
});
