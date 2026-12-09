import { describe, expect, it } from "vitest";
import { computePlannerStats, computeUnscheduled, weekStart } from "./plannerStats";
import type { Todo } from "./todos";

const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({
  id,
  text: id,
  completed: false,
  createdAt: "2026-03-01T00:00:00.000Z",
  ...extra,
});

// 2026-03-02 is a Monday.
describe("computePlannerStats", () => {
  const days: Record<string, Todo[]> = {
    "2026-03-02": [
      todo("a", { completed: true, start: 540, duration: 60, tag: "work", spent: 50 }),
      todo("b", { start: 600, duration: 30, tag: "work" }),
    ],
    "2026-03-03": [todo("c", { completed: true, tag: "home" }), todo("d")],
    "2026-03-05": [todo("e", { carriedFrom: "2026-03-02" }), todo("f", { completed: true, carriedFrom: "2026-03-04" })],
    "2026-02-01": [todo("outside", { completed: true })],
  };

  it("totals tasks, planned, done and focused time in the range", () => {
    const s = computePlannerStats(days, "2026-03-02", "2026-03-08");
    expect(s).toMatchObject({ total: 6, done: 3, plannedMinutes: 90, doneMinutes: 60, focusedMinutes: 50 });
  });

  it("splits completion by weekday, Monday first", () => {
    const s = computePlannerStats(days, "2026-03-02", "2026-03-08");
    expect(s.byWeekday.map((w) => w.day)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(s.byWeekday[0]).toEqual({ day: 1, total: 2, done: 1 });
    expect(s.byWeekday[3]).toEqual({ day: 4, total: 2, done: 1 });
    expect(s.byWeekday[6]).toEqual({ day: 0, total: 0, done: 0 });
  });

  it("groups by tag, most tasks first", () => {
    const s = computePlannerStats(days, "2026-03-02", "2026-03-08");
    expect(s.byTag).toEqual([
      { tag: null, total: 3, done: 1 },
      { tag: "work", total: 2, done: 1 },
      { tag: "home", total: 1, done: 1 },
    ]);
  });

  it("lists carried-over tasks by days pushed", () => {
    const s = computePlannerStats(days, "2026-03-02", "2026-03-08");
    expect(s.carried.map((c) => [c.text, c.days, c.completed])).toEqual([
      ["e", 3, false],
      ["f", 1, true],
    ]);
  });

  it("has one bucket per day, including empty days", () => {
    const s = computePlannerStats(days, "2026-03-02", "2026-03-04");
    expect(s.buckets).toEqual([
      { start: "2026-03-02", end: "2026-03-02", plannedMinutes: 90, doneMinutes: 60 },
      { start: "2026-03-03", end: "2026-03-03", plannedMinutes: 0, doneMinutes: 0 },
      { start: "2026-03-04", end: "2026-03-04", plannedMinutes: 0, doneMinutes: 0 },
    ]);
  });

  it("uses weekly buckets from Monday for long ranges", () => {
    const s = computePlannerStats(days, "2026-02-01", "2026-03-08");
    expect(s.buckets[0]).toMatchObject({ start: "2026-02-01", end: "2026-02-01" }); // a Sunday: partial first week
    expect(s.buckets[1]).toMatchObject({ start: "2026-02-02", end: "2026-02-08" });
    expect(s.buckets.at(-1)).toMatchObject({ start: "2026-03-02", end: "2026-03-08", plannedMinutes: 90 });
    expect(s.total).toBe(7);
  });

  it("finds the Monday of a week", () => {
    expect(weekStart("2026-03-08")).toBe("2026-03-02");
    expect(weekStart("2026-03-02")).toBe("2026-03-02");
  });
});

describe("computeUnscheduled", () => {
  const at = (date: string, h: number) => new Date(`${date}T${String(h).padStart(2, "0")}:00:00`).getTime();

  it("counts finished tasks with no time on the day they were ticked, and open ones on past days", () => {
    const days = {
      "2026-03-01": [todo("late", { completed: true, doneAt: at("2026-03-02", 9) }), todo("left"), todo("timed", { start: 600, completed: true })],
      "2026-03-02": [todo("plain", { completed: true }), todo("copy", { dailyId: "d", completed: true, doneAt: at("2026-03-02", 10) })],
      "2026-03-03": [todo("today", { completed: true, doneAt: at("2026-03-03", 8) }), todo("still")],
      "2026-02-20": [todo("old", { completed: true, doneAt: at("2026-03-01", 7) }), todo("before")],
      "2026-03-09": [todo("ahead", { completed: true, doneAt: at("2026-03-20", 7) })],
    };
    const r = computeUnscheduled(days, "2026-03-01", "2026-03-03", "2026-03-03");
    expect(r.days).toEqual([
      { date: "2026-03-01", done: 1, open: 1 }, // "old" was ticked here; "left" is still open
      { date: "2026-03-02", done: 3, open: 0 }, // "late" by its tick, "plain" by its day, the repeat copy
      { date: "2026-03-03", done: 1, open: 0 }, // today isn't over, so "still" isn't left open yet
    ]);
    expect(r.total).toBe(5);
    expect(r.average).toBe(2); // the two finished days, not today
    expect(r.best).toEqual({ date: "2026-03-02", done: 3, open: 0 });
  });

  it("averages every day of a range that's over, and has no best day when nothing was done", () => {
    const r = computeUnscheduled({ "2026-03-01": [todo("open")] }, "2026-03-01", "2026-03-02", "2026-03-10");
    expect(r).toEqual({ days: [{ date: "2026-03-01", done: 0, open: 1 }, { date: "2026-03-02", done: 0, open: 0 }], total: 0, average: 0, best: null });
    expect(computeUnscheduled({}, "2026-03-10", "2026-03-10", "2026-03-10").average).toBe(0);
  });
});
