// @vitest-environment jsdom
// What Today offers for goals: a step in the day's free time, the rest behind +n, and the heads-up lines.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { LINKS_EVENT } from "@/lib/todos/goalLinks";
import { saveChecks } from "@/lib/todos/push";
import { addGoal, loadGoals } from "@/lib/todos/plannerSettings";
import { loadTodos, saveTodos } from "@/lib/todos/todos";
import { T, at, flashed, line, open, showHours, todo } from "@/test/planner";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(14, 10);
  routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/todos");
});

const goal = (name: string, step: string, extra = {}) => addGoal(name, "2026-12-31", { kind: "number", target: 12, unit: "books", startOn: "2026-08-01", work: [{ id: step, text: step, minutes: 30, times: 3 }], ...extra });
const offer = (name: string) => screen.queryByRole("region", { name: `Offer: ${name}` });

describe("the goal line", () => {
  it("offers the goal furthest behind, adds it, and leaves the rest as one small line", async () => {
    goal("Books", "Read");
    goal("Songs", "Practise", { entries: [{ id: "e", date: "2026-08-02", n: 3 }] });
    goal("Posts", "Write", { entries: [{ id: "e", date: "2026-08-02", n: 5 }] });
    open();
    expect(await screen.findByRole("region", { name: "Offer: Books" })).toBeTruthy();
    expect(offer("Songs")).toBeNull();
    fireEvent.click(screen.getByLabelText("Add “Read”"));
    expect(loadTodos(T)).toMatchObject([{ text: "Read", start: 855, duration: 30, goalStep: "Read" }]);
    expect(offer("Songs")).toBeNull();
    const rest = await line().findByText("2 more goals need time");
    fireEvent.click(rest);
    expect(offer("Songs")).toBeTruthy();
    expect(offer("Posts")).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    expect(loadTodos(T)).toEqual([]);
    expect(await screen.findByRole("region", { name: "Offer: Books" })).toBeTruthy();
  });

  it("opens to all of them, each at its own time, and adds them at once", async () => {
    goal("Books", "Read");
    goal("Songs", "Practise");
    saveTodos([todo("Call", { start: 885, duration: 60 })], T);
    open();
    fireEvent.click(await screen.findByLabelText("1 more goal needs time"));
    fireEvent.click(screen.getByText("Add all 2"));
    expect(await flashed("Added 2 steps")).toBeTruthy();
    expect(loadTodos(T).filter((t) => t.goalId).map((t) => t.start)).toEqual([855, 945]);
  });

  it("stays away for the day with Not today", async () => {
    goal("Books", "Read");
    const first = open();
    fireEvent.click(await screen.findByText("Not today"));
    expect(offer("Books")).toBeNull();
    first.unmount();
    open();
    await screen.findByRole("list", { name: "Timeline" });
    expect(offer("Books")).toBeNull();
  });

  it("waits while the planner asks something, and until the task under way is over", async () => {
    goal("Books", "Read");
    saveTodos([todo("Report", { start: 840, duration: 60 }), todo("Mail", { start: 720, duration: 30 })], T);
    open();
    expect(await screen.findByRole("region", { name: "The planner asks" })).toBeTruthy();
    expect(offer("Books")).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "The planner asks" })).getByLabelText("Not now"));
    fireEvent.click(await screen.findByLabelText("Add “Read”"));
    expect(loadTodos(T).find((t) => t.text === "Read")!.start).toBe(900);
  });

  it("is a dashed block in the hours", async () => {
    goal("Books", "Read");
    open();
    await screen.findByRole("region", { name: "Offer: Books" });
    await showHours();
    fireEvent.click(await screen.findByLabelText("Add “Read” at 2:15 PM"));
    expect(loadTodos(T)).toMatchObject([{ text: "Read", start: 855 }]);
  });
});

describe("heads-up", () => {
  it("says how far behind, or that the day has no room", async () => {
    goal("Books", "Read");
    const first = open();
    expect(await screen.findByRole("button", { name: /^Goal: Books, 8 books behind/ })).toBeTruthy();
    first.unmount();
    saveTodos([todo("Trip", { start: 850, duration: 590 })], T);
    open();
    expect(await screen.findByRole("button", { name: "Goal: Books, no room today" })).toBeTruthy();
    expect(offer("Books")).toBeNull();
  });
});

it("ticks a stage with its task, and Undo opens it again", async () => {
  addGoal("Trip", undefined, { kind: "project", stages: [{ id: "s", text: "Book it" }] });
  const g = loadGoals()[0];
  saveTodos([todo("Book it", { goalId: g.id, goalStep: "s", completed: true, doneAt: Date.now() })], T);
  open();
  await flashed("Stage done: Book it");
  expect(loadGoals()[0].stages![0].doneAt).toBeTruthy();
  fireEvent.click(screen.getByText("Undo"));
  expect(loadGoals()[0].stages![0].doneAt).toBeUndefined();
  act(() => void window.dispatchEvent(new Event(LINKS_EVENT)));
  expect(loadGoals()[0].stages![0].doneAt).toBeUndefined();
});

describe("the week, from Monday to Wednesday", () => {
  const monday = () => vi.setSystemTime(new Date(2026, 10, 9, 14, 10));
  it("is offered once, opens its window, and Undo takes the steps back", async () => {
    monday();
    goal("Books", "Read");
    open();
    const strip = within(await screen.findByRole("region", { name: "The planner asks" }));
    fireEvent.click(strip.getByText("Show me"));
    const d = within(await screen.findByRole("dialog", { name: "This week, from your goals" }));
    fireEvent.click(await d.findByText(/^Add 6 to my week/));
    expect(await flashed("Added 6 steps to your week")).toBeTruthy();
    expect(loadTodos("2026-11-09").length).toBe(1);
    fireEvent.click(screen.getByText("Undo"));
    expect(loadTodos("2026-11-09")).toEqual([]);
    expect(screen.queryByText("Show me")).toBeNull();
  });
  it("can be put off for the week", async () => {
    monday();
    goal("Books", "Read");
    open();
    fireEvent.click(within(await screen.findByRole("region", { name: "The planner asks" })).getByLabelText("Not now"));
    expect(screen.queryByText("Show me")).toBeNull();
    expect(await screen.findByRole("region", { name: "Offer: Books" })).toBeTruthy();
  });
});

it("a plan for the day takes goals in, and lists the ones without room", async () => {
  at(9, 40);
  goal("Books", "Read");
  goal("Songs", "Practise", { work: [{ id: "p", text: "Practise", minutes: 700, times: 1 }] });
  saveTodos([todo("Bill")], T);
  saveChecks({ morning: 420, night: 1290 } as Parameters<typeof saveChecks>[0]);
  open();
  expect(await screen.findByText("Shall we fit your tasks and 2 goals into the day?")).toBeTruthy();
  fireEvent.click(screen.getByText("Plan my day"));
  const d = within(await screen.findByRole("dialog", { name: "Plan the day" }));
  expect(await d.findByText(/No room today for your goals' Practise/)).toBeTruthy();
  fireEvent.click(d.getByText("Apply"));
  await waitFor(() => expect(loadTodos(T).map((t) => t.text)).toEqual(["Bill", "Read"]));
  expect(loadTodos(T)[1].goalStep).toBe("Read");
});
