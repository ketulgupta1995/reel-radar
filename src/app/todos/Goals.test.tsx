// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { requests, routeFetch } from "@/test/pages";
import { activeGoals, addGoal, loadGoals, logGoal, setGoalArchived, setGoalDone } from "@/lib/todos/plannerSettings";
import { act } from "@testing-library/react";
import { loadDailyTasks, loadTodos, saveDailyTasks, saveTodos, type Todo } from "@/lib/todos/todos";

import { Goals } from "./Goals";

const onOpenDay = vi.fn();
const onMessage = vi.fn();
const GoalsPage = () => <Goals onOpenDay={onOpenDay} onMessage={onMessage} />;

// Thursday 2026-03-05, in the week of Monday 2026-03-02.
const TODAY = "2026-03-05";
const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "2026-03-01T00:00:00.000Z", ...extra });
const option = (goal: string, item: string | RegExp) => {
  fireEvent.click(screen.getByLabelText(`Options for “${goal}”`));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
const card = (name: string) => within(screen.getByRole("heading", { name }).closest("li") as HTMLElement);

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  fetchMock = routeFetch();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 2, 5, 12));
});
afterEach(() => vi.useRealTimers());

describe("Goals in Plans", () => {
  it("starts empty, adds a goal, and pulls every month once", async () => {
    render(<GoalsPage />);
    expect(await screen.findByText(/No goals yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New goal" }));
    const d = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(d.getByRole("button", { name: "Something else" }));
    fireEvent.click(d.getByText("Next"));
    expect(d.getByRole("alert").textContent).toBe("Say what you want to have done");
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: "Run 10K" } });
    fireEvent.click(d.getByText("Next"));
    fireEvent.change(d.getByLabelText("Done by"), { target: { value: "2026-03-01" } });
    fireEvent.click(d.getByText("Next"));
    expect(d.getByRole("alert").textContent).toBe("The end is before the start");
    fireEvent.change(d.getByLabelText("Done by"), { target: { value: "2026-03-15" } });
    fireEvent.click(d.getByText("Next"));
    fireEvent.click(d.getByText("Add goal"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(loadGoals()[0]).toMatchObject({ name: "Run 10K", by: "2026-03-15", area: "other" });
    expect(screen.getByRole("heading", { name: "Run 10K" })).toBeTruthy();
    expect(screen.getByText("By Mar 15 · 10 days left")).toBeTruthy();
    expect(onMessage).toHaveBeenCalledWith("Added “Run 10K”");
    await waitFor(() => expect(requests(fetchMock, "/api/sync").length).toBeGreaterThan(0));
    expect(requests(fetchMock, "/api/sync")[0].url.searchParams.get("keys")).toContain("planner-settings");
  });

  it("says how close the date is, today or past", async () => {
    addGoal("Today goal", TODAY);
    addGoal("One day", "2026-03-06");
    addGoal("Past goal", "2026-03-03");
    render(<GoalsPage />);
    expect(await screen.findByText("By Mar 5 · today")).toBeTruthy();
    expect(screen.getByText("By Mar 6 · 1 day left")).toBeTruthy();
    expect(screen.getByText("By Mar 3 · 2 days past")).toBeTruthy();
  });

  it("shows progress, repeats and the next step", async () => {
    addGoal("Run");
    const goalId = loadGoals()[0].id;
    saveTodos([todo("Shoes", { goalId, completed: true, doneAt: new Date(2026, 2, 3, 12).getTime(), spent: 30 })], "2026-03-03");
    saveTodos([todo("Missed step", { goalId })], "2026-03-01");
    saveTodos([todo("Next step", { goalId })], "2026-03-09");
    saveDailyTasks([{ id: "d", text: "Jog", startDate: "2026-03-01", timesPerWeek: 3, goalId }]);
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    const c = card("Run");
    expect(c.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("33");
    expect(c.getByText("1 done · 1 this week · 2 still open · 30m focused · last Mar 3")).toBeTruthy();
    expect(c.getByText(/Jog/)).toBeTruthy();
    expect(c.getByText("3× a week")).toBeTruthy();
    fireEvent.click(c.getByRole("button", { name: /^Next: Next step/ }));
    expect(onOpenDay).toHaveBeenCalledWith("2026-03-09");
    fireEvent.click(c.getByLabelText("Move “Next step” to today"));
    await waitFor(() => expect(loadTodos(TODAY).map((t) => t.id)).toEqual(["Next step"]));
    expect(onMessage).toHaveBeenCalledWith("Moved “Next step” to today");
    await waitFor(() => expect(c.queryByLabelText("Move “Next step” to today")).toBeNull()); // it's today's now
    expect(c.queryByText(/No next step/)).toBeNull();
  });

  it("falls back to an overdue step as next, and asks for one when there's none", async () => {
    addGoal("Run");
    addGoal("Read");
    const [run] = loadGoals();
    saveTodos([todo("Missed step", { goalId: run.id })], "2026-03-01");
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    expect(card("Run").getByRole("button", { name: /^Next: Missed step/ })).toBeTruthy();
    expect(card("Read").getByText(/No next step planned/)).toBeTruthy();
    expect(card("Read").queryByRole("progressbar")).toBeNull();
  });

  it("adds steps with the shorthand: for today, another day, or repeating", async () => {
    addGoal("Run");
    const goalId = loadGoals()[0].id;
    render(<GoalsPage />);
    const box = await screen.findByLabelText("Add a step to “Run”");
    fireEvent.submit(box); // nothing typed yet
    fireEvent.change(box, { target: { value: "Stretch 6pm 45m !high" } });
    fireEvent.submit(box);
    await waitFor(() => expect(loadTodos(TODAY)).toHaveLength(1));
    expect(loadTodos(TODAY)[0]).toMatchObject({ text: "Stretch", goalId, start: 18 * 60, duration: 45, priority: "high" });
    await screen.findByText("0 done · 0 this week · 1 still open");
    expect((box as HTMLInputElement).value).toBe("");

    fireEvent.change(box, { target: { value: "Race 15 mar by 20 mar" } });
    fireEvent.submit(box);
    await waitFor(() => expect(loadTodos("2026-03-15")).toHaveLength(1));
    expect(loadTodos("2026-03-15")[0]).toMatchObject({ text: "Race", goalId, due: "2026-03-20" });

    fireEvent.change(box, { target: { value: "Jog 3x week" } });
    fireEvent.submit(box);
    await waitFor(() => expect(loadDailyTasks()).toHaveLength(1));
    expect(loadDailyTasks()[0]).toMatchObject({ text: "Jog", goalId, timesPerWeek: 3 });
  });

  it("edits a goal's name and date", async () => {
    addGoal("Run", "2026-03-15");
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    option("Run", "Edit goal");
    const d = within(screen.getByRole("dialog", { name: "Edit goal" }));
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: "" } });
    fireEvent.click(d.getByText("Save goal"));
    expect(d.getByRole("alert").textContent).toBe("Give the goal a name");
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: "Run far" } });
    fireEvent.change(d.getByLabelText("Done by"), { target: { value: "" } });
    fireEvent.click(d.getByText("Save goal"));
    expect(loadGoals()[0]).toMatchObject({ name: "Run far" });
    expect(loadGoals()[0].by).toBeUndefined();
    expect(screen.getByRole("heading", { name: "Run far" })).toBeTruthy();
  });

  it("marks a goal achieved, and reopens it", async () => {
    addGoal("Run");
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    option("Run", "Mark done");
    expect(loadGoals()[0].doneAt).toBeTypeOf("number");
    expect(screen.queryByText("✓ Run")).toBeNull(); // folded away
    fireEvent.click(screen.getByText("Achieved · 1 ▾"));
    expect(screen.getByText("✓ Run")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Reopen “Run”"));
    expect(loadGoals()[0].doneAt).toBeUndefined();
    expect(screen.queryByText(/^Achieved/)).toBeNull();
  });

  it("asks once more before deleting, and leaves the tasks", async () => {
    addGoal("Run");
    const goalId = loadGoals()[0].id;
    saveTodos([todo("Shoes", { goalId })], TODAY);
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    option("Run", "Delete goal…");
    expect(loadGoals()).toHaveLength(1);
    fireEvent.click(screen.getByRole("menuitem", { name: /Really delete/ }));
    expect(loadGoals()).toEqual([]);
    expect(loadTodos(TODAY)[0].text).toBe("Shoes");
    expect(screen.queryByRole("heading", { name: "Run" })).toBeNull();
  });

  it("still invites a new goal when only achieved ones remain", async () => {
    addGoal("Run");
    setGoalDone(loadGoals()[0].id, true);
    render(<GoalsPage />);
    expect(await screen.findByText(/No goals yet/)).toBeTruthy();
    expect(screen.getByText("Achieved · 1 ▾")).toBeTruthy();
  });

  it("colours a tile by the tag its steps use most, and outlines one with no next step", async () => {
    addGoal("Run");
    addGoal("Read");
    const [run] = loadGoals();
    saveTodos([todo("Shoes", { goalId: run.id, tag: "health" }), todo("Plan", { goalId: run.id, tag: "health" }), todo("Call", { goalId: run.id, tag: "work" })], TODAY);
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    expect(screen.getByRole("listitem", { name: "Run" }).getAttribute("style")).toContain("background");
    expect(card("Run").getByText("Health")).toBeTruthy();
    expect(screen.getByRole("listitem", { name: "Read" }).className).toContain("ring-bf-late");
  });
});

