// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { routeFetch } from "@/test/pages";

// next/font only works inside Next's compiler; here each face is just its CSS variable's class.
vi.mock("next/font/google", () => ({
  Archivo: () => ({ variable: "font-display-var" }),
  JetBrains_Mono: () => ({ variable: "font-mono-var" }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/reel-radar" }));

import MoviesLayout, { metadata } from "./layout";

describe("movie app layout", () => {
  it("wraps the page in the dark Bold palette, both fonts and the tabs", () => {
    routeFetch({});
    const { container } = render(
      <MoviesLayout>
        <p>Inside</p>
      </MoviesLayout>
    );
    const box = container.firstElementChild!;
    expect(box.getAttribute("data-theme")).toBe("dark");
    expect(box.className).toContain("bf ");
    expect(box.className).toContain("font-display-var");
    expect(box.className).toContain("font-mono-var");
    expect(screen.getByText("Inside")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Tabs" })).toBeTruthy();
    expect(metadata.title).toBe("Reel Radar");
  });
});
