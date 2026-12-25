// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { QUEUE_KEY, articleQueue, moveInQueue, nextInQueue } from "./articleQueue";
import type { ShelfBook } from "./booksDoc";

const book = (id: string, addedAt: number, extra: Partial<ShelfBook> = {}, source = "article"): ShelfBook =>
  ({ entry: { id, title: id, author: "", source, hash: id, addedAt }, updatedAt: addedAt, ...extra }) as ShelfBook;

describe("articleQueue", () => {
  const shelf = [book("b", 2), book("a", 1), book("done", 0, { finishedAt: 5 }), book("novel", 0, {}, "upload")];
  it("lists unfinished articles in the order they were added", () => {
    expect(articleQueue(shelf).map((a) => a.entry.id)).toEqual(["a", "b"]);
  });
  it("keeps an arranged order on this device, with new ones after", () => {
    const ids = moveInQueue(articleQueue(shelf), "b", -1);
    expect(ids).toEqual(["b", "a"]);
    expect(JSON.parse(localStorage.getItem(QUEUE_KEY)!)).toEqual(["b", "a"]);
    expect(articleQueue([...shelf, book("c", 0)]).map((a) => a.entry.id)).toEqual(["b", "a", "c"]);
  });
  it("doesn't move past either end or an article it doesn't have", () => {
    localStorage.removeItem(QUEUE_KEY);
    const q = articleQueue(shelf);
    expect(moveInQueue(q, "a", -1)).toEqual(["a", "b"]);
    expect(moveInQueue(q, "b", 1)).toEqual(["a", "b"]);
    expect(moveInQueue(q, "zz", 1)).toEqual(["a", "b"]);
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
  });
  it("reads a damaged saved order as none", () => {
    localStorage.setItem(QUEUE_KEY, "{oops");
    expect(articleQueue(shelf).map((a) => a.entry.id)).toEqual(["a", "b"]);
    localStorage.setItem(QUEUE_KEY, JSON.stringify({ not: "a list" }));
    expect(articleQueue(shelf).map((a) => a.entry.id)).toEqual(["a", "b"]);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(["b", 3]));
    expect(articleQueue(shelf).map((a) => a.entry.id)).toEqual(["b", "a"]);
  });
});

describe("nextInQueue", () => {
  const q = [book("a", 1), book("b", 2), book("c", 3)];
  it("gives the one after, the first when the article isn't queued (it just finished), and none at the end", () => {
    expect(nextInQueue(q, "a")!.entry.id).toBe("b");
    expect(nextInQueue(q, "gone")!.entry.id).toBe("a");
    expect(nextInQueue(q, "c")).toBeNull();
    expect(nextInQueue([], "a")).toBeNull();
  });
});
