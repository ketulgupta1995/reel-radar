import { describe, expect, it } from "vitest";
import { dueChecks, dueHabits, dueMoneyAsks, dueReminders, fmtTime, missingDailyTasks, reminderBody, reminderKey, repeatsOn, taskButtons, validMoneyAsks } from "./reminders";
import type { LogItemDef } from "./plannerSettings";
import type { DailyTask, Todo } from "./todos";

const todo = (extra: Partial<Todo> = {}): Todo => ({ id: "t", text: "Gym", completed: false, createdAt: "", ...extra });
const MON = "2026-03-02";

describe("dueReminders", () => {
  it("covers the lead time up to the start, skipping done and unscheduled tasks", () => {
    const list = [todo({ start: 600 }), todo({ id: "done", start: 600, completed: true }), todo({ id: "free" })];
    expect(dueReminders(list, 594, 5)).toEqual([]);
    expect(dueReminders(list, 595, 5).map((t) => t.id)).toEqual(["t"]);
    expect(dueReminders(list, 600, 5).map((t) => t.id)).toEqual(["t"]);
    expect(dueReminders(list, 601, 5)).toEqual([]);
  });

  it("allows a late window, so a late run doesn't lose an at-start reminder", () => {
    const list = [todo({ start: 600 })];
    expect(dueReminders(list, 603, 0, 5)).toHaveLength(1);
    expect(dueReminders(list, 606, 0, 5)).toEqual([]);
  });
});

describe("buttons", () => {
  const acts = (t: Todo, ended?: boolean) => taskButtons(MON, t, ended).actions?.map((a) => a.action);

  it("offers what fits the task and the moment, most useful first", () => {
    expect(acts(todo({ start: 600 }))).toEqual(["done", "later", "tomorrow"]);
    expect(acts(todo({ start: 600 }), true)).toEqual(["done", "tomorrow"]);
    expect(acts(todo({ start: 600, dailyId: "d" }))).toEqual(["done", "later"]);
    expect(taskButtons(MON, todo({ start: 600, calendarId: "c" }))).toEqual({});
  });

  it("are on \"Did you finish?\", not on checks about several tasks", () => {
    const checks = { morning: 510, night: 1290 };
    expect(dueChecks(MON, [todo({ start: 600, duration: 30 })], 632, checks, [], 0)[0]).toMatchObject({ act: "ended", on: { date: MON, id: "t", start: 600 } });
    expect(dueChecks(MON, [todo()], 510, checks, [], 0)[0]).not.toHaveProperty("actions");
  });
});

describe("Money's reminders", () => {
  const all = { statements: true, balance: true, bills: true };
  const titles = (date: string, minutes: number, asks = all) => dueMoneyAsks(date, minutes, asks).map((a) => a.title);
  it("come at nine: the statement on the 1st and 15th, other accounts on the 1st", () => {
    expect(titles("2026-11-01", 540)).toEqual(["Import your bank statement", "Record your funds and other accounts"]);
    expect(titles("2026-12-15", 599)).toEqual(["Import your bank statement"]);
    expect(titles("2026-12-27", 540)).toEqual([]); // a Sunday: no weekly check-in any more
    expect(titles("2026-11-01", 539)).toEqual([]);
    expect(titles("2026-11-01", 600)).toEqual([]);
    expect(titles("2026-11-01", 540, { ...all, statements: false, balance: false })).toEqual([]);
  });
  it("takes only three yes-or-no answers", () => {
    expect(validMoneyAsks(all)).toBe(true);
    for (const bad of [null, "x", {}, { ...all, bills: 1 }]) expect(validMoneyAsks(bad)).toBe(false);
  });
});

