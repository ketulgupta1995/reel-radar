// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { MAX_EVENTS, cleanEvent, deleteEvent, loadEvents, saveEvent, useEvents, BUILTIN_LOG_ITEMS, DEFAULT_WATER_GOAL, MAX_LOG_ITEMS, cleanTarget, setLogRemind, setLogTarget, remindableItems, waterRemindAt, setLogItemKind, linkLogItem, setWaterGoal, useWaterGoal, waterGoal, MAX_TAGS, TAG_PALETTE, activeLogItems, activeTags, addGoal, addLogItem, ensureLogItem, addTag, allLogItems, allTags, moveLogItem, removeLogItem, renameLogItem, useLogItems, activeGoals, setGoalArchived, deleteGoal, deleteTemplate, loadGoals, loadTemplates, mergeSettings, removeTag, renameTag, restoreSettings, saveTemplate, setGoalDone, settingsBackup, tagColor, tagLabel, updateGoal, useGoals, useTags } from "./plannerSettings";
import { SYNC_EVENT, syncKeys } from "@/lib/sync";
import { jsonResponse } from "@/test/fixtures";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => jsonResponse({ docs: {} }));
  vi.stubGlobal("fetch", fetchMock);
});

describe("tags", () => {
  it("starts with the six built-ins and stores nothing", () => {
    expect(activeTags().map((t) => t.label)).toEqual(["Work", "Home", "Health", "Personal", "Learning", "Errands"]);
    expect(tagColor("work")).toBe(TAG_PALETTE[0]);
    expect(settingsBackup().tags).toEqual([]);
  });

  it("adds a tag with the next free colour", () => {
    expect(addTag("  Deep work ")).toBeNull();
    const t = activeTags().find((x) => x.label === "Deep work")!;
    expect(t.color).toBe(TAG_PALETTE[6]);
    expect(tagLabel(t.id)).toBe("Deep work");
  });

  it("refuses blank and duplicate names, ignoring case and a leading #", () => {
    expect(addTag("   ")).toBe("Give the tag a name");
    expect(addTag("#")).toBe("Give the tag a name");
    expect(addTag("work")).toBe("There's already a work tag");
    expect(addTag("#WORK")).toBe("There's already a WORK tag");
  });

  it("stops at the number of colours that stay distinct, until one is removed", () => {
    addTag("One");
    addTag("Two");
    expect(activeTags()).toHaveLength(MAX_TAGS);
    expect(addTag("Three")).toMatch(/up to 8 tags/);
    removeTag("home");
    expect(addTag("Three")).toBeNull();
    expect(activeTags().find((t) => t.label === "Three")!.color).toBe(TAG_PALETTE[1]); // Home's freed colour
  });

  it("renames, keeping its id and colour", () => {
    expect(renameTag("work", "Job")).toBeNull();
    expect(tagLabel("work")).toBe("Job");
    expect(tagColor("work")).toBe(TAG_PALETTE[0]);
    expect(activeTags()).toHaveLength(6);
    expect(renameTag("work", "")).toBe("Give the tag a name");
    expect(renameTag("work", "home")).toBe("There's already a home tag");
    expect(renameTag("work", "JOB")).toBeNull(); // its own name, different case
    expect(renameTag("gone", "x")).toBe("That tag is gone");
  });

  it("shortens long names", () => {
    addTag("x".repeat(100));
    expect(activeTags().at(-1)!.label).toHaveLength(24);
  });

  it("keeps a removed tag's name and colour for old tasks, and brings it back by name", () => {
    removeTag("errands");
    expect(activeTags().map((t) => t.id)).not.toContain("errands");
    expect(allTags().map((t) => t.id)).toContain("errands");
    expect(tagLabel("errands")).toBe("Errands");
    expect(addTag("errands")).toBeNull();
    expect(activeTags().find((t) => t.id === "errands")!.removed).toBeUndefined();
    removeTag("gone"); // nothing to do
  });

  it("reads an unknown tag as a neutral one", () => {
    expect(tagLabel("old-import")).toBe("Other");
    expect(tagColor("old-import")).toMatch(/^rgba/);
  });

  it("survives an unreadable or partial stored doc", () => {
    localStorage.setItem("reel-radar-planner-settings", "not json");
    expect(activeTags()).toHaveLength(6);
    localStorage.setItem("reel-radar-planner-settings", "{}");
    expect(loadTemplates()).toEqual([]);
    localStorage.setItem("reel-radar-planner-settings", "null");
    expect(activeTags()).toHaveLength(6);
  });
});

