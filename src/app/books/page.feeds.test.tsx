// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { jsonResponse } from "@/test/fixtures";
import { routeFetch } from "@/test/pages";
import { loadLibrary } from "@/lib/books/books";
import { followFeed, loadFeeds } from "@/lib/books/booksDoc";
import { SHARED_TEXT_KEY } from "@/lib/books/articleUrl";
import BooksPage from "./page";

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

const FEED = "https://blog.example/feed";
const feed = (n: number) =>
  `<rss><channel><title>The Blog</title>${Array.from({ length: n }, (_, i) => `<item><title>Post ${i + 1}</title><link>https://blog.example/${i + 1}</link></item>`).join("")}</channel></rss>`;
const page = (title: string) =>
  `<html><head><title>${title}</title></head><body><article><h1>${title}</h1><p>The clock in the square has run fast for as long as anyone can remember, and nobody minds.</p><p>Last week the council voted to repair it at last, and the baker was not pleased.</p></article></body></html>`;
const serve = (posts: number, broken = "") =>
  routeFetch({
    "/api/books/article": (u: URL) => {
      const url = u.searchParams.get("url")!;
      if (u.searchParams.get("feed")) return { html: feed(posts), url };
      return url === broken ? jsonResponse({ error: "That site answered with an error (403)." }, { status: 502 }) : { html: page(`Post ${url.split("/").pop()}`), url };
    },
  });

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
});
afterEach(() => vi.unstubAllGlobals());

const openAdd = () => fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
// The posts are behind one line; the first look opens it.
const newList = async () => {
  const line = await screen.findByRole("button", { name: /new posts? from 1 site/ });
  if (line.getAttribute("aria-expanded") === "false") fireEvent.click(line);
  return screen.findByRole("list", { name: "New posts to add" });
};

describe("pasted text", () => {
  it("is added among the articles, with a title of your own", async () => {
    render(<BooksPage />);
    openAdd();
    fireEvent.submit(screen.getByLabelText("Text to listen to")); // empty: nothing happens
    expect(screen.queryByRole("button", { name: "Add text" })).toBeNull();
    type("Text to listen to", "Remember the milk.\n\nAnd the bread.");
    type("Title for the text", "Shopping");
    fireEvent.click(screen.getByRole("button", { name: "Add text" }));
    expect(await screen.findByText("Added “Shopping”.")).toBeTruthy();
    expect(within(await screen.findByRole("list", { name: "Your articles" })).getByText("Shopping")).toBeTruthy();
    expect(screen.queryByLabelText("Text to listen to")).toBeNull();
  });

  it("says when there is nothing to read, and keeps what you pasted", async () => {
    render(<BooksPage />);
    openAdd();
    type("Text to listen to", "...");
    fireEvent.click(screen.getByRole("button", { name: "Add text" }));
    expect(await screen.findByText("There's no text to read there.")).toBeTruthy();
    expect((screen.getByLabelText("Text to listen to") as HTMLTextAreaElement).value).toBe("...");
  });
});

describe("text shared from the Planner", () => {
  const share = (text: string) => sessionStorage.setItem(SHARED_TEXT_KEY, JSON.stringify({ title: "Shared note", text }));

  it("is added on opening, once", async () => {
    share("Hello there.\n\nGoodbye.");
    render(<BooksPage />);
    expect(await screen.findByText("Added “Shared note”.")).toBeTruthy();
    expect(loadLibrary()).toHaveLength(1);
    expect(sessionStorage.getItem(SHARED_TEXT_KEY)).toBeNull();
  });

  it("waits in the text box when it can't be added", async () => {
    share("...");
    render(<BooksPage />);
    expect(await screen.findByText("There's no text to read there.")).toBeTruthy();
    expect((screen.getByLabelText("Text to listen to") as HTMLTextAreaElement).value).toBe("...");
  });
});

describe("sites you follow", () => {
  it("shows a followed site's newest posts, adds one, skips one, and unfollows", async () => {
    serve(5);
    render(<BooksPage />);
    openAdd();
    type("Site to follow", FEED);
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    expect(await screen.findByText(/^Following The Blog/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "3 new posts from 1 site" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "New posts to add" })).toBeNull();
    const list = await newList();
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);

    fireEvent.click(within(list).getByRole("button", { name: "Skip Post 2" }));
    expect(within(list).queryByText("Post 2")).toBeNull();
    fireEvent.click(within(list).getByRole("button", { name: "Add Post 1" }));
    expect(await screen.findByText("Added “Post 1”.")).toBeTruthy();
    expect(loadLibrary()[0]).toMatchObject({ sourceId: "article:https://blog.example/1" });
    expect(within(await newList()).getAllByRole("listitem")).toHaveLength(1);

    type("Site to follow", FEED);
    fireEvent.submit(screen.getByLabelText("Site to follow"));
    expect(await screen.findByText("You already follow The Blog.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unfollow The Blog" }));
    expect(loadFeeds()).toEqual([]);
    expect(screen.queryByRole("list", { name: "New posts to add" })).toBeNull();
  });

  it("checks sites on opening, adds a page of posts at once, and keeps one that can't be fetched", async () => {
    followFeed(FEED, "The Blog", []);
    serve(9, "https://blog.example/3");
    render(<BooksPage />);
    await newList();
    expect(screen.getByText("1 more after these.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add these 8" }));
    expect(await screen.findByText(/^Added 7 articles\. 1 couldn't be added\. Couldn't add “Post 3”: That site answered with an error \(403\)\./)).toBeTruthy();
    expect(within(await newList()).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Add Post 3" }));
    expect(await screen.findByText(/^Couldn't add “Post 3”/)).toBeTruthy();
  });

  it("checks again when told to, saying which site failed, and why a site can't be followed", async () => {
    followFeed(FEED, "The Blog", []);
    serve(1);
    render(<BooksPage />);
    await newList();
    routeFetch({ "/api/books/article": () => jsonResponse({ error: "Couldn't reach that site." }, { status: 502 }) });
    openAdd();
    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    expect(await screen.findByText("Last check failed: Couldn't reach that site.")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("button", { name: "Check now" })).toBeTruthy());
    type("Site to follow", "other.example");
    fireEvent.click(screen.getByRole("button", { name: "Follow" }));
    expect(await screen.findByText("Couldn't reach that site.")).toBeTruthy();
  });
});
