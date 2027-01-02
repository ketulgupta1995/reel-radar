// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LineGraph, Ring } from "./charts";

afterEach(cleanup);

it("draws a ring of the parts that are more than nothing, and says them in words", () => {
  const { container, rerender } = render(<Ring label="Spent" slices={[{ label: "Food", value: 300, ink: "a" }, { label: "Refund", value: -50, ink: "b" }, { label: "Bills", value: 100, ink: "c" }]}>x</Ring>);
  expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Spent: Food ₹300, Bills ₹100");
  const [food, bills] = [...container.querySelectorAll("circle")].map((c) => [parseFloat(c.getAttribute("stroke-dasharray")!), Number(c.getAttribute("stroke-dashoffset"))]);
  expect((food[0] + 2.4) / (bills[0] + 2.4)).toBeCloseTo(3);
  expect(-bills[1]).toBeCloseTo(food[0] + 2.4); // where the first one ends
  rerender(<Ring label="Spent" slices={[]}>x</Ring>);
  expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Spent: nothing yet");
  expect(container.querySelectorAll("circle")).toHaveLength(1);
});

it("draws a line from two months on, flat when nothing changed", () => {
  const { container, rerender } = render(<LineGraph values={[5]} label="Total" />);
  expect(container.innerHTML).toBe("");
  rerender(<LineGraph values={[10, 20, 15]} label="Total" />);
  expect(container.querySelector("polyline")!.getAttribute("points")).toBe("0,88 50,12 100,50");
  rerender(<LineGraph values={[7, 7]} label="Total" />);
  expect(container.querySelector("polyline")!.getAttribute("points")).toBe("0,50 100,50");
});