describe("useTags", () => {
  const Show = () => <p>{useTags().map((t) => t.label).join(",")}</p>;

  it("follows changes made here and arriving from other devices", () => {
    render(<Show />);
    expect(screen.getByText(/^Work,/)).toBeTruthy();
    act(() => void renameTag("work", "Job"));
    expect(screen.getByText(/^Job,/)).toBeTruthy();
    act(() => {
      localStorage.setItem("reel-radar-planner-settings", JSON.stringify({ tags: [{ value: { id: "work", label: "Remote", color: "#3987e5" }, updatedAt: 9 }], templates: [] }));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["planner-settings"] } }));
    });
    expect(screen.getByText(/^Remote,/)).toBeTruthy();
  });
});

describe("templates", () => {
  const items = [{ text: "Standup", start: 570, duration: 15 }];

  it("saves, replaces by name, lists oldest first, and deletes", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1000);
    saveTemplate("  Workday ", items);
    vi.setSystemTime(2000);
    saveTemplate("Weekend", []);
    vi.setSystemTime(3000);
    saveTemplate("WORKDAY", [{ text: "New" }]);
    vi.useRealTimers();
    expect(loadTemplates().map((t) => [t.name, t.items.length])).toEqual([["WORKDAY", 1], ["Weekend", 0]]);
    deleteTemplate(loadTemplates()[0].id);
    expect(loadTemplates().map((t) => t.name)).toEqual(["Weekend"]);
  });

  it("names a blank one, and shortens long names", () => {
    saveTemplate("  ", items);
    saveTemplate("y".repeat(99), items);
    expect(loadTemplates().map((t) => t.name.length)).toEqual(["Untitled day".length, 40]);
  });
});

describe("sync", () => {
  it("merges by item, with the later edit winning, and carries deletes", () => {
    const entry = (id: string, label: string, updatedAt: number) => ({ value: { id, label, color: "#3987e5" }, updatedAt });
    const base = { tags: [entry("a", "A", 1), entry("gone", "G", 1)], templates: [], goals: [] };
    const local = { tags: [entry("a", "Local", 5), entry("mine", "M", 2)], templates: [], goals: [] };
    const server = { tags: [entry("a", "Server", 3), entry("gone", "G", 1), entry("theirs", "T", 2)], templates: [], goals: [] };
    const merged = mergeSettings(local, server, base);
    expect(merged.tags.map((e) => e.value.label).sort()).toEqual(["Local", "M", "T"]);
    expect(mergeSettings({} as never, {} as never)).toEqual({ tags: [], templates: [], goals: [], logItems: [] });
  });

  it("is a synced doc that pushes after a change", async () => {
    fetchMock.mockImplementationOnce(async () => jsonResponse({ docs: { "planner-settings": { etag: '"e"', data: { tags: [{ value: { id: "home", label: "Casa", color: TAG_PALETTE[1] }, updatedAt: 1 }], templates: [] } } } }));
    await syncKeys(["planner-settings"], { force: true });
    expect(tagLabel("home")).toBe("Casa");
  });
});

describe("restoring from a backup", () => {
  it("treats it as untrusted", () => {
    const r = restoreSettings({
      tags: [
        { id: "ok", label: "Fine", color: TAG_PALETTE[2] },
        { id: "evil", label: "Bad colour", color: "url(javascript:alert(1))" },
        { id: "off", label: "Off", color: 5, removed: true },
        { id: "blank", label: "  " },
        { id: 3, label: "x" },
        null,
      ],
      templates: [
        {
          id: "t",
          name: "Day",
          createdAt: 5,
          items: [
            { text: "Good", start: 60, duration: 30, priority: "high", tag: "ok", note: "n", subtasks: ["a", 7] },
            { text: "Bad numbers", start: 99999, duration: "x", priority: "urgent", tag: 4, note: 9, subtasks: "no" },
            { text: "No length", start: 60 },
            { text: "" },
            null,
          ],
        },
        { id: "nocreated", name: "n".repeat(99), items: [] },
        { id: "noitems", name: "x" },
        null,
      ],
    });
    expect(r).toEqual({ tags: 3, templates: 2, goals: 0, logItems: 0, events: 0 });
    expect(tagColor("evil")).toBe(TAG_PALETTE[0]);
    expect(allTags().find((t) => t.id === "off")).toMatchObject({ removed: true, color: TAG_PALETTE[0] });
    const day = loadTemplates().find((t) => t.id === "t")!;
    expect(day.items).toEqual([
      { text: "Good", start: 60, duration: 30, priority: "high", tag: "ok", note: "n", subtasks: ["a"] },
      { text: "Bad numbers" },
      { text: "No length", start: 60, duration: 60 },
    ]);
    expect(loadTemplates().find((t) => t.id === "nocreated")!.name).toHaveLength(40);
  });

  it("takes the backup's copy of the same id, and deletes nothing", () => {
    addTag("Keep");
    saveTemplate("Mine", []);
    restoreSettings({ tags: [{ id: "work", label: "Job", color: TAG_PALETTE[0] }], templates: [] });
    expect(tagLabel("work")).toBe("Job");
    expect(activeTags().map((t) => t.label)).toContain("Keep");
    expect(loadTemplates().map((t) => t.name)).toEqual(["Mine"]);
  });

  it("ignores a missing or misshapen section", () => {
    expect(restoreSettings(undefined)).toEqual({ tags: 0, templates: 0, goals: 0, logItems: 0, events: 0 });
    expect(restoreSettings({ tags: "x", templates: 3, logItems: "no" })).toEqual({ tags: 0, templates: 0, goals: 0, logItems: 0, events: 0 });
  });
});

