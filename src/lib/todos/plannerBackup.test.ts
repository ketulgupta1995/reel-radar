// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportPlanner, importPlanner } from "./plannerBackup";
import { addItem, addList, loadItems, loadLists } from "./lists";
import { activeLogItems, activeTags, addGoal, addLogItem, addTag, loadGoals, loadTemplates, reorderGoals, setGoalArchived, renameLogItem, renameTag, tagLabel } from "./plannerSettings";
import { addTodo, getTodayDate, loadDailyTasks, loadDayLog, loadTodos, saveDayAsTemplate, saveTodos, setLogCount, setLogTick, updateDayLog, type Todo } from "./todos";
import { jsonResponse } from "@/test/fixtures";

const D1 = "2026-03-01";
const D2 = "2026-03-02";
const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({
  id,
  text: id,
  completed: false,
  createdAt: `2026-03-01T00:00:0${id.length}.000Z`,
  ...extra,
});
const ids = (date = D1) => loadTodos(date).map((t) => t.id);
const task = { id: "d1", text: "Meditate", startDate: D1 };
const backupFile = (backup: unknown) => new File([JSON.stringify(backup)], "planner.json");

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => jsonResponse({ success: true }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const captureExport = async () => {
  let blob: Blob | undefined;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => ((blob = b), "blob:t")),
      revokeObjectURL: vi.fn(),
    })
  );
  let name = "";
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    name = this.download;
  });
  const result = await exportPlanner();
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(blob!);
  });
  return { name, result, backup: JSON.parse(text) };
};

describe("export", () => {
  it("exports every day and the daily tasks as one dated file", async () => {
    saveTodos([todo("a")], D1);
    saveTodos([todo("b")], "2026-04-10");
    addTodo("Meditate", D2, undefined, undefined, true);
    const { name, backup } = await captureExport();
    expect(name).toBe(`planner-backup-${getTodayDate()}.json`);
    expect(backup).toMatchObject({ app: "planner", version: 5 });
    expect(Object.keys(backup.days).sort()).toEqual([D1, D2, "2026-04-10"]);
    expect(backup.days[D1]).toEqual([todo("a")]);
    expect(backup.daily).toEqual([expect.objectContaining({ text: "Meditate", startDate: D2 })]);
  });

  it("includes the day log and the lists", async () => {
    updateDayLog(D1, { wake: "06:30", sleep: "23:00", weight: 72, water: 750, drinks: [{ at: 480, ml: 750 }], well: "Shipped it" });
    const list = addList("Gifts", "🎁");
    addItem(list.id, "Scarf", { price: 900, link: "https://example.com/scarf", note: "blue" });
    const { backup } = await captureExport();
    expect(backup.log).toEqual({ [D1]: { wake: "06:30", sleep: "23:00", weight: 72, water: 750, drinks: [{ at: 480, ml: 750 }], well: "Shipped it" } });
    expect(backup.lists.lists).toEqual([expect.objectContaining({ id: list.id, name: "Gifts", icon: "🎁" })]);
    expect(backup.lists.items).toEqual([expect.objectContaining({ text: "Scarf", price: 900, note: "blue" })]);
  });

  it("pulls from the server first, so a device that never opened the lists still backs them up", async () => {
    const remote = {
      lists: [{ value: { id: "l", name: "Remote", createdAt: 1 }, updatedAt: 1 }],
      items: [{ value: { id: "i", listId: "l", text: "From phone", done: false, createdAt: 1 }, updatedAt: 1 }],
    };
    fetchMock.mockImplementation(async (url: string) => {
      const asked = decodeURIComponent(String(url));
      return jsonResponse({ docs: asked.includes("planner-lists") ? { "planner-lists": { etag: '"e"', data: remote } } : {} });
    });
    const { backup, result } = await captureExport();
    expect(result.synced).toBe(true);
    expect(backup.lists.items.map((i: { text: string }) => i.text)).toEqual(["From phone"]);
  });

  it("still exports when offline, and says so", async () => {
    saveTodos([todo("a")], D1);
    fetchMock.mockRejectedValue(new Error("offline"));
    const { backup, result } = await captureExport();
    expect(result.synced).toBe(false);
    expect(backup.days[D1]).toHaveLength(1);
  });
});

