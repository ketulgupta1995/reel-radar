// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { configure, fireEvent, render, screen } from "@testing-library/react";
import { loadLibrary } from "@/lib/books";
import { routeFetch } from "@/test/pages";

const readPhotos = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pagePhotos", async (original) => ({ ...(await original<typeof import("@/lib/pagePhotos")>()), readPhotos }));
import BooksPage from "./page";

configure({ asyncUtilTimeout: 5000 });
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
  render(<BooksPage />);
  fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
});
afterEach(() => vi.unstubAllGlobals());

const choose = (...names: string[]) => fireEvent.change(screen.getByLabelText("Choose photos of pages"), { target: { files: names.map((n) => new File(["x"], n)) } });
const box = () => screen.getByLabelText("Text to listen to") as HTMLTextAreaElement;

it("puts the text of the photos in the text box, to check and add as an article", async () => {
  readPhotos.mockResolvedValueOnce({ paragraphs: ["The clock ran", ], read: 1, hard: [], failed: [] });
  choose("p2.jpg", "p1.jpg");
  expect(await screen.findByText(/^Read 1 of 2 pages/)).toBeTruthy();
  expect(readPhotos.mock.calls[0][0].map((f: File) => f.name)).toEqual(["p1.jpg", "p2.jpg"]);
  readPhotos.mockResolvedValueOnce({ paragraphs: ["fast all day."], read: 1, hard: [], failed: [] });
  choose("p3.jpg");
  await screen.findByText(/^Read 1 of 1 page\./);
  expect(box().value).toBe("The clock ran fast all day.");
  fireEvent.change(screen.getByLabelText("Title for the text"), { target: { value: "Clock" } });
  fireEvent.click(screen.getByRole("button", { name: "Add text" }));
  expect(await screen.findByText("Added “Clock”.")).toBeTruthy();
  expect(loadLibrary()[0]).toMatchObject({ title: "Clock", source: "article" });
});

it("shows the page being read and can be stopped", async () => {
  readPhotos.mockImplementationOnce((_photos, onPage, signal: AbortSignal) => {
    onPage(2);
    return new Promise((resolve) => signal.addEventListener("abort", () => resolve({ paragraphs: ["One."], read: 1, hard: [], failed: [] })));
  });
  choose("a.jpg", "b.jpg");
  expect(await screen.findByText("Reading page 2 of 2…")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Stop" }));
  expect(await screen.findByText(/^Read 1 of 2 pages/)).toBeTruthy();
  expect(box().value).toBe("One.");
});

it("says so when the reader can't start", async () => {
  readPhotos.mockRejectedValueOnce(new Error("offline"));
  choose("a.jpg");
  expect(await screen.findByText(/^The page reader couldn't start/)).toBeTruthy();
  expect(screen.getByLabelText("Choose photos of pages")).toBeTruthy();
});