describe("goals", () => {
  const only = () => loadGoals()[0];

  it("adds a goal, and says why it can't", () => {
    expect(addGoal("  ")).toBe("Give the goal a name");
    expect(addGoal(" Run 10K ", "2027-03-01")).toBeNull();
    expect(only()).toMatchObject({ name: "Run 10K", by: "2027-03-01" });
    expect(addGoal("run 10k")).toMatch(/already a goal/);
    setGoalDone(only().id, true);
    expect(addGoal("Run 10K")).toBeNull(); // an achieved goal can be set again
  });

  it("changes the name and date, and an empty date removes it", () => {
    addGoal("Run", "2027-03-01");
    updateGoal(only().id, { name: " Run far " });
    expect(only()).toMatchObject({ name: "Run far", by: "2027-03-01" });
    updateGoal(only().id, { name: " " });
    expect(only().name).toBe("Run far");
    updateGoal(only().id, { by: "" });
    expect(only().by).toBeUndefined();
    updateGoal("other", { name: "No" });
    expect(only().name).toBe("Run far");
  });

  it("marks one achieved, reopens it and deletes it", () => {
    addGoal("Run");
    addGoal("Read");
    const [run] = loadGoals();
    setGoalDone(run.id, true);
    expect(only().doneAt).toBeTypeOf("number");
    setGoalDone(run.id, false);
    expect(only().doneAt).toBeUndefined();
    deleteGoal(run.id);
    expect(loadGoals().map((g) => g.name)).toEqual(["Read"]);
  });

  it("archives a goal and brings it back, keeping its place; activeGoals leaves archived ones out", () => {
    addGoal("Run");
    addGoal("Read");
    const [run, read] = loadGoals();
    setGoalDone(read.id, true);
    setGoalArchived(run.id, true);
    expect(loadGoals()[0].archivedAt).toBeTypeOf("number");
    expect(activeGoals().map((g) => g.name)).toEqual(["Read"]); // achieved ones stay, like activeLists
    expect(activeGoals(loadGoals().slice(0, 1))).toEqual([]);
    updateGoal(run.id, { name: "Run far" }); // an edit keeps the field
    setGoalDone(run.id, true);
    expect(loadGoals()[0]).toMatchObject({ name: "Run far", archivedAt: expect.any(Number), doneAt: expect.any(Number) });
    setGoalArchived(run.id, false);
    expect(loadGoals().map((g) => [g.name, g.archivedAt])).toEqual([["Run far", undefined], ["Read", undefined]]);
  });

  it("loads a goal without archivedAt, and the merge keeps the field", () => {
    const goal = (id: string, updatedAt: number, extra = {}) => ({ value: { id, name: id, createdAt: 1, ...extra }, updatedAt });
    const merged = mergeSettings({ tags: [], templates: [], goals: [goal("a", 3, { archivedAt: 7 })] }, { tags: [], templates: [], goals: [goal("a", 1), goal("b", 1)] }, { tags: [], templates: [], goals: [goal("a", 1)] });
    expect(merged.goals.find((e) => e.value.id === "a")!.value).toMatchObject({ archivedAt: 7 });
    expect(merged.goals.find((e) => e.value.id === "b")!.value.archivedAt).toBeUndefined();
    restoreSettings({ goals: [{ id: "x", name: "Kept", archivedAt: 4 }, { id: "y", name: "Bad", archivedAt: "soon" }] });
    expect(loadGoals().find((g) => g.id === "x")!.archivedAt).toBe(4);
    expect(loadGoals().find((g) => g.id === "y")!.archivedAt).toBeUndefined();
  });

  it("merges goals by item and keeps them when tags change", () => {
    const goal = (id: string, updatedAt: number) => ({ value: { id, name: id, createdAt: 1 }, updatedAt });
    const merged = mergeSettings({ tags: [], templates: [], goals: [goal("mine", 2)] }, { tags: [], templates: [], goals: [goal("gone", 1), goal("theirs", 2)] }, { tags: [], templates: [], goals: [goal("gone", 1)] });
    expect(merged.goals.map((e) => e.value.id).sort()).toEqual(["mine", "theirs"]);
    addGoal("Run");
    addTag("Deep work");
    expect(only().name).toBe("Run");
  });

  it("restores well-formed goals from a backup and skips the rest", () => {
    addGoal("Here");
    const r = restoreSettings({
      goals: [{ id: "a", name: " Run ", by: "2027-01-01", doneAt: 5, createdAt: 9 }, { id: "b", name: "Bad date", by: "soon", doneAt: "x" }, { id: "c" }, { id: "d", name: " " }, null],
    });
    expect(r.goals).toBe(2);
    expect(loadGoals().find((g) => g.id === "a")).toEqual({ id: "a", name: "Run", by: "2027-01-01", doneAt: 5, createdAt: 9 });
    const bad = loadGoals().find((g) => g.id === "b")!;
    expect(bad.by).toBeUndefined();
    expect(bad.doneAt).toBeUndefined();
    expect(loadGoals().some((g) => g.name === "Here")).toBe(true);
    expect(settingsBackup().goals).toHaveLength(3);
  });

  it("useGoals starts empty, then follows changes", () => {
    addGoal("Run");
    const seen: string[][] = [];
    function Show() {
      const goals = useGoals();
      seen.push(goals.map((g) => g.name));
      return <p>{goals.map((g) => g.name).join()}</p>;
    }
    const { unmount } = render(<Show />);
    expect(seen[0]).toEqual([]);
    expect(screen.getByText("Run")).toBeTruthy();
    act(() => void addGoal("Read"));
    expect(screen.getByText("Run,Read")).toBeTruthy();
    unmount();
  });
});

