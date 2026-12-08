// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetMedia, leftoverMedia, mediaUses, oldTaskMedia } from "./plannerMedia";
import { addItem, addList, getItem } from "./lists";
import { binTodo, loadBin, loadTodos, saveTodos, type Todo } from "./todos";
import type { MediaRef } from "./media";

const ref = (id: string, extra: Partial<MediaRef> = {}): MediaRef => ({ id, kind: "image", mime: "image/jpeg", size: 10, ...extra });
const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "", ...extra });
const stored = (id: string, size = 10) => ({ id, mime: "image/jpeg", size });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});

describe("plannerMedia", () => {
  it("finds where each file is attached: a task, a list item or the Bin", () => {
    saveTodos([todo("Gym", { media: [ref("task-0001")] }), todo("Bill", { completed: true, doneAt: new Date(2026, 0, 20, 12).getTime(), media: [ref("done-0001")] })], "2026-01-10");
    saveTodos([todo("Old", { completed: true, media: [ref("old-00001")] }), todo("Binned", { media: [ref("bin-00001")] })], "2026-01-01");
    binTodo("Binned", "2026-01-01");
    const list = addList("Wishlist");
    addItem(list.id, "Headphones", { media: [ref("item-0001")] });
    addItem("missing", "Lost", { media: [ref("lost-0001")] });
    const uses = mediaUses();
    expect(uses.get("task-0001")).toMatchObject({ where: "task", date: "2026-01-10", text: "Gym", done: false });
    expect(uses.get("done-0001")).toMatchObject({ done: true, doneDate: "2026-01-20" });
    expect(uses.get("old-00001")).toMatchObject({ doneDate: "2026-01-01" }); // no tick time: its day
    expect(uses.get("item-0001")).toMatchObject({ where: "item", list: "Wishlist", text: "Headphones" });
    expect(uses.get("lost-0001")).toMatchObject({ list: "A list" });
    expect(uses.get("bin-00001")).toMatchObject({ where: "bin", text: "Binned" });

    const all = ["task-0001", "done-0001", "old-00001", "item-0001", "bin-00001", "gone-0001"].map((id) => stored(id));
    expect(leftoverMedia(all, uses).map((m) => m.id)).toEqual(["gone-0001"]);
    // Uploaded in the last hour: maybe on a task another device hasn't pushed yet.
    const now = Date.now();
    expect(leftoverMedia([{ ...stored("new-00001"), at: now - 60_000 }, { ...stored("old-00002"), at: now - 2 * 60 * 60 * 1000 }], uses, now).map((m) => m.id)).toEqual(["old-00002"]);
    expect(oldTaskMedia(all, uses, "2026-04-15", 90).map((m) => m.id)).toEqual(["old-00001"]); // before 15 Jan
    expect(oldTaskMedia(all, uses, "2026-04-15", 30).map((m) => m.id)).toEqual(["done-0001", "old-00001"]);
  });

  it("takes deleted files off tasks, list items and the Bin", () => {
    saveTodos([todo("a", { media: [ref("x-000001"), ref("y-000001")] }), todo("b", { media: [ref("x-000001")] }), todo("c")], "2026-01-10");
    saveTodos([todo("d")], "2026-01-11");
    saveTodos([todo("e", { media: [ref("x-000001")] })], "2026-01-12");
    binTodo("e", "2026-01-12");
    const list = addList("L");
    const one = addItem(list.id, "One", { media: [ref("x-000001")] });
    const two = addItem(list.id, "Two", { media: [ref("x-000001"), ref("z-000001")] });
    forgetMedia(new Set(["x-000001"]));
    expect(loadTodos("2026-01-10").map((t) => t.media)).toEqual([[ref("y-000001")], undefined, undefined]);
    expect(getItem(one.id)!.media).toBeUndefined();
    expect(getItem(two.id)!.media).toEqual([ref("z-000001")]);
    expect(loadBin()[0].todo.media).toBeUndefined();
    forgetMedia(new Set());
  });
});
