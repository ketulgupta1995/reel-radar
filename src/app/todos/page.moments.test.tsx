// @vitest-environment jsdom
// When the planner asks: the strip at now, planning and re-planning, the end of the day, and why a task moved.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { addGoal, loadGoals } from "@/lib/todos/plannerSettings";
import { loadBin, loadTodos, moveTodoToDate, saveTodos } from "@/lib/todos/todos";
import { saveChecks } from "@/lib/todos/push";
import { T, Y, todo, at, open, heading } from "@/test/planner";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/todos");
});

const TOMORROW = "2026-11-09";
const strip = async () => within(await screen.findByRole("region", { name: "The planner asks" }));
const noStrip = () => expect(screen.queryByRole("region", { name: "The planner asks" })).toBeNull();
const dialog = async (name: string) => within(await screen.findByRole("dialog", { name }));

describe("the strip at now", () => {
  it("offers a plan in the morning, places the tasks, and stays away once put off", async () => {
    saveTodos([todo("Bill"), todo("Cake", { duration: 30 })], T);
    open();
    fireEvent.click((await strip()).getByText("Plan my day"));
    const d = await dialog("Plan the day");
    fireEvent.click(await d.findByText("Apply"));
    expect(loadTodos(T).map((t) => t.start)).toEqual([585, 645]);
    noStrip();
  });

  it("goes for the day with Not now, and never shows when checks are off", async () => {
    saveTodos([todo("Bill")], T);
    const first = open();
    fireEvent.click((await strip()).getByLabelText("Not now"));
    noStrip();
    first.unmount();
    localStorage.removeItem("reel-radar-planner-moments-hidden");
    saveChecks(null);
    open();
    await heading("Today");
    noStrip();
  });

  it("asks about a block that ended: more time, or done", async () => {
    saveTodos([todo("Call", { start: 540, duration: 30 })], T);
    open();
    const s = await strip();
    expect(s.getByText("“Call” ended at 9:30 AM. Did you finish?")).toBeTruthy();
    fireEvent.click(s.getByText("+15 min"));
    expect(loadTodos(T)[0]).toMatchObject({ start: 540, duration: 55 });
    noStrip();
    act(() => at(10, 0));
  });

  it("ticks it with Done, and offers a repeat nothing else", async () => {
    saveTodos([todo("Gym", { start: 540, duration: 30, dailyId: "d" })], T);
    open();
    const s = await strip();
    expect(s.queryByText("+15 min")).toBeNull();
    fireEvent.click(s.getByText("Done"));
    expect(loadTodos(T)[0].completed).toBe(true);
  });
});

describe("re-planning", () => {
  it("places missed blocks again and keeps the reason; what doesn't fit goes to the next day", async () => {
    at(20, 0);
    saveTodos([todo("Call", { start: 540, duration: 30, priority: "high" }), todo("Mail", { start: 600, duration: 60 }), todo("Paint", { duration: 300 })], T);
    open();
    fireEvent.click((await strip()).getByText("Re-plan"));
    const d = await dialog("Plan the day");
    expect(await d.findByText("2 blocks weren't done. What got in the way?")).toBeTruthy();
    fireEvent.click(d.getByLabelText("Move “Paint” to the next day"));
    expect(loadTodos(TOMORROW).map((t) => t.text)).toEqual(["Paint"]);
    fireEvent.click(d.getByRole("button", { name: "Got distracted" }));
    expect(d.getByText(/use Focus/)).toBeTruthy();
    fireEvent.click(d.getByText("Apply"));
    expect(loadTodos(T).map((t) => [t.text, t.start, t.whys?.[0].why])).toEqual([["Call", 1200, "distracted"], ["Mail", 1230, "distracted"]]);
    // The task that moved is asked about once this window is gone.
    expect(await screen.findByRole("dialog", { name: "Why did this move?" })).toBeTruthy();
  });

  it("offers goals' next steps, and a go at a habit", async () => {
    addGoal("Piano", undefined, { kind: "habit", target: 5 });
    addGoal("Trip");
    saveTodos([todo("Book hotel", { goalId: loadGoals()[1].id })], TOMORROW);
    saveTodos([todo("Bill")], T);
    open();
    fireEvent.click((await strip()).getByText("Plan my day"));
    const d = await dialog("Plan the day");
    fireEvent.click(await d.findByLabelText("Add “Book hotel” to this day"));
    await waitFor(() => expect(d.queryByText("A step for your goals:")).toBeNull());
    // The habit is short of days this week, so a go at it is already in the plan; it's a task only once applied.
    expect(await d.findByLabelText("Leave “Piano” out")).toBeTruthy();
    expect(loadTodos(T).map((t) => t.text).sort()).toEqual(["Bill", "Book hotel"]);
    fireEvent.click(d.getByText("Apply"));
    expect(loadTodos(T).map((t) => t.text).sort()).toEqual(["Bill", "Book hotel", "Piano"]);
    expect(loadTodos(T).find((t) => t.text === "Piano")).toMatchObject({ goalId: loadGoals()[0].id, start: expect.any(Number) });
  });
});