describe("day log items", () => {
  const labels = () => activeLogItems().map((i) => i.label);

  it("starts with the seven built-ins, Walk counted in steps, and stores nothing", () => {
    expect(labels()).toEqual(["Bath", "Brush", "Stools", "Med 1", "Med 2", "Walk", "Yoga"]);
    expect(activeLogItems().find((i) => i.id === "walk")).toMatchObject({ kind: "number", unit: "steps" });
    expect(settingsBackup().logItems).toEqual([]);
  });

  it("adds at the end, and says why it can't", () => {
    expect(addLogItem("  Vitamins ", "tick")).toBeNull();
    expect(addLogItem("Water intake", "number")).toBeNull();
    expect(labels().slice(-2)).toEqual(["Vitamins", "Water intake"]);
    expect(activeLogItems().at(-1)!.kind).toBe("number");
    expect(addLogItem(" ", "tick")).toBe("Give the item a name");
    expect(addLogItem("bath", "tick")).toBe("There's already a bath item");
    for (let i = activeLogItems().length; i < MAX_LOG_ITEMS; i++) addLogItem(`Item ${i}`, "tick");
    expect(addLogItem("One more", "tick")).toMatch(/up to 20 items/);
  });

  it("renames, keeping its id", () => {
    expect(renameLogItem("med1", "Metformin")).toBeNull();
    expect(allLogItems().find((i) => i.id === "med1")!.label).toBe("Metformin");
    expect(renameLogItem("med1", "")).toBe("Give the item a name");
    expect(renameLogItem("med1", "Yoga")).toBe("There's already a Yoga item");
    expect(renameLogItem("gone", "x")).toBe("That item is gone");
  });

  it("reorders among the items in use, and stops at the ends", () => {
    moveLogItem("brush", -1);
    expect(labels().slice(0, 2)).toEqual(["Brush", "Bath"]);
    moveLogItem("brush", -1);
    moveLogItem("yoga", 1);
    expect(labels()[0]).toBe("Brush");
    expect(labels().at(-1)).toBe("Yoga");
    removeLogItem("walk");
    moveLogItem("yoga", -1); // skips the removed Walk
    expect(labels().slice(-2)).toEqual(["Yoga", "Med 2"]);
    moveLogItem("gone", 1);
  });

  it("keeps a removed item for its history, and brings it back by name and kind", () => {
    removeLogItem("yoga");
    expect(labels()).not.toContain("Yoga");
    expect(allLogItems().find((i) => i.id === "yoga")).toMatchObject({ removed: true });
    expect(addLogItem("YOGA", "number")).toBeNull(); // a different kind is a new item
    removeLogItem(activeLogItems().at(-1)!.id);
    expect(addLogItem("yoga", "tick")).toBeNull();
    const back = activeLogItems().find((i) => i.id === "yoga")!;
    expect(back.label).toBe("yoga");
    expect(back.removed).toBeUndefined();
    expect(labels().at(-1)).toBe("yoga"); // back at the end
    removeLogItem("gone");
  });

  it("adds a minutes or a counted item with its unit", () => {
    expect(addLogItem("Reading", "number", " min ")).toBeNull();
    expect(addLogItem("Floss", "tick", "min")).toBeNull(); // a tick has no unit
    expect(activeLogItems().slice(-2)).toMatchObject([{ label: "Reading", kind: "number", unit: "min" }, { label: "Floss", kind: "tick" }]);
    expect(activeLogItems().at(-1)!.unit).toBeUndefined();
  });

  it("switches an item between a tick and a number, dropping a target that no longer fits", () => {
    setLogTarget("yoga", { kind: "daily", days: [1, 3] });
    expect(setLogItemKind("yoga", "number", "min")).toBeNull();
    expect(allLogItems().find((i) => i.id === "yoga")).toEqual(expect.objectContaining({ kind: "number", unit: "min" }));
    expect(allLogItems().find((i) => i.id === "yoga")!.target).toBeUndefined();
    setLogTarget("yoga", { kind: "daily", n: 20 });
    expect(setLogItemKind("yoga", "number", "min")).toBeNull(); // no change keeps the target
    expect(allLogItems().find((i) => i.id === "yoga")!.target).toEqual({ kind: "daily", n: 20 });
    expect(setLogItemKind("yoga", "number", "pages")).toBeNull(); // a new unit keeps a number's target
    expect(allLogItems().find((i) => i.id === "yoga")).toMatchObject({ unit: "pages", target: { kind: "daily", n: 20 } });
    expect(setLogItemKind("yoga", "tick", "min")).toBeNull();
    const back = allLogItems().find((i) => i.id === "yoga")!;
    expect(back.kind).toBe("tick");
    expect(back.unit).toBeUndefined();
    expect(back.target).toBeUndefined();
    expect(setLogItemKind("gone", "tick")).toBe("That item is gone");
    // An item another app fills in stays minutes.
    linkLogItem("med1", "piano", 10);
    expect(setLogItemKind("med1", "tick")).toMatch(/Unlink it there first/);
    expect(allLogItems().find((i) => i.id === "med1")!.kind).toBe("number");
  });

  it("merges by item with the newer edit winning, and keeps them from a doc that predates them", () => {
    const item = (label: string, updatedAt: number) => ({ value: { ...BUILTIN_LOG_ITEMS[0], label }, updatedAt });
    const merged = mergeSettings(
      { tags: [], templates: [], goals: [], logItems: [item("Shower", 5)] },
      { tags: [], templates: [], goals: [], logItems: [item("Bathe", 3)] }
    );
    expect(merged.logItems!.map((e) => e.value.label)).toEqual(["Shower"]);
    const kept = mergeSettings({ tags: [], templates: [], goals: [], logItems: [item("Shower", 5)] }, { tags: [], templates: [], goals: [] }, { tags: [], templates: [], goals: [] });
    expect(kept.logItems!.map((e) => e.value.label)).toEqual(["Shower"]);
  });

  it("reads an old stored doc without them as the built-ins", () => {
    localStorage.setItem("reel-radar-planner-settings", JSON.stringify({ tags: [], templates: [], goals: [] }));
    expect(labels()).toHaveLength(7);
    addTag("Deep work"); // saving the doc for another reason adds no items
    expect(settingsBackup().logItems).toEqual([]);
  });

  it("restores well-formed items from a backup and skips the rest", () => {
    const r = restoreSettings({
      logItems: [
        { id: "vit", label: " Vitamins ", kind: "tick", order: 9, unit: " pills " },
        { id: "bath", label: "Shower", kind: "tick", order: "x", removed: true },
        { id: "bad", label: "Bad", kind: "slider", order: 1 },
        { id: "blank", label: " ", kind: "tick" },
        { id: 4, label: "x", kind: "tick" },
        null,
      ],
    });
    expect(r.logItems).toBe(2);
    expect(allLogItems().find((i) => i.id === "vit")).toEqual({ id: "vit", label: "Vitamins", kind: "tick", order: 9, unit: "pills" });
    expect(allLogItems().find((i) => i.id === "bath")).toMatchObject({ label: "Shower", order: 0, removed: true });
    expect(settingsBackup().logItems.map((i) => i.id).sort()).toEqual(["bath", "vit"]);
  });

  it("useLogItems starts on the built-ins, then follows changes", () => {
    renameLogItem("bath", "Shower");
    function Probe() {
      return <p>{useLogItems().map((i) => i.label).join(",")}</p>;
    }
    render(<Probe />);
    expect(screen.getByText(/^Shower,Brush/)).toBeTruthy();
    act(() => {
      addLogItem("Floss", "tick");
    });
    expect(screen.getByText(/,Floss$/)).toBeTruthy();
    act(() => {
      localStorage.setItem("reel-radar-planner-settings", JSON.stringify({ tags: [], templates: [], goals: [] }));
      window.dispatchEvent(new Event(SYNC_EVENT));
    });
    expect(screen.getByText(/^Bath,Brush/)).toBeTruthy();
  });
});

