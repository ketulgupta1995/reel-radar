// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { addEntry, addListening, savePosition, setFinished } from "@/lib/books/booksDoc";
import { PLANNER_ITEM } from "@/lib/books/booksPlanner";
import { activeLogItems } from "@/lib/todos/plannerSettings";
import { routeFetch } from "@/test/pages";
import { IDBFactory } from "fake-indexeddb";
import { addUpload } from "@/lib/books/books";
import { epubFile } from "@/test/epub";

vi.mock("next/navigation", () => ({ usePathname: () => "/books/stats" }));

import BooksStatsPage from "./page";
import BooksLayout from "../layout";

const NOW = new Date(2026, 11, 20, 20);
const entry = (id: string, title: string) => ({ id, title, author: "A. Writer", source: "upload" as const, hash: id.repeat(4), addedAt: 1 });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  routeFetch();
});

// Listening on earlier days, logged as if it happened then.
function listenOn(day: Date, minutes: number) {
  vi.setSystemTime(day);
  addListening(minutes * 60);
  vi.setSystemTime(NOW);
}

describe("Books stats", () => {
  it("shows today, the week, the streak, all time and the last 14 days", async () => {
    listenOn(new Date(2026, 11, 18, 9), 20);
    listenOn(new Date(2026, 11, 19, 9), 6);
    listenOn(new Date(2026, 11, 20, 9), 25);
    listenOn(new Date(2026, 10, 1, 9), 120);
    render(<BooksStatsPage />);
    const totals = await screen.findByRole("region", { name: "Totals" });
    expect(within(totals).getByText("25 mins")).toBeTruthy();
    expect(within(totals).getByText("51 mins")).toBeTruthy();
    expect(within(totals).getByText("3 days")).toBeTruthy();
    expect(within(totals).getByText("2.9 h")).toBeTruthy();
    expect(screen.getByText("5 min")).toBeTruthy(); // the streak line on the bars
    expect(screen.getByText(/Longest streak: 3 days/)).toBeTruthy();
    const days = within(screen.getByRole("list", { name: "Minutes per day" })).getAllByRole("listitem");
    expect(days).toHaveLength(14);
    expect(days[13].textContent).toMatch(/25 minutes/);
    expect(days[12].textContent).toMatch(/6 minutes/);
  });

  it("lists the books finished, this year and in all", async () => {
    for (const [id, title] of [["a", "Old One"], ["b", "New One"], ["c", "Still Reading"]] as const) addEntry(entry(id, title));
    vi.setSystemTime(new Date(2025, 5, 1));
    setFinished("a", true);
    vi.setSystemTime(NOW);
    setFinished("b", true);
    savePosition("c", 0, 3);
    render(<BooksStatsPage />);
    expect(await screen.findByText("1 book this year, 2 in all.")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Finished books" });
    expect(within(list).getAllByRole("listitem").map((li) => li.querySelector("[data-tile]")?.getAttribute("data-title"))).toEqual(["New One", "Old One"]);
    expect(list.textContent).toContain("New OneDec 20, 2026");
  });

  it("shows a finished book's own cover when its file is on this device", async () => {
    vi.useRealTimers();
    globalThis.indexedDB = new IDBFactory();
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    const { entry: b } = await addUpload(await epubFile({ title: "With Cover", cover: { bytes: jpeg } }));
    setFinished(b.id, true);
    URL.createObjectURL = () => "blob:cover";
    URL.revokeObjectURL = () => {};
    const view = render(<BooksStatsPage />);
    const list = await screen.findByRole("list", { name: "Finished books" });
    await waitFor(() => expect(list.querySelector("img")?.getAttribute("src")).toBe("blob:cover"));
    view.unmount();
  });

  it("says when nothing is finished, with singular words for one", async () => {
    listenOn(new Date(2026, 11, 20, 9), 1);
    render(<BooksStatsPage />);
    expect(await screen.findByText("0 books this year.")).toBeTruthy();
    expect(screen.getAllByText("1 min")).toHaveLength(2); // today and the last 7 days
    expect(screen.queryByRole("list", { name: "Finished books" })).toBeNull();
  });

  it("links listening to the Planner's day log on this device, and unlinks it", async () => {
    listenOn(new Date(2026, 11, 20, 9), 15);
    render(<BooksStatsPage />);
    const box = await screen.findByRole("checkbox", { name: /Count listening in the Planner/ });
    await act(async () => fireEvent.click(box));
    await screen.findByText(/now appear in the Planner's day log/);
    expect((box as HTMLInputElement).checked).toBe(true);
    expect(activeLogItems().some((i) => i.id === PLANNER_ITEM)).toBe(true);
    expect(JSON.parse(localStorage.getItem("reel-radar-planner-log")!).items[0].log.counts[PLANNER_ITEM]).toBe(15);

    await act(async () => fireEvent.click(box));
    await screen.findByText(/Not counted in the Planner any more/);
    expect((box as HTMLInputElement).checked).toBe(false);
  });

  it("says why it couldn't link to the Planner", async () => {
    render(<BooksStatsPage />);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    const box = await screen.findByRole("checkbox", { name: /Count listening in the Planner/ });
    await act(async () => fireEvent.click(box));
    await screen.findByText(/Couldn't reach the Planner/);
    expect((box as HTMLInputElement).checked).toBe(false);
  });

  it("is the Stats tab of the Books frame", async () => {
    render(
      <BooksLayout>
        <BooksStatsPage />
      </BooksLayout>
    );
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Stats/ }).length).toBeGreaterThan(0));
    expect(screen.getAllByRole("link", { name: /Stats/ })[0].getAttribute("href")).toBe("/books/stats");
    expect(screen.getAllByRole("link", { name: /Library/ })[0].getAttribute("href")).toBe("/books");
  });
});