describe("import", () => {
  it("round-trips an export into an empty browser, log and lists included", async () => {
    saveTodos([todo("a"), todo("b", { completed: true })], D1);
    addTodo("Meditate", D2, undefined, undefined, true);
    updateDayLog(D1, { wake: "06:30", weight: 72, drinks: [{ at: 480, ml: 250 }], water: 250, bad: "Slept late" });
    const list = addList("Gifts", "🎁");
    addItem(list.id, "Scarf", { price: 900, link: "https://example.com/scarf", pinned: true });
    const { backup } = await captureExport();
    localStorage.clear();
    const r = await importPlanner(backupFile(backup));
    expect(r).toEqual({ todos: 3, days: 2, daily: 1, logs: 1, lists: 1, items: 1, tags: 0, templates: 0, goals: 0 });
    const { backup: again } = await captureExport();
    expect(again).toEqual(backup);
  });

  it("round-trips day log ticks and counts, and the log items list", async () => {
    setLogTick(D1, "bath", true, 475);
    setLogTick(D1, "yoga", true);
    setLogCount(D1, "walk", 6200);
    renameLogItem("med1", "Metformin");
    addLogItem("Vitamins", "tick");
    const { backup } = await captureExport();
    localStorage.clear();
    await importPlanner(backupFile(backup));
    expect(loadDayLog(D1)).toEqual({ ticks: { bath: { at: 475 }, yoga: {} }, counts: { walk: 6200 } });
    expect(activeLogItems().map((i) => i.label)).toContain("Metformin");
    expect(activeLogItems().at(-1)!.label).toBe("Vitamins");
    const { backup: again } = await captureExport();
    expect(again).toEqual(backup);
  });

  it("keeps only well-formed ticks and counts from a backup", async () => {
    await importPlanner(backupFile({ app: "planner", days: {}, log: { [D1]: { ticks: { ok: { at: 60 }, bad: "x", late: { at: -4 } }, counts: { walk: "lots", run: 12 }, countsAt: { walk: 60, run: 70 } } } }));
    expect(loadDayLog(D1)).toEqual({ ticks: { ok: { at: 60 }, late: {} }, counts: { run: 12 }, countsAt: { run: 70 } });
  });

  it("round-trips goals, and task deadlines and goal links", async () => {
    addGoal("Run 10K", "2027-03-01");
    const goalId = loadGoals()[0].id;
    reorderGoals([goalId]);
    setGoalArchived(goalId, true);
    saveTodos([todo("a", { due: "2026-03-09", goalId })], D1);
    const { backup } = await captureExport();
    localStorage.clear();
    const r = await importPlanner(backupFile(backup));
    expect(r.goals).toBe(1);
    expect(loadGoals()[0]).toMatchObject({ name: "Run 10K", by: "2027-03-01", order: 0, archivedAt: expect.any(Number) });
    expect(loadTodos(D1)[0]).toMatchObject({ due: "2026-03-09", goalId });
  });

  it("drops a deadline that isn't a date", async () => {
    await importPlanner(backupFile({ app: "planner", days: { [D1]: [todo("a", { due: "soon" }), todo("bb", { due: 5 as never })] } }));
    expect(loadTodos(D1).map((t) => t.due)).toEqual([undefined, undefined]);
    await importPlanner(backupFile({ date: D2, todos: [todo("c", { due: "soon" }), todo("dd", { due: D2 })] }));
    expect(loadTodos(D2).map((t) => t.due)).toEqual([undefined, D2]);
  });

  it("round-trips tags and day templates too", async () => {
    addTag("Deep work");
    renameTag("work", "Job");
    saveTodos([todo("a", { start: 600, duration: 30 })], D1);
    saveDayAsTemplate("Workday", D1);
    const { backup } = await captureExport();
    expect(backup.settings.templates[0]).toMatchObject({ name: "Workday" });
    localStorage.clear();
    const r = await importPlanner(backupFile(backup));
    expect(r).toMatchObject({ tags: 2, templates: 1 });
    expect(tagLabel("work")).toBe("Job");
    expect(activeTags().map((t) => t.label)).toContain("Deep work");
    expect(loadTemplates()[0].items).toEqual([{ text: "a", start: 600, duration: 30 }]);
  });

  it("merges a backup in without deleting anything", async () => {
    saveTodos([todo("a"), todo("keep")], D1);
    const r = await importPlanner(
      backupFile({ app: "planner", version: 2, days: { [D1]: [todo("a", { text: "new" }), todo("b")], [D2]: [todo("x")] }, daily: [task] })
    );
    expect(r).toEqual({ todos: 3, days: 2, daily: 1, logs: 0, lists: 0, items: 0, tags: 0, templates: 0, goals: 0 });
    expect(loadTodos(D1).map((t) => t.text)).toEqual(["new", "keep", "b"]);
    expect(ids(D2)).toEqual(["x"]);
    expect(loadDailyTasks()).toEqual([task]);
  });

  it("merges a day log field by field: the backup's fields win and the rest stay", async () => {
    updateDayLog(D1, { wake: "07:00", weight: 80, well: "Kept" });
    await importPlanner(backupFile({ app: "planner", days: {}, log: { [D1]: { wake: "06:00", water: 500 } } }));
    expect(loadDayLog(D1)).toEqual({ wake: "06:00", weight: 80, well: "Kept", water: 500 });
  });

  it("merges lists by id and keeps what's here", async () => {
    const list = addList("Mine");
    const mine = addItem(list.id, "Mine item");
    const r = await importPlanner(
      backupFile({
        app: "planner",
        days: {},
        lists: {
          lists: [{ id: "new", name: "Theirs", createdAt: 5 }],
          items: [
            { id: mine.id, listId: list.id, text: "Renamed", done: false, createdAt: 1 },
            { id: "n", listId: "new", text: "Added", done: true, createdAt: 2 },
          ],
        },
      })
    );
    expect(r).toMatchObject({ lists: 1, items: 2 });
    expect(loadLists().map((l) => l.name).sort()).toEqual(["Mine", "Theirs"]);
    expect(loadItems(list.id).map((i) => i.text)).toEqual(["Renamed"]);
    expect(loadItems("new").map((i) => i.text)).toEqual(["Added"]);
  });

  it("treats a backup as untrusted: dangerous links, bad media and wrong types are dropped", async () => {
    const r = await importPlanner(
      backupFile({
        app: "planner",
        days: {},
        log: { [D1]: { wake: 5, weight: "heavy", water: 500, drinks: [{ at: 1, ml: 2 }, { at: "x" }, null], well: { a: 1 } }, "not-a-date": { water: 1 } },
        lists: {
          lists: [{ id: "l", name: "L", icon: 7 }, { id: 5, name: "bad" }, null],
          items: [
            {
              id: "x",
              listId: "l",
              text: "Evil",
              link: "javascript:alert(1)",
              price: -5,
              note: 9,
              done: "yes",
              pinned: "yes",
              media: [
                { id: "good-media-id", kind: "image", mime: "image/png", size: 10 },
                { id: "../../secrets", kind: "image", mime: "image/png", size: 10 },
                { id: "svg-media-id", kind: "image", mime: "image/svg+xml", size: 10 },
                { id: "wrong-kind-id", kind: "voice", mime: "image/png", size: 10 },
                { id: "no-size-media", kind: "image", mime: "image/png" },
                null,
              ],
            },
            { id: "orphan", listId: "nowhere", text: "No list" },
            { id: "y", listId: "l" },
            null,
          ],
        },
      })
    );
    expect(r).toMatchObject({ logs: 1, lists: 1, items: 1 });
    expect(loadDayLog(D1)).toEqual({ water: 500, drinks: [{ at: 1, ml: 2 }] });
    expect(loadDayLog("not-a-date")).toEqual({});
    const [lst] = loadLists();
    expect(lst.icon).toBeUndefined();
    const [item] = loadItems("l");
    expect(item).toEqual({
      id: "x",
      listId: "l",
      text: "Evil",
      done: false,
      media: [{ id: "good-media-id", kind: "image", mime: "image/png", size: 10 }],
      createdAt: expect.any(Number),
    });
  });

  it("keeps hidden days, travel time and after-done repeats, and drops bad ones", async () => {
    await importPlanner(backupFile({
      app: "planner",
      days: { [D1]: [
        todo("good", { hideUntil: D2, travel: 30 }),
        { ...todo("bad"), hideUntil: "soon", travel: -5 },
      ] },
      daily: [
        { id: "cut", text: "Haircut", startDate: D1, after: 30, lastDone: D1 },
        { id: "odd", text: "Odd", startDate: D1, after: "x", lastDone: D1 },
      ],
    }));
    const [good, bad] = ["good", "bad"].map((id) => loadTodos(D1).find((t) => t.id === id)!);
    expect(good).toMatchObject({ hideUntil: D2, travel: 30 });
    expect(bad).not.toHaveProperty("hideUntil");
    expect(bad).not.toHaveProperty("travel");
    const [cut, odd] = ["cut", "odd"].map((id) => loadDailyTasks().find((t) => t.id === id)!);
    expect(cut).toMatchObject({ after: 30, lastDone: D1 });
    expect(odd).not.toHaveProperty("after");
    expect(odd).not.toHaveProperty("lastDone");
  });

  it("ignores a log or lists of the wrong shape", async () => {
    const r = await importPlanner(backupFile({ app: "planner", days: {}, log: "nope", lists: "nope" }));
    expect(r).toEqual({ todos: 0, days: 0, daily: 0, logs: 0, lists: 0, items: 0, tags: 0, templates: 0, goals: 0 });
    expect(await importPlanner(backupFile({ app: "planner", days: {}, log: { [D1]: null }, lists: { lists: 1, items: 2 } }))).toMatchObject({ logs: 1 });
  });

  it("pulls the latest first, so an import merges into it", async () => {
    await importPlanner(backupFile({ app: "planner", days: {} }));
    const asked = fetchMock.mock.calls.map(([url]) => decodeURIComponent(String(url))).join(" ");
    expect(asked).toContain("planner-lists");
    expect(asked).toContain("planner-log");
  });

  it("still imports an old single-day file", async () => {
    expect(await importPlanner(backupFile({ date: D2, todos: [todo("x")] }))).toMatchObject({ todos: 1, days: 1, daily: 0 });
    expect(ids(D2)).toEqual(["x"]);
  });

  it("rejects files that aren't planner backups", async () => {
    await expect(importPlanner(new File(["nope"], "t.json"))).rejects.toThrow("Invalid JSON backup file.");
    await expect(importPlanner(new File(["null"], "t.json"))).rejects.toThrow("Not a planner backup file.");
    await expect(importPlanner(backupFile({ todos: [] }))).rejects.toThrow("Not a planner backup file.");
    await expect(importPlanner(backupFile({ date: D1, todos: "x" }))).rejects.toThrow("Not a planner backup file.");
  });
});