describe("habit targets", () => {
  it("cleans a target to fit the item's kind", () => {
    expect(cleanTarget({ kind: "week", n: 5 }, "tick")).toEqual({ kind: "week", n: 5 });
    expect(cleanTarget({ kind: "week", n: 8 }, "tick")).toBeNull();
    expect(cleanTarget({ kind: "week", n: 2.5 }, "tick")).toBeNull();
    expect(cleanTarget({ kind: "daily", days: [5, 1, 3, 3, 9] }, "tick")).toEqual({ kind: "daily", days: [1, 3, 5] });
    expect(cleanTarget({ kind: "daily", days: [0, 1, 2, 3, 4, 5, 6] }, "tick")).toBeNull(); // every day = no target
    expect(cleanTarget({ kind: "daily" }, "tick")).toBeNull();
    expect(cleanTarget({ kind: "atMost", n: 2 }, "tick")).toBeNull();
    expect(cleanTarget({ kind: "daily", n: 10000 }, "number")).toEqual({ kind: "daily", n: 10000 });
    expect(cleanTarget({ kind: "daily", n: 0 }, "number")).toBeNull();
    expect(cleanTarget({ kind: "atMost", n: 0, days: [1, 2] }, "number")).toEqual({ kind: "atMost", n: 0, days: [1, 2] });
    expect(cleanTarget({ kind: "atMost", n: -1 }, "number")).toBeNull();
    expect(cleanTarget({ kind: "week", n: 3 }, "number")).toBeNull();
    expect(cleanTarget({ kind: "daily", n: 5, days: "mon" }, "number")).toEqual({ kind: "daily", n: 5 });
    expect(cleanTarget(null, "number")).toBeNull();
  });

  it("sets and clears a target, and says why it can't", () => {
    expect(setLogTarget("yoga", { kind: "week", n: 5 })).toBeNull();
    expect(allLogItems().find((i) => i.id === "yoga")!.target).toEqual({ kind: "week", n: 5 });
    expect(setLogTarget("yoga", { kind: "week", n: 9 })).toMatch(/1 to 7/);
    expect(setLogTarget("walk", { kind: "daily", n: Number.NaN })).toBe("Give the target as a whole number");
    expect(setLogTarget("gone", undefined)).toBe("That item is gone");
    expect(setLogTarget("yoga", undefined)).toBeNull();
    expect(allLogItems().find((i) => i.id === "yoga")).not.toHaveProperty("target");
  });

  it("keeps targets through a merge and a backup round trip", () => {
    setLogTarget("walk", { kind: "daily", n: 8000, days: [1, 2] });
    const backup = settingsBackup();
    localStorage.clear();
    expect(allLogItems().find((i) => i.id === "walk")!.target).toBeUndefined();
    restoreSettings({ ...backup, logItems: [...backup.logItems, { id: "bad", label: "Bad", kind: "tick", order: 1, target: { kind: "week", n: 99 } }] });
    expect(allLogItems().find((i) => i.id === "walk")!.target).toEqual({ kind: "daily", n: 8000, days: [1, 2] });
    expect(allLogItems().find((i) => i.id === "bad")).not.toHaveProperty("target");
    const entry = { value: { ...BUILTIN_LOG_ITEMS[6], target: { kind: "week" as const, n: 3 } }, updatedAt: 9 };
    const merged = mergeSettings({ tags: [], templates: [], goals: [], logItems: [entry] }, { tags: [], templates: [], goals: [] }, { tags: [], templates: [], goals: [] });
    expect(merged.logItems![0].value.target).toEqual({ kind: "week", n: 3 });
  });

  it("keeps water's goal, out of the item list, and backs it up", () => {
    expect(waterGoal()).toBe(DEFAULT_WATER_GOAL);
    expect(setWaterGoal(3000)).toBeNull();
    expect(waterGoal()).toBe(3000);
    expect(setWaterGoal(100)).toMatch(/0.25 to 10 L/);
    expect(setWaterGoal(20000)).toMatch(/0.25 to 10 L/);
    expect(allLogItems().map((i) => i.id)).not.toContain("water");
    // Stored as a removed item, so older tabs that list every stored item don't show a tile for it.
    expect(settingsBackup().logItems).toEqual([expect.objectContaining({ id: "water", removed: true, target: { kind: "daily", n: 3000 } })]);
    localStorage.clear();
    restoreSettings({ logItems: [{ id: "water", label: "Water", kind: "number", order: -1, removed: true, target: { kind: "daily", n: 2000 } }] });
    expect(waterGoal()).toBe(2000);
  });

  it("keeps a reminder time through other changes and a backup, water's too", () => {
    const yoga = () => allLogItems().find((i) => i.id === "yoga")!;
    setLogRemind("yoga", 1140);
    setLogTarget("yoga", { kind: "week", n: 3 });
    setLogRemind("water", 1080);
    setWaterGoal(3000);
    setLogRemind("gone", 5);
    expect(yoga().remindAt).toBe(1140);
    expect(waterRemindAt()).toBe(1080);
    expect(remindableItems().filter((i) => i.remindAt !== undefined).map((i) => i.id)).toEqual(["yoga", "water"]);
    const backup = settingsBackup();
    localStorage.clear();
    restoreSettings({ logItems: [...backup.logItems, { id: "bad", label: "Bad", kind: "tick", order: 1, remindAt: 5000 }] });
    expect(yoga().remindAt).toBe(1140);
    expect(waterGoal()).toBe(3000);
    expect(waterRemindAt()).toBe(1080);
    expect(allLogItems().find((i) => i.id === "bad")).not.toHaveProperty("remindAt");
    setLogRemind("yoga", undefined);
    expect(yoga()).not.toHaveProperty("remindAt");
  });

  it("useWaterGoal starts on the default, then follows changes", () => {
    function Probe() {
      return <p>goal {useWaterGoal()}</p>;
    }
    render(<Probe />);
    expect(screen.getByText("goal 2500")).toBeTruthy();
    act(() => {
      setWaterGoal(3500);
    });
    expect(screen.getByText("goal 3500")).toBeTruthy();
  });
});