describe("the end of the day", () => {
  it("gives each task a place, then goes to tomorrow and asks why they moved", async () => {
    at(21, 40);
    saveTodos([todo("Bill"), todo("Cake"), todo("Junk"), todo("Sock"), todo("Run", { dailyId: "d" })], T);
    open();
    fireEvent.click((await strip()).getByText("Sort them out"));
    const d = await dialog("End of the day");
    const row = (name: string) => within(d.getByRole("listitem", { name }));
    fireEvent.click(row("Bill").getByText("Tomorrow"));
    fireEvent.click(row("Cake").getByText("Pick day"));
    fireEvent.change(d.getByLabelText("Pick a day for “Cake”"), { target: { value: "2026-11-12" } });
    fireEvent.click(row("Junk").getByText("Drop"));
    fireEvent.click(row("Sock").getByText("It's done"));
    expect(d.getByText("Nothing left over")).toBeTruthy();
    expect(loadBin().map((b) => b.todo.text)).toEqual(["Junk"]);
    expect(screen.queryByRole("dialog", { name: "Why did this move?" })).toBeNull();
    fireEvent.click(d.getByText("Plan Nov 9"));
    const why = await dialog("Why did this move?");
    expect(why.getByText("Why did these 2 move?")).toBeTruthy();
    fireEvent.change(why.getByLabelText("Same reason for all"), { target: { value: "time" } });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(loadTodos(TOMORROW)[0]).toMatchObject({ postponed: 1, whys: [{ at: T, why: "time" }] });
    expect(loadTodos(TOMORROW)[0].askWhy).toBeUndefined();
    expect(await heading("Tomorrow")).toBeTruthy();
  });
});

describe("why a task moved", () => {
  const push = (postponed: number) => {
    saveTodos([todo("Tax", { postponed, whys: postponed ? [{ at: Y, why: "boring" }] : undefined })], T);
    open();
    return heading("Today").then(() => act(() => void moveTodoToDate("Tax", T, TOMORROW)));
  };

  it("can be put back, or answered later from the strip", async () => {
    await push(0);
    fireEvent.click((await dialog("Why did this move?")).getByLabelText("Put “Tax” back"));
    expect(loadTodos(T)[0].postponed).toBe(0);
    expect(loadTodos(TOMORROW)).toEqual([]);
    act(() => void moveTodoToDate("Tax", T, TOMORROW));
    fireEvent.click((await dialog("Why did this move?")).getByLabelText("Answer later"));
    fireEvent.click((await strip()).getByText("Say why"));
    fireEvent.click((await dialog("Why did this move?")).getByText("Not urgent"));
    expect(loadTodos(TOMORROW)[0].whys).toEqual([{ at: T, why: "later" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers a smaller first piece the third time, for a task that's too big", async () => {
    await push(2);
    const d = await dialog("Why did this move?");
    expect(d.getByText(/moved 3× · before: boring/)).toBeTruthy();
    fireEvent.click(d.getByText("Too big"));
    const fix = await dialog("Fix a task that keeps moving");
    fireEvent.change(fix.getByLabelText("The first piece"), { target: { value: "Find the form" } });
    fireEvent.click(fix.getByText("Add step"));
    expect(loadTodos(TOMORROW)[0].subtasks).toMatchObject([{ text: "Find the form" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gives a boring one 10 minutes at a time", async () => {
    await push(2);
    fireEvent.click((await dialog("Why did this move?")).getByText("Boring"));
    const fix = await dialog("Fix a task that keeps moving");
    fireEvent.change(fix.getByLabelText("Start time"), { target: { value: "10:00" } });
    fireEvent.click(fix.getByText("Set time"));
    expect(loadTodos(TOMORROW)[0]).toMatchObject({ start: 600, duration: 10 });
  });

  it("can drop it there", async () => {
    await push(4);
    fireEvent.click((await dialog("Why did this move?")).getByText("Not urgent"));
    fireEvent.click((await dialog("Fix a task that keeps moving")).getByText("Drop it"));
    expect(loadTodos(TOMORROW)).toEqual([]);
    expect(loadBin()).toHaveLength(1);
  });
});

describe("a tapped notification", () => {
  it("opens its window from the address, and clears it", async () => {
    window.history.replaceState(null, "", "/todos?do=night");
    saveTodos([todo("Bill")], T);
    open();
    const d = await dialog("End of the day");
    expect(window.location.search).toBe("");
    fireEvent.click(d.getByText("Close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a change made by a notification's button in a planner that's open", async () => {
    const worker = new EventTarget();
    vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator), { serviceWorker: worker }));
    saveTodos([todo("Bill")], T);
    open();
    await screen.findAllByText("Bill");
    const item = { date: T, pos: 0, updatedAt: Date.now() + 1000, todo: { ...todo("Bill"), id: "x", text: "Paid from the phone" } };
    routeFetch({ "/api/sync": { docs: { [`planner-${T.slice(0, 7)}`]: { etag: '"n"', data: { items: [item] } } } } });
    act(() => void worker.dispatchEvent(new MessageEvent("message", { data: { plannerChanged: true } })));
    expect((await screen.findAllByText("Paid from the phone")).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("tells a planner that's already open", async () => {
    const worker = new EventTarget();
    vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator), { serviceWorker: worker }));
    window.history.replaceState(null, "", "/todos?do=replan");
    open();
    fireEvent.click(await (await dialog("Plan the day")).findByText("Cancel"));
    const tell = (plannerDo: string) => act(() => void worker.dispatchEvent(new MessageEvent("message", { data: { plannerDo } })));
    tell("nonsense");
    expect(screen.queryByRole("dialog")).toBeNull();
    tell("plan");
    expect(await screen.findByRole("dialog", { name: "Plan the day" })).toBeTruthy();
    tell("ended");
    expect(screen.queryByRole("dialog")).toBeNull();
    vi.unstubAllGlobals();
  });
});
