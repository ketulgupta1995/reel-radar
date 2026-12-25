// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MoneyIcon } from "./MoneyIcon";
import type { CategoryId } from "@/lib/money/money";

describe("MoneyIcon", () => {
  it("draws a category's icon, and the box for an id it doesn't know", () => {
    const { container } = render(
      <>
        <MoneyIcon name="food" />
        <MoneyIcon name={"travel" as CategoryId} />
      </>,
    );
    expect([...container.querySelectorAll("svg")].map((s) => s.getAttribute("data-icon"))).toEqual(["food", "other"]);
  });
});