describe("countdown events", () => {
  const raw = () => JSON.parse(localStorage.getItem("reel-radar-planner-settings")!);

  it("adds, changes and deletes events, kept as hidden log item entries", () => {
    expect(saveEvent({ name: "  Goa   trip ", date: "2026-12-21", emoji: "✈️" })).toBeNull();
    expect(saveEvent({ name: "Mom", date: "1960-12-25", yearly: true })).toBeNull();
    const [mom, goa] = loadEvents(); // by their own date
    expect(goa).toEqual({ id: expect.stringMatching(/^event-/), name: "Goa trip", date: "2026-12-21", emoji: "✈️" });
    expect(mom).toEqual({ id: expect.stringMatching(/^event-/), name: "Mom", date: "1960-12-25", yearly: true });
    // Tabs from before events see a removed item, so never a tile; this version never lists it.
    expect(raw().logItems.find((e: { value: { id: string } }) => e.value.id === goa.id).value).toMatchObject({ removed: true, label: "Goa trip", event: { date: "2026-12-21" } });
    expect(allLogItems().some((i) => i.id.startsWith("event-"))).toBe(false);

    expect(saveEvent({ ...goa, name: "Goa", emoji: undefined })).toBeNull();
    expect(loadEvents()[1]).toEqual({ id: goa.id, name: "Goa", date: "2026-12-21" });
    expect(saveEvent({ name: " ", date: "2026-12-21" })).toBe("Give the event a name");
    expect(saveEvent({ name: "X", date: "" })).toBe("Pick a date");
    expect(saveEvent({ name: "X", date: "2026-13-45" })).toBe("Pick a date");
    expect(saveEvent({ id: "event-gone", name: "X", date: "2026-12-21" })).toBe("That event is gone");
    deleteEvent(goa.id);
    expect(loadEvents().map((e) => e.name)).toEqual(["Mom"]);
  });

  it(`stops at ${MAX_EVENTS}`, () => {
    for (let i = 0; i < MAX_EVENTS; i++) saveEvent({ name: `E${i}`, date: "2026-12-21" });
    expect(saveEvent({ name: "One more", date: "2026-12-21" })).toMatch(/up to 50 events/);
  });

  it("cleans untrusted events", () => {
    expect(cleanEvent({ id: "event-1", name: "x".repeat(60), date: "2026-01-01", emoji: " 🎂🎂🎂🎂🎂 ", yearly: "yes" })).toEqual({ id: "event-1", name: "x".repeat(40), date: "2026-01-01", emoji: "🎂🎂🎂🎂" });
    for (const bad of [null, { id: "goal-1", name: "x", date: "2026-01-01" }, { id: "event-1", name: "", date: "2026-01-01" }, { id: "event-1", name: "x", date: "soon" }]) expect(cleanEvent(bad)).toBeNull();
  });

  it("survives a merge by a tab from before events, which only knows the four lists", () => {
    saveEvent({ name: "Goa", date: "2026-12-21" });
    const doc = raw();
    const oldTab = { tags: doc.tags, templates: doc.templates, goals: doc.goals, logItems: doc.logItems }; // what an old tab rebuilds
    const merged = mergeSettings(oldTab, { ...oldTab, logItems: [] }, oldTab);
    expect(merged.logItems!.some((e) => e.value.id.startsWith("event-"))).toBe(false); // the server deleted it: that wins, as for any item
    const kept = mergeSettings(oldTab, oldTab, { ...oldTab, logItems: [] });
    expect(kept.logItems!.some((e) => e.value.id.startsWith("event-"))).toBe(true);
  });

  it("goes in backups as events, not log items, and comes back from them", () => {
    saveEvent({ name: "Goa", date: "2026-12-21" });
    const backup = settingsBackup();
    expect(backup.logItems.some((i) => i.id.startsWith("event-"))).toBe(false);
    expect(backup.events.map((e) => e.name)).toEqual(["Goa"]);
    localStorage.clear();
    const counts = restoreSettings({ ...backup, logItems: [...backup.logItems, { id: "event-sneaky", label: "Sneaky", kind: "tick", order: 0 }], events: [...backup.events, { id: "bad" }] });
    expect(counts.events).toBe(1);
    expect(loadEvents().map((e) => e.name)).toEqual(["Goa"]);
    expect(restoreSettings({}).events).toBe(0);
  });

  it("gives React none on the first render, then the stored ones", async () => {
    saveEvent({ name: "Goa", date: "2026-12-21" });
    const seen: string[][] = [];
    const Probe = () => {
      const events = useEvents();
      seen.push(events.map((e) => e.name));
      return null;
    };
    render(<Probe />);
    expect(seen[0]).toEqual([]);
    expect(seen.at(-1)).toEqual(["Goa"]);
    act(() => void saveEvent({ name: "Mom", date: "2026-12-25" }));
    expect(seen.at(-1)).toEqual(["Goa", "Mom"]);
    act(() => window.dispatchEvent(new Event(SYNC_EVENT)));
  });
});

