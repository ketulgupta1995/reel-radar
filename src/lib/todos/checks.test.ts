import { describe, expect, it } from "vitest";
import { planDay, readyToPlan, usualLength } from "./autoSchedule";
import { cleanWhys, countWhys } from "./postpone";
import { dueChecks } from "./reminders";
import type { Todo } from "./todos";

const D = "2026-11-08";
const checks = { morning: 510, night: 1290 };
const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "", ...extra });
const acts = (todos: Todo[], now: number, sent: string[] = [], late = 0) => dueChecks(D, todos, now, checks, sent, late);

describe("dueChecks", () => {
  it("asks for a plan in the morning, once", () => {
    expect(acts([], 510)[0]).toMatchObject({ act: "plan", body: expect.stringContaining("Nothing planned") });
    expect(acts([todo("a")], 510)[0].body).toContain("1 task without a time");
    expect(acts([todo("a", { start: 600 }), todo("b", { start: 700 })], 510)[0].body).toContain("2 tasks planned");
    expect(acts([], 512)).toEqual([]);
    expect(acts([], 512, [], 5)).toHaveLength(1);
    expect(acts([], 510, [`${D}:plan`])).toEqual([]);
  });

  it("asks at night only about tasks that are owed", () => {
    expect(acts([todo("a"), todo("b", { completed: true }), todo("r", { dailyId: "d" }), todo("c", { calendarId: "x" })], 1290)).toMatchObject([{ act: "night", title: "1 left today" }]);
    expect(acts([todo("r", { dailyId: "d" })], 1290)).toEqual([]);
  });

  it("asks about a block 2 minutes after it ends, or to re-plan when more were missed", () => {
    const a = todo("a", { start: 600, duration: 30 });
    expect(acts([a], 631)).toEqual([]);
    expect(acts([a], 632)).toMatchObject([{ act: "ended", title: "Did you finish “a”?" }]);
    expect(acts([{ ...a, completed: true }], 632)).toEqual([]);
    expect(acts([a, todo("b", { start: 540, duration: 30 })], 632)).toMatchObject([{ act: "replan", title: "2 blocks not done" }]);
  });

  it("stays quiet in a calendar event, outside the day, and past the daily limits", () => {
    const a = todo("a", { start: 600, duration: 30 });
    expect(acts([a, todo("m", { start: 620, calendarId: "x" })], 632)).toEqual([]);
    expect(acts([todo("late", { start: 1270, duration: 30 })], 1302)).toEqual([]);
    expect(acts([a], 632, [1, 2, 3].map((n) => `${D}:end:${n}:1`))).toEqual([]);
    expect(acts([a, todo("b", { start: 540, duration: 30 })], 632, [1, 2].map((n) => `${D}:behind:${n}:1`))).toEqual([]);
  });
});

describe("planning again", () => {
  const timed = (spent: number) => todo("x", { text: "Report", completed: true, spent });
  it("knows how long a task takes once it has been timed twice", () => {
    expect(usualLength("report ", { a: [timed(50)] })).toBeUndefined();
    expect(usualLength("report ", { a: [timed(50)], b: [timed(95)], c: [timed(92)] })).toBe(90);
  });
  it("places missed blocks again, but never a repeat", () => {
    const todos = [todo("a", { text: "Report", start: 540, duration: 30 }), todo("r", { start: 540, duration: 30, dailyId: "d" })];
    const ready = readyToPlan(todos, new Set(["a", "r"]), { a: [timed(90), timed(90)] });
    expect(planDay(ready, { from: 480, to: 1320, usual: false }, 700).placed).toEqual([{ id: "a", text: "Report", start: 705, duration: 90 }]);
  });
});

describe("reasons", () => {
  it("counts them over a period, most often first", () => {
    const days = { [D]: [todo("a", { whys: [{ at: D, why: "boring" }, { at: "2026-01-01", why: "big" }] }), todo("b", { whys: [{ at: D, why: "boring" }, { at: D, why: "mood" }] })] };
    expect(countWhys(days, "2026-11-01", D).map((w) => [w.id, w.n])).toEqual([["boring", 2], ["mood", 1]]);
  });
  it("drops malformed ones from a backup", () => {
    expect(cleanWhys("x")).toEqual([]);
    expect(cleanWhys([null, { at: "bad", why: "big" }, { at: D, why: "nope" }, { at: D, why: "big", more: 1 }])).toEqual([{ at: D, why: "big" }]);
  });
});
