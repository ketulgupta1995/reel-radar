// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { card, endPage, openPage, savedValue, seedMoney } from "@/test/moneyPage";
import PlanPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/plan" }));
afterEach(endPage);

const type = (label: string, value: string) => {
  const box = screen.getByLabelText(label);
  fireEvent.change(box, { target: { value } });
  fireEvent.blur(box);
};
const payday = (value: string) => fireEvent.change(screen.getByLabelText("Comes on"), { target: { value } });
const parts = () => card("So each month").getAllByRole("listitem").map((x) => x.textContent);

it("saves the target, the salary, its day and a limit, and clears them", () => {
  seedMoney({ values: [] });
  openPage(<PlanPage />);
  expect(card("So each month").getByText(/Fill in both to see it/)).toBeTruthy();
  type("Target, the total you want to reach", "50,00,000");
  type("Salary", "65,000");
  payday("28");
  type("Or a spending limit for the month", "30000");
  expect(["target", "income", "salaryDay", "limit:total"].map(savedValue)).toEqual([5000000, 65000, 28, 30000]);
  expect(screen.getByText("₹50 lakh")).toBeTruthy();
  expect(parts()).toEqual(["To spend ₹30,000"]);
  type("Or a spending limit for the month", "lots");
  expect(screen.getByText(/Type an amount, like/)).toBeTruthy();
  type("Or a spending limit for the month", "");
  payday("");
  expect([savedValue("limit:total"), savedValue("salaryDay")]).toEqual([undefined, undefined]);
});

it("shows what saving first leaves for the family and for you", () => {
  seedMoney();
  openPage(<PlanPage />);
  type("Save each month", "60,000");
  expect(parts()).toEqual(["Save ₹60,000", "To spend ₹60,000"]);
  expect(screen.queryByLabelText("Or a spending limit for the month")).toBeNull(); // the plan takes its place
  type("Family each month", "40,000");
  expect(parts()).toEqual(["Save ₹60,000", "Family ₹40,000", "You ₹20,000"]);
  type("Family each month", "70,000");
  expect(screen.getByRole("alert").textContent).toBe("The family’s amount is more than the ₹60,000 a month can spend.");
  expect([savedValue("goal"), savedValue("budget:home")]).toEqual([60000, 70000]);
  expect(screen.getByRole("link", { name: "Try a what if" }).getAttribute("href")).toBe("/money/what-if");
});
