// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configure, fireEvent, render, screen, within } from "@testing-library/react";
import { epubFile } from "@/test/epub";
import { routeFetch } from "@/test/pages";
import { addUpload, savePosition } from "@/lib/books/books";
import { addEntry, setFinished } from "@/lib/books/booksDoc";
import BooksLayout from "./layout";
import BooksPage from "./page";
import { spineWidth } from "./Shelf";

vi.mock("next/navigation", () => ({ usePathname: () => "/books" }));

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
});
afterEach(() => vi.unstubAllGlobals());

const book = async (title: string) => (await addUpload(await epubFile({ title, chapters: [["One", [`${title} begins.`, "It goes on."]]] }))).entry;

describe("The shelves", () => {
  it("makes a longer book's spine thicker, within limits", () => {
    expect(spineWidth(undefined)).toBe(40);
    expect(spineWidth([])).toBe(40);
    expect(spineWidth([10])).toBe(34);
    expect(spineWidth([2000, 2000])).toBe(44);
    expect(spineWidth([90000])).toBe(64);
  });

  it("faces out the book you were reading, and any other whose spine you tap", async () => {
    const one = await book("One");
    const two = await book("Two");
    savePosition(one.id, 0, 1);
    render(<BooksPage />);
    const shelf = await screen.findByLabelText("Your library");
    expect(within(shelf).getByRole("region", { name: "Continue" }).textContent).toContain("One");
    fireEvent.click(within(shelf).getByRole("button", { name: "Two, Not started" }));
    const card = within(shelf).getByRole("region", { name: "About Two" });
    expect(within(card).getByRole("link", { name: "Start listening" }).getAttribute("href")).toBe(`/books/${two.id}?listen=1`);
    expect(within(shelf).getByRole("link", { name: "Open Two" }).getAttribute("href")).toBe(`/books/${two.id}`);
    expect(within(shelf).queryByRole("region", { name: "Continue" })).toBeNull();
    expect(within(shelf).getByRole("button", { name: /^One, Chapter 1 of 1/ })).toBeTruthy();
  });

  it("keeps finished books as spines until one is tapped, then offers only Open", async () => {
    const done = await book("Done");
    setFinished(done.id, true);
    render(<BooksPage />);
    const shelf = await screen.findByLabelText("Finished books");
    expect(within(shelf).queryByRole("link")).toBeNull();
    fireEvent.click(within(shelf).getByRole("button", { name: /^Done, Finished/ }));
    const card = within(shelf).getByRole("region", { name: "About Done" });
    expect(within(card).getAllByRole("link").map((l) => l.textContent)).toEqual(["Open"]);
    expect(within(card).getByRole("button", { name: "More for Done" })).toBeTruthy();
  });

  it("marks a book stored online and one that isn't here, which can't be opened", async () => {
    const here = await book("Here");
    savePosition(here.id, 0, 1); // so it faces out
    addEntry({ ...here, id: "aaaaaaaaaaaaaaaa", hash: "a", title: "Online", fileParts: 1, addedAt: 2 });
    addEntry({ ...here, id: "bbbbbbbbbbbbbbbb", hash: "b", title: "Gone", fileParts: undefined, addedAt: 1 });
    render(<BooksPage />);
    const shelf = await screen.findByLabelText("Your library");
    const online = await within(shelf).findByRole("button", { name: "Online, Not started" });
    await within(online).findByRole("img", { name: "Stored online" });
    fireEvent.click(within(shelf).getByRole("button", { name: "Gone, Not started" }));
    expect(within(shelf).getByRole("img", { name: "Not on this device" })).toBeTruthy();
    expect(within(shelf).queryByRole("link")).toBeNull();
    expect(screen.getByLabelText("What the badges mean").textContent).toContain("Stored online");
    expect(within(shelf).getByLabelText("Add the file for Gone")).toBeTruthy();
  });

  it("opens an article's actions from its ⋯", async () => {
    const here = await book("Here");
    addEntry({ ...here, id: "abcdef0123456789", title: "A Web Page", source: "article", sourceId: "article:https://example.com/p" });
    render(<BooksPage />);
    const more = await screen.findByRole("button", { name: "More for A Web Page" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("false");
  });

  // jsdom has no layout, so this checks the classes that keep the page as wide as a phone.
  it("lets no long title or word widen the page", async () => {
    const here = await book("Here");
    addEntry({ ...here, id: "abcdef0123456789", title: "A long article title ".repeat(6), source: "article", sourceId: "article:https://example.com/p" });
    const { container } = render(
      <BooksLayout>
        <BooksPage />
      </BooksLayout>
    );
    const articles = await screen.findByRole("region", { name: "Articles" });
    expect(articles.parentElement!.classList).toContain("grid-cols-1");
    expect(container.firstElementChild!.classList).toContain("break-words");
  });

  it("keeps search behind its button once you have books, and clears it on closing", async () => {
    await book("Here");
    render(<BooksPage />);
    await screen.findByLabelText("Your library");
    const button = screen.getByRole("button", { name: "Search" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    const box = screen.getByRole("searchbox") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "h" } });
    fireEvent.click(button);
    expect(box.value).toBe("");
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});
