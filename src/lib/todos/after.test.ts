// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planDay } from "./autoSchedule";
import { dayLine } from "./plannerToday";
import { parseQuickAdd } from "./quickAdd";
import { dueReminders, reminderBody } from "./reminders";
import {
  addTodo, copyTodoToDate, getDueTodos, hideTodoUntil, loadAllTodos, loadDailyTasks, loadTodos, loadTodosWithDaily, makeTodoDaily, moveTodoToDate, POSTPONED_EVENT, previewTodosWithDaily,
  saveTodos, scheduleTodo, setTodoRepeat, setTodoTravel, shiftDate, toggleTodo, type Todo,
} from "./todos";

const T = "2026-11-08";
const task = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "2026-11-01T00:00:00.000Z", ...extra });
const names = (date: string) => previewTodosWithDaily(date).map((t) => t.text);
const setDay = (date: string) => vi.setSystemTime(new Date(`${date}T09:00:00`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  setDay(T);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});
afterEach(() => vi.useRealTimers());

describe("repeating some days after it was done", () => {
  const add = () => addTodo("Haircut", T, undefined, undefined, { after: 30 })[0];

  it("shows every day until it's done, then stays away for that long", () => {
    const t = add();
    expect(names(shiftDate(T, 1))).toEqual([]); // the days ahead wait to see when it's done
    setDay("2026-11-10");
    const late = loadTodosWithDaily("2026-11-10");
    expect(late.map((x) => x.text)).toEqual(["Haircut"]);
    expect(late[0].dailyId).toBe(t.dailyId);
    toggleTodo(late[0].id, "2026-11-10");
    expect(loadDailyTasks()[0]).toMatchObject({ after: 30, lastDone: "2026-11-10" });
    setDay("2026-12-09");
    expect(names("2026-12-09")).toEqual([]);
    expect(names("2026-12-10")).toEqual(["Haircut"]); // the day it comes back is already there to see
    expect(names("2026-12-11")).toEqual([]);
  });

  it("takes a tick back, to the time it was done before", () => {
    const t = add();
    toggleTodo(t.id, T);
    toggleTodo(t.id, T);
    expect(loadDailyTasks()[0].lastDone).toBeUndefined();
    toggleTodo(t.id, T);
    setDay("2026-12-10");
    const [again] = loadTodosWithDaily("2026-12-10");
    toggleTodo(again.id, "2026-12-10");
    expect(loadDailyTasks()[0]).toMatchObject({ lastDone: "2026-12-10", prevDone: T });
    toggleTodo(again.id, "2026-12-10");
    expect(loadDailyTasks()[0].lastDone).toBe(T);
  });

  it("drops later copies when an earlier day's is ticked", () => {
    const t = add();
    setDay("2026-11-09");
    loadTodosWithDaily("2026-11-09");
    toggleTodo(t.id, T);
    expect(loadTodos("2026-11-09")).toEqual([]);
  });

  it("starts from the last time it was done when an old repeat is changed to it, and forgets it when changed back", () => {
    saveTodos([task("Plants")], T);
    makeTodoDaily("Plants", T);
    toggleTodo("Plants", T);
    setDay("2026-11-09");
    const [copy] = loadTodosWithDaily("2026-11-09");
    setTodoRepeat(copy.id, { after: 7 }, "2026-11-09");
    expect(loadDailyTasks()[0]).toMatchObject({ after: 7, lastDone: T });
    setTodoRepeat(copy.id, { after: 5 }, "2026-11-09");
    expect(loadDailyTasks()[0]).toMatchObject({ after: 5, lastDone: T });
    setTodoRepeat(copy.id, {}, "2026-11-09");
    expect(loadDailyTasks()[0]).not.toHaveProperty("lastDone");
  });

  it("can be typed", () => {
    expect(parseQuickAdd("Haircut every! 30 days", T)).toMatchObject({ text: "Haircut", repeat: { after: 30 } });
    expect(parseQuickAdd("Water plants 2 weeks after done", T)).toMatchObject({ text: "Water plants", repeat: { after: 14 } });
    expect(parseQuickAdd("Read 30 days of night", T)).toMatchObject({ text: "Read 30 days of night" });
    expect(parseQuickAdd("Check every! 900 days", T).repeat).toBeUndefined();
  });
});