describe("dueHabits", () => {
  const habit = (extra: Partial<LogItemDef> = {}): LogItemDef => ({ id: "h", label: "Yoga", kind: "tick", order: 0, remindAt: 600, ...extra });
  const due = (item: LogItemDef, logs = {}, now = 600, late = 0) => dueHabits(MON, [item], logs, now, late).map((h) => h.body);

  it("reminds at its time only while it isn't done", () => {
    expect(dueHabits(MON, [habit()], {}, 600)).toEqual([{ key: `${MON}:habit:h:600`, title: "Yoga", body: "Not done yet today", actions: [{ action: "done", title: "Done" }], on: { date: MON, id: "h", habit: true } }]);
    // A number needs typing in, so it has no Done.
    expect(dueHabits(MON, [habit({ kind: "number" })], {}, 600)[0]).not.toHaveProperty("actions");
    expect(due(habit(), {}, 599)).toEqual([]);
    expect(due(habit(), {}, 601)).toEqual([]);
    expect(due(habit(), {}, 605, 5)).toHaveLength(1);
    expect(due(habit(), {}, 606, 5)).toEqual([]);
    expect(due(habit(), { [MON]: { ticks: { h: {} } } })).toEqual([]);
    expect(due(habit({ remindAt: undefined }))).toEqual([]);
    expect(due(habit({ remindAt: 0 }), {}, 0)).toHaveLength(1);
  });

  it("says how far a number has got, and stops at its target", () => {
    const piano = habit({ kind: "number", unit: "min", target: { kind: "daily", n: 20 } });
    expect(due(piano, { [MON]: { counts: { h: 12 } } })).toEqual(["12 of 20 min so far"]);
    expect(due(piano, { [MON]: { counts: { h: 20 } } })).toEqual([]);
  });

  it("skips days off, a met week, at-most habits and removed ones, but not water", () => {
    expect(due(habit({ target: { kind: "daily", days: [2] } }))).toEqual([]);
    const weekly = habit({ target: { kind: "week", n: 1 } });
    expect(due(weekly)).toHaveLength(1);
    expect(due(weekly, { "2026-03-04": { ticks: { h: {} } } })).toEqual([]);
    expect(due(weekly, { "2026-03-01": { ticks: { h: {} } } })).toHaveLength(1); // last week's
    expect(due(habit({ kind: "number", target: { kind: "atMost", n: 2 } }))).toEqual([]);
    expect(due(habit({ removed: true }))).toEqual([]);
    const water = habit({ id: "water", kind: "number", unit: "ml", removed: true, target: { kind: "daily", n: 2500 } });
    expect(due(water, { [MON]: { water: 1250 } })).toEqual(["1,250 of 2,500 ml so far"]);
  });
});

describe("reminder text", () => {
  it("says how far away the block is", () => {
    expect(reminderBody(todo({ start: 600, duration: 30 }), 595)).toBe("In 5 min · 10 AM–10:30 AM");
    expect(reminderBody(todo({ start: 600 }), 600)).toBe("Starting now · 10 AM–11 AM");
    expect(reminderBody(todo({ start: 600, note: "bring keys" }), 602)).toBe("Started 2 min ago · 10 AM–11 AM\nbring keys");
  });

  it("changes key when a task moves to a new time", () => {
    expect(reminderKey(MON, todo({ start: 600 }))).not.toBe(reminderKey(MON, todo({ start: 660 })));
  });

  it("formats times", () => {
    expect(fmtTime(0)).toBe("12 AM");
    expect(fmtTime(13 * 60 + 5)).toBe("1:05 PM");
  });
});

describe("missingDailyTasks", () => {
  const task: DailyTask = { id: "d", text: "Walk", startDate: MON };

  it("finds tasks due that day without a copy", () => {
    expect(missingDailyTasks([task], [], MON)).toEqual([task]);
    expect(missingDailyTasks([task], [todo({ dailyId: "d" })], MON)).toEqual([]);
  });

  it("respects the start date, weekdays and skipped days", () => {
    expect(missingDailyTasks([task], [], "2026-03-01")).toEqual([]);
    expect(missingDailyTasks([{ ...task, days: [2] }], [], MON)).toEqual([]);
    expect(repeatsOn({ ...task, days: [1] }, MON)).toBe(true);
    expect(missingDailyTasks([{ ...task, skipDates: [MON] }], [], MON)).toEqual([]);
  });
});
