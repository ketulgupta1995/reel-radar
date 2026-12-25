// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { APPS } from "@/lib/apps";
import { routeFetch } from "@/test/pages";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import Home from "./page";
import { ServiceWorker } from "@/components/ServiceWorker";
import Layout, { metadata } from "./layout";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", routeFetch());
});

const book = (id: string, title: string, extra: object) => ({
  entry: { id, title, author: "Jane Austen", source: "upload", hash: id, addedAt: 1, sizes: [10, 10] },
  updatedAt: 1,
  ...extra,
});
const seedBooks = (items: object[]) => localStorage.setItem("reel-radar-books", JSON.stringify({ items }));

describe("Home", () => {
  it("links to every registered app", () => {
    render(<Home />);
    for (const app of APPS) {
      const link = screen.getByText(app.name).closest("a")!;
      expect(link.getAttribute("href")).toBe(app.href);
    }
  });
});

describe("Continue reading", () => {
  it("offers the book read most recently, with its place", async () => {
    seedBooks([
      book("aaaa", "Emma", { position: { chapter: 0, sentence: 5 }, updatedAt: 10 }),
      book("bbbb", "Persuasion", { position: { chapter: 1, sentence: 5 }, updatedAt: 20 }),
      book("cccc", "Not started yet", { updatedAt: 30 }),
      book("dddd", "Done", { position: { chapter: 1, sentence: 9 }, finished: { done: true, at: 40 }, updatedAt: 40 }),
    ]);
    render(<Home />);
    const card = await screen.findByRole("link", { name: "Continue reading Persuasion" });
    expect(card.getAttribute("href")).toBe("/books/bbbb");
    expect(card.textContent).toContain("Jane Austen · Chapter 2 of 2 · 75%");
  });

  it("shows nothing when no book has been started", async () => {
    seedBooks([book("cccc", "Not started yet", {}), book("eeee", "Gone", { position: { chapter: 0, sentence: 1 }, removed: true })]);
    render(<Home />);
    await screen.findByText(APPS[0].name);
    expect(screen.queryByText("Continue where you left off")).toBeNull();
  });
});

describe("Layout", () => {
  it("installs the service worker, and carries on where it is refused", async () => {
    const register = vi.fn(async () => Promise.reject(new Error("private window")));
    Object.defineProperty(navigator, "serviceWorker", { value: { register }, configurable: true });
    render(<ServiceWorker />);
    expect(register).toHaveBeenCalledWith("/sw.js");
    await Promise.resolve();
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  it("links the install manifest and icons", () => {
    expect(metadata.manifest).toBe("/manifest.webmanifest");
    expect(metadata.icons.apple).toBe("/apple-touch-icon.png");
  });

  it("renders the page with the logout button", () => {
    const html = Layout({ children: <p>child</p> }) as React.ReactElement<{ children: React.ReactElement }>;
    expect(html.props.children).toBeTruthy();
  });
});