describe("hiding a task until a day", () => {
  it("moves it out of sight without counting as postponed", () => {
    const heard = vi.fn();
    window.addEventListener(POSTPONED_EVENT, heard);
    saveTodos([task("Renew passport", { start: 600, due: "2026-11-12" })], T);
    expect(getDueTodos(T)).toHaveLength(1);
    hideTodoUntil("Renew passport", T, "2026-12-01");
    expect(loadTodos(T)).toEqual([]);
    const [t] = loadTodos("2026-12-01");
    expect(t).toMatchObject({ hideUntil: "2026-12-01", due: "2026-11-12" });
    expect(t).not.toHaveProperty("start");
    expect(t).not.toHaveProperty("postponed");
    expect(heard).not.toHaveBeenCalled();
    expect(getDueTodos(T)).toEqual([]); // quiet…
    expect(getDueTodos("2026-11-12")).toHaveLength(1); // …until the deadline itself
    window.removeEventListener(POSTPONED_EVENT, heard);
  });

  it("still asks why about one that has slid before", () => {
    const heard = vi.fn();
    window.addEventListener(POSTPONED_EVENT, heard);
    saveTodos([task("Tax", { postponed: 2, carriedFrom: "2026-11-05" })], T);
    hideTodoUntil("Tax", T, "2026-11-20");
    expect(loadTodos("2026-11-20")[0]).toMatchObject({ postponed: 3, askWhy: true });
    expect(heard).toHaveBeenCalledOnce();
    window.removeEventListener(POSTPONED_EVENT, heard);
  });

  it("refuses repeats, finished tasks and days not ahead, and a move or copy brings it back", () => {
    saveTodos([task("Daily", { dailyId: "d" }), task("Done", { completed: true }), task("Open")], T);
    for (const [id, day] of [["Daily", "2026-11-20"], ["Done", "2026-11-20"], ["Open", T], ["None", "2026-11-20"]]) expect(hideTodoUntil(id, T, day)).toBeNull();
    hideTodoUntil("Open", T, "2026-11-20");
    copyTodoToDate("Open", "2026-11-20", "2026-11-21");
    moveTodoToDate("Open", "2026-11-20", "2026-11-22");
    expect(Object.values(loadAllTodos()).flat().filter((t) => t.hideUntil)).toEqual([]);
  });
});

describe("travel time", () => {
  const gym = task("Gym", { start: 18 * 60, duration: 60, travel: 30 });

  it("reminds before it's time to leave", () => {
    expect(dueReminders([gym], 17 * 60 + 19, 10)).toEqual([]);
    expect(dueReminders([gym], 17 * 60 + 20, 10)).toHaveLength(1);
    expect(reminderBody(gym, 17 * 60 + 20)).toBe("Leave in 10 min · 6 PM–7 PM");
    expect(reminderBody(gym, 17 * 60 + 30)).toBe("Time to leave · 6 PM–7 PM");
    expect(reminderBody(gym, 18 * 60)).toBe("Starting now · 6 PM–7 PM");
  });

  it("isn't free time, for the timeline or the plan", () => {
    const gaps = dayLine([gym], { date: T, now: 16 * 60 }).filter((i) => i.kind === "gap");
    expect(gaps[0]).toMatchObject({ from: 16 * 60, to: 17 * 60 + 30 });
    expect(planDay([gym, task("Call")], { from: 17 * 60, to: 22 * 60, usual: false }).placed[0].start).toBe(19 * 60);
  });

  it("is kept by a repeat for its later days, and cleared by None", () => {
    const t = addTodo("Class", T, undefined, { start: 600 }, true, undefined, undefined, { travel: 20 })[0];
    expect(loadTodosWithDaily("2026-11-09")[0].travel).toBe(20);
    setTodoTravel(t.id, 45, T);
    expect(loadDailyTasks()[0].travel).toBe(45);
    scheduleTodo(t.id, { start: 660 }, T);
    expect(loadDailyTasks()[0]).toMatchObject({ start: 660, travel: 45 });
    setTodoTravel(t.id, undefined, T);
    expect(loadDailyTasks()[0]).not.toHaveProperty("travel");
  });
});