describe("ensureLogItem", () => {
  const LISTENING = { id: "books-listening", label: "Listening", kind: "number" as const, unit: "min" };

  it("adds the item once, at the end, and brings it back after it was removed", () => {
    expect(ensureLogItem(LISTENING)).toBeNull();
    const added = activeLogItems().at(-1)!;
    expect(added).toMatchObject(LISTENING);
    const count = activeLogItems().length;
    expect(ensureLogItem(LISTENING)).toBeNull();
    expect(activeLogItems()).toHaveLength(count);
    removeLogItem("books-listening");
    expect(activeLogItems().some((i) => i.id === "books-listening")).toBe(false);
    expect(ensureLogItem(LISTENING)).toBeNull();
    expect(activeLogItems().find((i) => i.id === "books-listening")?.removed).toBeUndefined();
  });

  it("says when the day log is full", () => {
    for (let i = activeLogItems().length; i < MAX_LOG_ITEMS; i++) expect(addLogItem(`Item ${i}`, "tick")).toBeNull();
    expect(ensureLogItem(LISTENING)).toMatch(/day log is full/);
  });
});

describe("goal plans", () => {
  it("keeps what each device logged when a goal merges, with the newer goal's name", () => {
    const goal = (name: string, updatedAt: number, id: string) => ({ value: { id: "g", name, createdAt: 1, kind: "number" as const, target: 10, entries: [{ id, date: "2027-01-02", n: 1 }] }, updatedAt });
    const doc = (g: ReturnType<typeof goal>) => ({ tags: [], templates: [], goals: [g] });
    const merged = mergeSettings(doc(goal("Old", 2, "a")), doc(goal("New", 3, "b")), doc(goal("Base", 1, "z")));
    expect(merged.goals[0].value.name).toBe("New");
    expect(merged.goals[0].value.entries!.map((e) => e.id).sort()).toEqual(["a", "b"]);
  });

  it("comes back from a backup with its plan", () => {
    addGoal("Save", "2027-12-31", { kind: "number", target: 100, unit: "₹" });
    const backup = settingsBackup();
    deleteGoal(loadGoals()[0].id);
    restoreSettings(backup);
    expect(loadGoals()[0]).toMatchObject({ name: "Save", kind: "number", target: 100, unit: "₹" });
  });
});