describe("arranging goals", () => {
  it("puts goals in order by dragging or with the arrow keys, and new goals go last", async () => {
    vi.stubGlobal("scrollBy", vi.fn());
    addGoal("Alpha");
    addGoal("Beta");
    addGoal("Gamma");
    setGoalDone(loadGoals()[0].id, false);
    render(<GoalsPage />);
    fireEvent.click(await screen.findByText("Arrange goals"));
    const box = within(screen.getByRole("region", { name: "Arrange goals" }));
    expect(screen.queryByRole("heading", { name: "Alpha" })).toBeNull(); // the tiles step aside
    const names = () => loadGoals().map((g) => g.name);
    box.getAllByRole("listitem").forEach((li, i) => {
      li.getBoundingClientRect = () => ({ top: i * 50, height: 50, bottom: i * 50 + 50 }) as DOMRect;
    });
    act(() => void box.getByLabelText("Drag to reorder Gamma").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 120 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 10 })));
    expect(screen.getByTestId("drop-line")).toBeTruthy();
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(names()).toEqual(["Gamma", "Alpha", "Beta"]);
    fireEvent.keyDown(box.getByLabelText("Drag to reorder Beta"), { key: "ArrowUp" });
    expect(names()).toEqual(["Gamma", "Beta", "Alpha"]);
    fireEvent.keyDown(box.getByLabelText("Drag to reorder Beta"), { key: "Enter" }); // not an arrow
    // Dragged past the last row, it goes to the end; a cancelled drag changes nothing.
    act(() => void box.getByLabelText("Drag to reorder Gamma").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 20 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 900 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(names()).toEqual(["Beta", "Alpha", "Gamma"]);
    act(() => void box.getByLabelText("Drag to reorder Gamma").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 120 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 10 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointercancel")));
    expect(names()).toEqual(["Beta", "Alpha", "Gamma"]);
    fireEvent.click(box.getByText("Done"));
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Beta", "Alpha", "Gamma"]);
    addGoal("Delta");
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Beta", "Alpha", "Gamma", "Delta"]));
  });

  it("offers arranging only with two or more goals", async () => {
    addGoal("Only");
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Only" });
    expect(screen.queryByText("Arrange goals")).toBeNull();
  });
});

