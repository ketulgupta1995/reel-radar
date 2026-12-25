import { describe, expect, it } from "vitest";
import type { LogItemDef } from "./plannerSettings";
import type { DayLog, Todo } from "./todos";
import { nextYear, reviewYear, yearsWithData, type YearData } from "./yearReview";

const T = "2026-12-25";
const task = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "", ...extra });
const habit = (id: string): LogItemDef => ({ id, label: id, kind: "tick", order: 0, target: { kind: "daily", days: [0, 1, 2, 3, 4, 5, 6] } }) as LogItemDef;
const data = (parts: Partial<YearData> = {}): YearData => ({ days: {}, daily: [], logs: {}, items: [], goals: [], ...parts });

describe("the year in review", () => {
  it("has nothing to say about an empty year", () => {
    expect(reviewYear("2026", data(), T)).toBeNull();
    expect(yearsWithData({ days: { "2027-01-01": [task("later")] }, logs: {} }, T)).toEqual([]);
  });

  it("counts what was done, a cleared repeat too, and leaves out other years and days ahead", () => {
    const r = reviewYear(
      "2026",
      data({
        days: {
          "2025-12-31": [task("old", { completed: true })],
          "2026-10-05": [task("a", { completed: true, tag: "work", spent: 30 }), task("b")],
          "2026-12-01": [task("c", { completed: true, tag: "work" }), task("d", { completed: true, tag: "health" }), task("r", { completed: true, dailyId: "walk" })],
          "2026-12-30": [task("ahead", { completed: true })],
        },
        daily: [{ id: "walk", text: "Walk", startDate: "2026-10-01", tag: "health", doneDates: ["2026-10-06", "2026-12-01", "2025-05-05"] }],
      }),
      T
    )!;
    expect(r).toMatchObject({ from: "2026-10-05", to: T, done: 5, total: 6, activeDays: 3, focusedMinutes: 30, bestDay: { date: "2026-12-01", done: 3 } });
    expect(r.months).toEqual([{ month: "2026-10", done: 2 }, { month: "2026-11", done: 0 }, { month: "2026-12", done: 3 }]);
    expect(r.tags).toEqual([{ tag: "work", done: 2 }, { tag: "health", done: 2 }]);
    expect(r.ideas).toEqual([]);
  });

  it("ranks the habits, counts why things slid, and turns that into ideas", () => {
    const logs: Record<string, DayLog> = {};
    for (let d = 1; d <= 24; d++) logs[`2026-12-${String(d).padStart(2, "0")}`] = { wake: "07:00", ticks: { Yoga: {}, ...(d <= 4 ? { Read: {} } : {}) } };
    const r = reviewYear(
      "2026",
      data({
        logs,
        items: [habit("Read"), habit("Yoga"), { ...habit("Loose"), target: undefined }],
        days: {
          "2026-12-10": [task("Taxes", { postponed: 5, whys: [{ at: "2026-12-08", why: "boring" }, { at: "2026-12-09", why: "boring" }] }), task("Call", { postponed: 1, completed: true, whys: [{ at: "2026-12-09", why: "big" }] })],
        },
        goals: [{ id: "g", name: "Read 12 books", createdAt: 0, doneAt: new Date("2026-12-20T10:00:00").getTime() }, { id: "h", name: "Open", createdAt: 0 }],
      }),
      T
    )!;
    expect(r.habits.map((h) => [h.item.id, h.rate, h.best.n])).toEqual([["Yoga", 100, 24], ["Read", 17, 4]]);
    expect(r.whys.map((w) => [w.id, w.n])).toEqual([["boring", 2], ["big", 1]]);
    expect(r).toMatchObject({ moved: 6, mostMoved: { text: "Taxes", times: 5, done: false } });
    expect(r.goals.map((g) => g.name)).toEqual(["Read 12 books"]);
    expect(r.ideas).toHaveLength(3);
    expect(r.ideas[0]).toContain("boring");
    expect(r.ideas[1]).toContain("Read was kept 17%");
    expect(r.ideas[2]).toContain("Yoga is solid at 100%");
  });

  it("points at the next year from November on", () => {
    expect(nextYear("2026", "2026-10-31")).toBeNull();
    expect(nextYear("2026", T)).toBe("2027");
    expect(nextYear("2025", T)).toBeNull();
  });
});
