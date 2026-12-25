// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addListening } from "./booksDoc";
import { linkPlanner, plannerLinked, sendToPlanner, PLANNER_ITEM } from "./booksPlanner";
import { MAX_LOG_ITEMS, activeLogItems, addLogItem, removeLogItem } from "@/lib/todos/plannerSettings";
import { loadDayLog, setLogCount } from "@/lib/todos/todos";
import { requests, routeFetch } from "@/test/pages";

const TODAY = new Date(2026, 11, 20, 18);

beforeEach(() => {
  vi.useFakeTimers({ now: TODAY, toFake: ["Date"] });
});

describe("Books in the Planner", () => {
  it("adds the Listening item when linked and fills in today's minutes, pulling the log first", async () => {
    const fetch = routeFetch();
    addListening(12 * 60);
    expect(await linkPlanner(true)).toBeNull();
    expect(plannerLinked()).toBe(true);
    expect(activeLogItems().find((i) => i.id === PLANNER_ITEM)).toMatchObject({ label: "Listening", kind: "number", unit: "min" });
    expect(loadDayLog("2026-12-20").counts?.[PLANNER_ITEM]).toBe(12);
    const pulls = requests(fetch, "/api/sync").filter(({ init }) => !init?.method || init.method === "GET");
    expect(pulls.some(({ url }) => url.searchParams.get("keys")?.includes("planner-log"))).toBe(true);

    addListening(9 * 60);
    await sendToPlanner(TODAY);
    expect(loadDayLog("2026-12-20").counts?.[PLANNER_ITEM]).toBe(21);
  });

  it("writes nothing when not linked, with no minutes, when unchanged, or when the log can't be pulled", async () => {
    routeFetch();
    addListening(5 * 60);
    await sendToPlanner(TODAY);
    expect(loadDayLog("2026-12-20").counts).toBeUndefined(); // not linked

    expect(await linkPlanner(true)).toBeNull();
    setLogCount("2026-12-20", PLANNER_ITEM, 3); // changed by hand in the Planner meanwhile
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    await sendToPlanner(TODAY);
    expect(loadDayLog("2026-12-20").counts?.[PLANNER_ITEM]).toBe(3); // offline: today's log is left alone

    routeFetch();
    await sendToPlanner(new Date(2026, 11, 21, 9)); // nothing listened that day
    expect(loadDayLog("2026-12-21").counts).toBeUndefined();
    await sendToPlanner(TODAY);
    expect(loadDayLog("2026-12-20").counts?.[PLANNER_ITEM]).toBe(5);
    await sendToPlanner(TODAY); // the same: no new write
    expect(loadDayLog("2026-12-20").counts?.[PLANNER_ITEM]).toBe(5);
  });

  it("turns off without touching the Planner, and can't turn on while offline or with a full day log", async () => {
    routeFetch();
    expect(await linkPlanner(true)).toBeNull();
    expect(await linkPlanner(false)).toBeNull();
    expect(plannerLinked()).toBe(false);
    expect(activeLogItems().some((i) => i.id === PLANNER_ITEM)).toBe(true);

    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    expect(await linkPlanner(true)).toMatch(/Couldn't reach the Planner/);
    expect(plannerLinked()).toBe(false);

    routeFetch();
    removeLogItem(PLANNER_ITEM);
    for (let i = activeLogItems().length; i < MAX_LOG_ITEMS; i++) addLogItem(`Item ${i}`, "tick");
    expect(await linkPlanner(true)).toMatch(/day log is full/);
    expect(plannerLinked()).toBe(false);
  });
});