describe("archiving goals", () => {
  it("archives a goal from its ⋯ menu, keeps it under Archived, and brings it back", async () => {
    addGoal("Run");
    addGoal("Read");
    const [run] = loadGoals();
    saveTodos([todo("Shoes", { goalId: run.id })], TODAY);
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    option("Run", "Archive goal");
    expect(loadGoals()[0].archivedAt).toEqual(expect.any(Number));
    expect(onMessage).toHaveBeenCalledWith("Archived “Run”");
    expect(activeGoals().map((g) => g.name)).toEqual(["Read"]);
    expect(loadTodos(TODAY)[0].goalId).toBe(run.id); // its tasks keep the link
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Run" })).toBeNull());
    expect(screen.queryByText("Arrange goals")).toBeNull(); // one active goal left
    fireEvent.click(screen.getByText("Archived · 1 ▾"));
    fireEvent.click(screen.getByLabelText("Unarchive “Run”"));
    expect(loadGoals()[0].archivedAt).toBeUndefined();
    expect(await screen.findByRole("heading", { name: "Run" })).toBeTruthy();
    expect(screen.queryByText(/^Archived ·/)).toBeNull();
  });

  it("shows an achieved goal that's also archived only under Archived, open when asked", async () => {
    addGoal("Run");
    setGoalDone(loadGoals()[0].id, true);
    setGoalArchived(loadGoals()[0].id, true);
    render(<Goals onOpenDay={onOpenDay} onMessage={onMessage} initialArchived />);
    expect(await screen.findByText("✓ Run")).toBeTruthy();
    expect(screen.getByText("Archived · 1 ▴")).toBeTruthy();
    expect(screen.queryByText(/^Achieved/)).toBeNull();
  });

  it("closes the menu with ⋯ and forgets a half-made delete", async () => {
    addGoal("Run");
    render(<GoalsPage />);
    await screen.findByRole("heading", { name: "Run" });
    option("Run", "Delete goal…");
    fireEvent.click(screen.getByLabelText("Options for “Run”"));
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByLabelText("Options for “Run”"));
    expect(screen.getByRole("menuitem", { name: "Delete goal…" })).toBeTruthy();
  });
});

