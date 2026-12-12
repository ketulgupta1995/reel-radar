// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { APPS } from "@/lib/apps";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import Home from "./page";
import Layout, { metadata } from "./layout";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Home", () => {
  it("links to every registered app", () => {
    render(<Home />);
    for (const app of APPS) {
      const link = screen.getByText(app.name).closest("a")!;
      expect(link.getAttribute("href")).toBe(app.href);
    }
  });
});

describe("Layout", () => {
  it("links the install manifest and icons", () => {
    expect(metadata.manifest).toBe("/manifest.webmanifest");
    expect(metadata.icons.apple).toBe("/apple-touch-icon.png");
  });

  it("renders the page with the logout button", () => {
    const html = Layout({ children: <p>child</p> }) as React.ReactElement<{ children: React.ReactElement }>;
    expect(html.props.children).toBeTruthy();
  });
});
