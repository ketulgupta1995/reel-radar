// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addGoalTask, answerWeek, goalAsks, goalRowState, goalSteps, NO_GOAL_ASKS, removeGoalTasks, setGoalRowState, settleStages, weekAnswered } from "./goalSteps";
import { addGoal, addGoalEntries, loadGoals, logGoal, patchGoal, setGoalStage, skipGoalEntry, updateGoal } from "./plannerSettings";
import { loadTodos, saveTodos, setTodoGoal, toggleTodo, type Todo } from "./todos";

// Wednesday 11 November 2026.
const T = "2026-11-11";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 11, 9));
});
afterEach(() => vi.useRealTimers());

const late = { kind: "number" as const, target: 12, unit: "books", startOn: "2026-08-01", work: [{ id: "w", text: "Read", minutes: 30, times: 3 }] };
const id = () => loadGoals()[0].id;

describe("what Today asks about goals", () => {
  it("is nothing without goals or on a past day", () => {
    expect(goalAsks(T, T)).toBe(NO_GOAL_ASKS);
    addGoal("Books", "2026-12-31", late);
    expect(goalAsks("2026-11-10", T)).toBe(NO_GOAL_ASKS);
  });

  it("has the day's offers, the week's steps and what stays behind; a later day only has offers", () => {
    addGoal("Books", "2026-12-31", late);
    const asks = goalAsks(T, T);
    expect([asks.nudges.length, asks.week, asks.stuck.length]).toEqual([1, 6, 1]);
    const later = goalAsks("2026-11-13", T);
    expect([later.nudges.length, later.week, later.stuck.length]).toEqual([1, 0, 0]);
  });

  it("adds a step as a task of the goal, and takes it back", () => {
    addGoal("Books", "2026-12-31", late);
    const goal = loadGoals()[0];
    const a = addGoalTask(T, goal, goal.work![0], 30, 600);
    const b = addGoalTask(T, goal, goal.work![0], 30);
    expect(loadTodos(T)).toMatchObject([{ id: a, text: "Read", start: 600, duration: 30, goalId: goal.id, goalStep: "w" }, { id: b, goalStep: "w" }]);
    expect(loadTodos(T)[1].start).toBeUndefined();
    setTodoGoal(b, undefined, T);
    expect(loadTodos(T)[1].goalStep).toBeUndefined();
    removeGoalTasks([{ id: a, date: T }, { id: b, date: T }]);
    expect(loadTodos(T)).toEqual([]);
  });
});

describe("stages tick themselves", () => {
  const stages = [{ id: "s1", text: "Outline" }, { id: "s2", text: "Draft" }];
  it("when their task is done, and open again when it's unticked", () => {
    addGoal("Plain");
    addGoal("Write", undefined, { kind: "project", stages });
    const goal = loadGoals()[1];
    const task = addGoalTask(T, goal, stages[0], 60);
    expect(settleStages()).toEqual([]);
    toggleTodo(task, T);
    expect(settleStages()).toMatchObject([{ stageId: "s1", text: "Outline" }]);
    expect(loadGoals()[1].stages![0]).toMatchObject({ doneBy: task });
    expect(settleStages()).toEqual([]);
    toggleTodo(task, T);
    settleStages();
    expect(loadGoals()[1].stages![0].doneAt).toBeUndefined();
  });

  it("but one unticked by hand stays open", () => {
    addGoal("Write", undefined, { kind: "project", stages });
    toggleTodo(addGoalTask(T, loadGoals()[0], stages[0], 60), T);
    settleStages();
    vi.setSystemTime(new Date(2026, 10, 11, 10));
    setGoalStage(id(), "s1", false);
    expect(settleStages()).toEqual([]);
    expect(loadGoals()[0].stages![0].doneAt).toBeUndefined();
  });
});

it("a plan's offers skip the goals already in it, and paused ones", () => {
  addGoal("Trip");
  saveTodos([{ id: "t", text: "Book", completed: false, createdAt: "", goalId: id() } as Todo], "2026-11-12");
  const days = { "2026-11-12": loadTodos("2026-11-12") };
  expect(goalSteps(T, days).map((o) => o.text)).toEqual(["Book"]);
  expect(goalSteps(T, days, new Set([id()]))).toEqual([]);
  patchGoal(id(), { pausedUntil: "2026-12-01" });
  expect(goalSteps(T, days)).toEqual([]);
});

it("remembers what was put away, for the day and the week", () => {
  expect([goalRowState(T), weekAnswered(T)]).toEqual([null, false]);
  setGoalRowState(T, "away");
  answerWeek(T);
  expect([goalRowState(T), goalRowState("2026-11-12"), weekAnswered("2026-11-15"), weekAnswered("2026-11-16")]).toEqual(["away", null, true, false]);
  localStorage.setItem("reel-radar-planner-goals-day", "{broken");
  expect(goalRowState(T)).toBeNull();
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("full");
  });
  expect(() => setGoalRowState(T, "added")).not.toThrow();
  full.mockRestore();
});

describe("changing a goal", () => {
  it("patches some of it, and takes fields away", () => {
    addGoal("Books", "2026-12-31", late);
    patchGoal(id(), { target: 6, askAfter: "2026-12-01", work: undefined });
    expect(loadGoals()[0]).toMatchObject({ target: 6, askAfter: "2026-12-01", unit: "books" });
    expect("work" in loadGoals()[0]).toBe(false);
  });

  it("adds entries from an app once, and leaves one out for good", () => {
    addGoal("Books", "2026-12-31", late);
    const found = [{ id: "book:1", date: "2026-11-01", n: 1, name: "Emma" }];
    addGoalEntries(id(), found);
    addGoalEntries(id(), found);
    logGoal(id(), T, 1);
    expect(loadGoals()[0].entries).toHaveLength(2);
    skipGoalEntry(id(), "book:1", true);
    updateGoal(id(), { name: "Books", by: "2026-12-31", plan: { ...late, target: 10 } });
    expect(loadGoals()[0]).toMatchObject({ target: 10, skip: ["book:1"] });
    skipGoalEntry(id(), "book:1", false);
    expect(loadGoals()[0].skip).toBeUndefined();
  });
});
