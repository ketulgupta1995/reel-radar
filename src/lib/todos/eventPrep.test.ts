// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePrepTasks, movePrepTasks } from "./eventPrep";
import { cleanEvent, loadEvents, restoreSettings, saveEvent, settingsBackup } from "./plannerSettings";
import { deleteTodo, loadTodos, toggleTodo } from "./todos";

const T = "2026-12-20";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 20, 10));
});
afterEach(() => vi.useRealTimers());

const mom = () => saveEvent({ name: "Mom", date: "1960-12-25", yearly: true, prep: [{ id: "gift", text: " Buy  a gift ", before: 7 }, { id: "call", text: "Call", before: 0 }] });

describe("makePrepTasks", () => {
  it("puts a step on today once, due on the event's day, and never again after it's deleted", () => {
    mom();
    expect(makePrepTasks()).toHaveLength(1);
    expect(loadTodos(T)).toEqual([expect.objectContaining({ id: "prep:gift:2026-12-25", text: "Buy a gift", note: "For Mom", due: "2026-12-25", completed: false })]);
    expect(loadEvents()[0].prep![0].madeFor).toBe("2026-12-25");
    deleteTodo("prep:gift:2026-12-25", T);
    expect(makePrepTasks()).toEqual([]);
    expect(makePrepTasks("2027-12-19").map((t) => t.id)).toEqual(["prep:gift:2027-12-25"]);
  });

  it("agrees with another device that already made the task", () => {
    mom();
    makePrepTasks();
    const e = loadEvents()[0];
    restoreSettings({ events: [{ ...e, prep: [{ id: "gift", text: "Buy a gift", before: 7 }] }] }); // the mark hasn't arrived, the task has
    expect(makePrepTasks()).toEqual([]);
    expect(loadTodos(T)).toHaveLength(1);
    expect(loadEvents()[0].prep![0].madeFor).toBe("2026-12-25");
  });

  it("keeps the mark when a form opened earlier is saved", () => {
    mom();
    const e = loadEvents()[0];
    makePrepTasks();
    saveEvent({ ...e, name: "Mum" });
    expect(makePrepTasks()).toEqual([]);
  });

  it("moves the deadline of unfinished tasks with the event", () => {
    saveEvent({ name: "Goa", date: "2026-12-24", prep: [{ id: "a", text: "Book", before: 10 }, { id: "b", text: "Pack", before: 10 }] });
    makePrepTasks();
    toggleTodo("prep:b:2026-12-24", T);
    movePrepTasks(loadEvents()[0], "2026-12-28");
    expect(loadTodos(T).map((t) => t.due)).toEqual(["2026-12-28", "2026-12-24"]);
    movePrepTasks({ id: "event-x", name: "x", date: T }, T); // no steps: nothing to do
  });

  it("goes in a backup, and drops steps that aren't well formed", () => {
    mom();
    expect(settingsBackup().events[0].prep).toHaveLength(2);
    const bad = [null, { id: "", text: "x", before: 1 }, { id: "a", text: " ", before: 1 }, { id: "a", text: "x", before: 999 }, { id: "ok", text: "x", before: 1, madeFor: "soon" }];
    expect(cleanEvent({ id: "event-1", name: "E", date: T, prep: bad })!.prep).toEqual([{ id: "ok", text: "x", before: 1 }]);
    expect(cleanEvent({ id: "event-1", name: "E", date: T, prep: "no" })).not.toHaveProperty("prep");
  });
});
