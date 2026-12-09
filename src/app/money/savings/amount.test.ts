import { describe, expect, it } from "vitest";
import { formatAmount, parseAmount, parseRate } from "./amount";

describe("amounts", () => {
  it("reads Indian-format text", () => {
    expect(parseAmount("3,21,560")).toBe(321560);
    expect(parseAmount(" ₹1,000.50 ")).toBe(1000.5);
    expect(parseAmount("0")).toBe(0);
  });
  it("refuses anything else", () => {
    for (const bad of ["", "abc", "-5", "1.234", "12x", "1e5"]) expect(parseAmount(bad)).toBeNull();
  });
  it("formats with Indian grouping", () => {
    expect(formatAmount(321560)).toBe("3,21,560");
    expect(formatAmount(0)).toBe("0");
  });
});

describe("rates", () => {
  it("reads a percent from 0 to 100", () => {
    expect(parseRate("7.25")).toBe(7.25);
    expect(parseRate(" 0 ")).toBe(0);
    for (const bad of ["", "abc", "-1", "101"]) expect(parseRate(bad)).toBeNull();
  });
});