describe("goals with a plan", () => {
  const next = () => fireEvent.click(screen.getByText("Next"));
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("makes a year goal from an example, with a first stage and a first step", async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 12)); // from December on, goals are for the next year
    render(<GoalsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Reading" }));
    fireEvent.click(screen.getByRole("button", { name: "Read 12 books" }));
    type("Target", "");
    next();
    expect(screen.getByRole("alert").textContent).toBe("Give a number to aim for");
    type("Target", "12");
    next();
    expect((screen.getByLabelText("Starts") as HTMLInputElement).value).toBe("2027-01-01");
    expect((screen.getByLabelText("Done by") as HTMLInputElement).value).toBe("2027-12-31");
    type("Why it matters", "So that I scroll less");
    type("By the end of the quarter", "3 books read");
    fireEvent.click(screen.getByText("Back"));
    next();
    next();
    type("First step", "Choose the first book");
    fireEvent.click(screen.getByText("Add goal"));
    await waitFor(() => expect(loadTodos("2027-01-01")).toHaveLength(1));
    const [g] = loadGoals();
    expect(g).toMatchObject({ area: "reading", kind: "number", target: 12, unit: "books", why: "So that I scroll less", startOn: "2027-01-01", stages: [{ text: "3 books read", by: "2027-03-31" }] });
    expect(loadTodos("2027-01-01")[0]).toMatchObject({ text: "Choose the first book", goalId: g.id });
    expect(await screen.findByText("Starts later")).toBeTruthy();
    expect(screen.getByText("1 start later")).toBeTruthy();
    expect(card("Read 12 books").queryByText(/No next step/)).toBeNull();
    expect(screen.queryByLabelText("Amount to add for “Read 12 books”")).toBeNull(); // not before it starts
  });

  it("adds amounts to a number goal, undoes one, and offers Mark done once it's reached", async () => {
    addGoal("Books", "2026-12-31", { kind: "number", target: 2, unit: "books", startOn: "2026-03-01" });
    render(<GoalsPage />);
    await screen.findByText("0 of 2 books");
    const add = (n: string) => {
      type("Amount to add for “Books”", n);
      fireEvent.submit(screen.getByLabelText("Amount to add for “Books”"));
    };
    add("x");
    expect(loadGoals()[0].entries).toBeUndefined();
    add("1");
    expect(await screen.findByText("1 of 2 books")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Undo the last amount on “Books”"));
    expect(await screen.findByText("0 of 2 books")).toBeTruthy();
    add("2");
    fireEvent.click(await screen.findByText("You made it. Mark done"));
    expect(loadGoals()[0].doneAt).toEqual(expect.any(Number));
  });

  it("ticks a habit for today and back", async () => {
    addGoal("Study", undefined, { kind: "habit", target: 3 });
    render(<GoalsPage />);
    fireEvent.click(await screen.findByText("Did it today"));
    expect(await screen.findByText("1 of 3 days this week")).toBeTruthy();
    fireEvent.click(screen.getByText("✓ Done today"));
    expect(await screen.findByText("0 of 3 days this week")).toBeTruthy();
  });

  it("shows the stages of a project, what's ahead, and what's late; ticks and reopens one", async () => {
    addGoal("Trip", undefined, { area: "travel", kind: "project", stages: [{ id: "a", text: "Choose", by: "2026-03-01" }, { id: "b", text: "Book", by: "2026-03-20" }] });
    addGoal("Fit", undefined, { area: "health", kind: "project" });
    render(<GoalsPage />);
    const ahead = within(await screen.findByRole("region", { name: "Stages ahead" }));
    expect(ahead.getByText("By Mar 31")).toBeTruthy();
    expect(ahead.getByText("Trip · was due Mar 1")).toBeTruthy();
    expect(card("Trip").getByText("Behind")).toBeTruthy();
    fireEvent.click(ahead.getByLabelText("Finish stage “Choose”"));
    expect(await card("Trip").findByText("1 of 2 stages")).toBeTruthy();
    fireEvent.click(card("Trip").getByLabelText("Finish stage “Book”"));
    expect(await card("Trip").findByText("2 of 2 stages")).toBeTruthy();
    fireEvent.click(card("Trip").getByLabelText("Reopen the last stage of “Trip”"));
    expect(await card("Trip").findByText("1 of 2 stages")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Health" }));
    expect(screen.queryByRole("heading", { name: "Trip" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Fit" })).toBeTruthy();
  });

  it("edits a plan: type, source and stages, keeping what was logged", async () => {
    addGoal("Weight", undefined, { kind: "level", target: 72, from: 80, unit: "kg", stages: [{ id: "a", text: "Under 78" }] });
    logGoal(loadGoals()[0].id, TODAY, 79);
    render(<GoalsPage />);
    await screen.findByText("Now 79 kg · aim 72 kg");
    option("Weight", "Edit goal");
    type("Starts at", "82");
    type("Stage", "Under 77");
    type("Date for “Under 77”", "2026-04-01");
    type("New stage", "Under 75");
    fireEvent.keyDown(screen.getByLabelText("New stage"), { key: "Enter" });
    type("New stage", "Oops");
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByLabelText("Remove “Oops”"));
    fireEvent.click(screen.getByText("Save goal"));
    expect(loadGoals()[0]).toMatchObject({ from: 82, entries: [{ n: 79 }], stages: [{ text: "Under 77", by: "2026-04-01" }, { text: "Under 75" }] });
    option("Weight", "Edit goal");
    type("Counted from", "weight");
    fireEvent.click(screen.getByText("Save goal"));
    expect(loadGoals()[0].source).toBe("weight");
    option("Weight", "Edit goal");
    fireEvent.click(screen.getByRole("button", { name: /^Stay under/ }));
    type("Every", "month");
    type("Unit", "₹");
    fireEvent.click(screen.getByText("Save goal"));
    expect(loadGoals()[0]).toMatchObject({ kind: "limit", per: "month", unit: "₹" });
    expect(loadGoals()[0].source).toBeUndefined();
  });
});
