// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { loadLibrary } from "@/lib/books/books";
import type { Job, ReadPage } from "@/lib/books/pagePhotos";
import { routeFetch } from "@/test/pages";

type ReadPages = typeof import("@/lib/books/pagePhotos").readPages;
const fake = vi.hoisted(() => ({ readPages: vi.fn(), previewOf: vi.fn() }));
vi.mock("@/lib/books/pagePhotos", async (original) => ({ ...(await original<typeof import("@/lib/books/pagePhotos")>()), ...fake }));
import BooksPage from "./page";

configure({ asyncUtilTimeout: 5000 });

// Each photo's "text" is its file name without the ending; a word starting with "?" is doubtful.
const pageFor = (photo: Blob): ReadPage => {
  const words = (photo as File).name.replace(/\.\w+$/, "").split(" ").map((w) => ({ text: w.replace("?", ""), confidence: w.startsWith("?") ? 20 : 95 }));
  return { confidence: 90, blocks: [{ paragraphs: [{ lines: [{ text: words.map((w) => w.text).join(" "), bbox: { y0: 0, y1: 10 }, words }] }] }] };
};
const readAll: ReadPages = async (jobs, onStart, onRead) => {
  for (const { id, photo } of jobs) {
    onStart(id);
    onRead(id, (photo as File).name.startsWith("bad") ? null : pageFor(photo));
  }
};
const names = (call = 0) => (fake.readPages.mock.calls[call][0] as Job[]).map((j) => (j.photo as File).name);

let made = 0;
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  routeFetch();
  URL.revokeObjectURL = vi.fn();
  fake.previewOf.mockReset().mockImplementation(async (photo: File) => {
    if (photo.name.endsWith(".heic")) throw new Error("no");
    return `blob:${++made}`;
  });
  fake.readPages.mockReset().mockImplementation(readAll);
  render(<BooksPage />);
  fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
});
afterEach(() => vi.unstubAllGlobals());

const pick = (label: string, ...files: string[]) => fireEvent.change(screen.getByLabelText(label), { target: { files: files.map((n) => new File(["x"], n)) } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const start = async (...files: string[]) => {
  pick("Choose photos of pages", ...files);
  await waitFor(() => expect(screen.queryByText("Opening photos…")).toBeNull());
};
const pageItem = (n: number) => within(screen.getByRole("listitem", { name: `Page ${n}` }));

it("orders, reads, checks and adds pages as one article", async () => {
  await start("2 fast ?a11 day..jpg", "1 The clock ran.jpg", "3 spare.jpg");
  press("Move page 2 earlier");
  press("Move page 1 later");
  press("Remove page 3");
  press("Read 2 pages");
  expect(await screen.findByText("1 doubtful place marked")).toBeTruthy();
  expect(names()).toEqual(["1 The clock ran.jpg", "2 fast ?a11 day..jpg"]);
  expect(screen.getByText("a11").tagName).toBe("MARK");
  press("Edit the text of page 2");
  fireEvent.change(screen.getByLabelText("Text of page 2"), { target: { value: "fast all day." } });
  press("Edit the text of page 1");
  fireEvent.change(screen.getByLabelText("Text of page 1"), { target: { value: "The clock ran" } });
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Clock" } });
  press("Add");
  expect(await screen.findByText("Added “Clock”.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(loadLibrary()[0]).toMatchObject({ title: "Clock", source: "article", sizes: [2] }); // the title, and one sentence over both pages
});

it("reads a page again once it's cropped, turned or retaken, and leaves the others", async () => {
  await start("a.jpg", "bad.jpg");
  press("Read 2 pages");
  expect(await screen.findByText("Couldn't be read. Retake it?")).toBeTruthy();
  expect(screen.getByText("Page 2 has no text and will be left out.")).toBeTruthy();
  fireEvent.click(pageItem(1).getByRole("button", { name: "Crop or turn" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "Top left corner" }), { key: "ArrowRight" });
  press("Turn ↻");
  await waitFor(() => expect(fake.previewOf).toHaveBeenLastCalledWith(expect.anything(), 1));
  await waitFor(() => expect(screen.getByRole("button", { name: "Done" })).toHaveProperty("disabled", false));
  press("Done");
  await waitFor(() => expect(fake.readPages).toHaveBeenCalledTimes(2));
  expect(fake.readPages.mock.calls[1][0]).toMatchObject([{ view: { turn: 1, crop: { left: 0, top: 0.01, right: 1, bottom: 1 } } }]);
  await waitFor(() => expect(pageItem(2).getByLabelText("Retake")).toHaveProperty("disabled", false));
  fireEvent.change(pageItem(2).getByLabelText("Retake"), { target: { files: [new File(["x"], "better.jpg")] } });
  expect(await screen.findByText("better")).toBeTruthy();
  expect(names(2)).toEqual(["better.jpg"]);
});

it("leaves a page alone when the crop screen is closed without a change", async () => {
  await start("a.jpg");
  press("Read 1 page");
  await screen.findByText("a");
  await waitFor(() => expect(pageItem(1).getByRole("button", { name: "Crop or turn" })).toHaveProperty("disabled", false));
  fireEvent.click(pageItem(1).getByRole("button", { name: "Crop or turn" }));
  press("Done");
  expect(fake.readPages).toHaveBeenCalledOnce();
});

it("can be stopped, keeping the pages read, and reads the rest later", async () => {
  fake.readPages.mockImplementationOnce((jobs: Job[], onStart: (id: number) => void, onRead: (id: number, p: ReadPage) => void, signal: AbortSignal) => {
    onRead(jobs[0].id, pageFor(jobs[0].photo));
    onStart(jobs[1].id);
    return new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
  });
  await start("a.jpg", "b.jpg");
  press("Read 2 pages");
  expect(await screen.findByText("Reading page 2 (2 of 2)…")).toBeTruthy();
  press("Stop");
  fireEvent.click(await screen.findByRole("button", { name: "Read the other 1 page" }));
  expect(await screen.findByText("b")).toBeTruthy();
  expect(names(1)).toEqual(["b.jpg"]);
});

it("says what went wrong and keeps the pages", async () => {
  await start("a.jpg", "b.heic");
  expect(screen.getByText("Couldn't open b.heic. Try JPEG or PNG photos.")).toBeTruthy();
  fake.readPages.mockRejectedValueOnce(new Error("offline"));
  press("Read 1 page");
  expect(await screen.findByText(/^The page reader couldn't start/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add" })).toHaveProperty("disabled", true);
});

it("asks before throwing pages away", async () => {
  await start("a.jpg");
  press("Close");
  press("Keep");
  expect(screen.getByRole("listitem", { name: "Page 1" })).toBeTruthy();
  press("Close");
  press("Discard");
  expect(screen.queryByRole("dialog")).toBeNull();
});
