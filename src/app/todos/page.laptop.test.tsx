// @vitest-environment jsdom
// A laptop's task details (in the timeline, or the large window) and its New task window.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { loadBin, loadDailyTasks, loadTodos, saveTodos } from "@/lib/todos/todos";
import { activeLists, addList, loadItems } from "@/lib/todos/lists";
import { addGoal, loadGoals } from "@/lib/todos/plannerSettings";
import { routeFetch } from "@/test/pages";
import { T, at, flashed, line, open, tasks, todo } from "@/test/planner";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  fetchMock = routeFetch({ "/api/media/*": { ok: true } });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.stubGlobal("matchMedia", undefined);
});

const inline = () => screen.queryByRole("region", { name: "Task details" });
const dialog = (name = "Task details") => screen.queryByRole("dialog", { name });
const openTask = async (name: string) => fireEvent.click(await screen.findByLabelText(`Open “${name}”`));

describe("task details on a laptop", () => {
  it("opens a task with a time in its place on the timeline, and closes it by ✕, Esc, or its card", async () => {
    saveTodos([todo("Report", { start: 570, duration: 60 }), todo("Call", { start: 720, duration: 30 })], T);
    open();
    await openTask("Call");
    expect(line().getByRole("region", { name: "Task details" })).toBeTruthy();
    expect(dialog()).toBeNull();
    expect(screen.queryByLabelText("Open “Call”")).toBeNull(); // it stands where the block was
    fireEvent.click(within(inline()!).getByLabelText("Close"));
    expect(inline()).toBeNull();
    await openTask("Call");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(inline()).toBeNull();
    // The block under way keeps its card, with the details under it; opening it again folds them.
    await openTask("Report");
    expect(within(inline()!).getByDisplayValue("Report")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Under way" })).toBeTruthy();
    await openTask("Report");
    expect(inline()).toBeNull();
  });

  it("keeps the goal, list and move fields behind a button there, and finishes the task", async () => {
    saveTodos([todo("Call", { start: 720, duration: 30 })], T);
    open();
    await openTask("Call");
    const d = within(inline()!);
    expect(d.queryByLabelText("Goal")).toBeNull();
    fireEvent.click(d.getByText("Goal, list, move"));
    expect(d.getByLabelText("Goal")).toBeTruthy();
    expect(d.getByLabelText("Day to move or copy to")).toBeTruthy();
    fireEvent.click(d.getByText("Finish task"));
    expect(inline()).toBeNull();
    expect(loadTodos(T)[0].completed).toBe(true);
    await openTask("Call"); // a finished one opens in its place too
    fireEvent.click(within(inline()!).getByText("Mark not done"));
    expect(loadTodos(T)[0].completed).toBe(false);
  });

  it("moves to the large window when its time is cleared", async () => {
    saveTodos([todo("Call", { start: 720, duration: 30 })], T);
    open();
    await openTask("Call");
    fireEvent.click(within(inline()!).getByLabelText(/^Starts/));
    fireEvent.keyDown(document.body, { key: "Escape" }); // only the clock closes
    expect(inline()).toBeTruthy();
    fireEvent.click(within(inline()!).getByLabelText(/^Starts/));
    fireEvent.click(screen.getByText("Clear"));
    expect(inline()).toBeNull();
    expect(dialog()).toBeTruthy();
    expect(loadTodos(T)[0].start).toBeUndefined();
  });

  it("opens an Any time task in the large window, keeps the keyboard in it, and stays there when it gets a time", async () => {
    saveTodos([todo("Milk"), todo("Call", { start: 720, duration: 30 })], T);
    open();
    const row = await tasks().findByLabelText("Open “Milk”");
    row.focus();
    fireEvent.click(row);
    const d = dialog()!;
    expect(d.contains(document.activeElement)).toBe(true);
    const stops = d.querySelectorAll<HTMLElement>("input, button:not([tabindex])");
    const last = within(d).getByText("Finish task");
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(stops[0]); // round to the title
    fireEvent.keyDown(stops[0], { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.click(within(d).getByLabelText(/^Starts/));
    fireEvent.click(within(d).getByText("Done"));
    expect(loadTodos(T).find((t) => t.id === "Milk")!.start).toBe(540);
    expect(dialog()).toBeTruthy();
    expect(inline()).toBeNull();
    fireEvent.click(within(dialog()!).getByText("Delete"));
    expect(dialog()).toBeNull();
    expect(loadBin()).toHaveLength(1);
  });

  it("finishes a deadline planned on another day, and starts focus", async () => {
    saveTodos([todo("Tax", { due: "2026-11-09" })], "2026-11-09");
    saveTodos([todo("Milk")], T);
    open();
    fireEvent.click(await screen.findByLabelText(/^Deadline: Tax/));
    fireEvent.click(within(screen.getByRole("group", { name: "Tax: deadline" })).getByText("Open"));
    fireEvent.click(within(dialog()!).getByText("Finish task"));
    expect(loadTodos("2026-11-09")[0].completed).toBe(true);
    await openTask("Milk");
    fireEvent.click(within(dialog()!).getByText("▶ Start focus"));
    expect(dialog("Focus")).toBeTruthy();
  });
});

describe("the New task window", () => {
  const show = async () => {
    open();
    fireEvent.click(await within(screen.getByRole("banner")).findByRole("button", { name: "New task" }));
    return within(dialog("New task")!);
  };

  it("adds a task with every field, its steps, a list copy and a goal", async () => {
    addGoal("Fit");
    addList("Shop", "🛒");
    const d = await show();
    expect((d.getByText("Add task") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "Cake" } });
    fireEvent.change(d.getByLabelText("Note"), { target: { value: "Chocolate" } });
    const step = d.getByLabelText("New checklist item");
    for (const s of ["Call", "Wrong"]) {
      fireEvent.change(step, { target: { value: s } });
      fireEvent.keyDown(step, { key: "Enter" });
    }
    fireEvent.click(d.getByLabelText("Remove “Wrong”"));
    fireEvent.change(step, { target: { value: "Pay" } });
    fireEvent.click(d.getByText("Add"));
    fireEvent.click(d.getByText("Add")); // nothing typed: nothing added
    fireEvent.change(step, { target: { value: "Fetch" } }); // left in the box, still kept
    fireEvent.click(d.getByLabelText(/^Starts/));
    fireEvent.click(d.getByText("Done"));
    fireEvent.change(d.getByLabelText("Length"), { target: { value: "30" } });
    fireEvent.click(d.getByText("High"));
    fireEvent.click(d.getByText("Work"));
    fireEvent.change(d.getByLabelText("Deadline"), { target: { value: "2026-11-12" } });
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: loadGoals()[0].id } });
    const list = activeLists().find((l) => l.name === "Shop")!;
    fireEvent.change(d.getByLabelText("List to add it to"), { target: { value: list.id } });
    fireEvent.click(d.getByText("Add task"));
    await waitFor(() => expect(dialog("New task")).toBeNull());
    const t = loadTodos(T)[0];
    expect(t).toMatchObject({ text: "Cake", note: "Chocolate", start: 540, duration: 30, priority: "high", tag: "work", due: "2026-11-12", goalId: loadGoals()[0].id });
    expect(t.subtasks!.map((s) => s.text)).toEqual(["Call", "Pay", "Fetch"]);
    expect(loadItems(list.id).map((i) => i.text)).toEqual(["Cake"]);
    expect(await flashed(/^Added “Cake” to Today, 9 AM/)).toBeTruthy();
  });

  it("reads shorthand in the title, which wins over the fields, and adds to another day", async () => {
    const d = await show();
    fireEvent.click(d.getByText("Low"));
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "Gym 6pm !high" } });
    expect(d.getByTestId("new-task-preview").textContent).toContain("6 PM");
    fireEvent.change(d.getByLabelText("Day"), { target: { value: "2026-11-10" } });
    fireEvent.click(d.getByText("Add task"));
    await waitFor(() => expect(loadTodos("2026-11-10")[0]).toMatchObject({ text: "Gym", start: 1080, priority: "high" }));
    expect(loadTodos(T)).toHaveLength(0);
  });

  it("adds a repeating task, and says so when a monthly one has nothing to do on the day", async () => {
    const d = await show();
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "Rent" } });
    fireEvent.click(d.getByText("Make it repeat"));
    expect((d.getByLabelText("Deadline") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(d.getByText("Don't repeat"));
    fireEvent.click(d.getByText("Make it repeat"));
    fireEvent.change(d.getByLabelText("How it repeats"), { target: { value: "monthDay" } });
    fireEvent.change(d.getByLabelText("Day of the month"), { target: { value: "1" } });
    fireEvent.click(d.getByText("Add task"));
    expect(await flashed(/Nothing to do until then/)).toBeTruthy();
    expect(loadDailyTasks()[0]).toMatchObject({ text: "Rent", monthDay: 1 });
    expect(loadTodos(T)).toHaveLength(0);
  });

  it("takes over what's in the add box from More options", async () => {
    open();
    const box = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "Dentist 4pm 30m #health" } });
    fireEvent.click(screen.getByText("More options"));
    const d = within(dialog("New task")!);
    expect(d.getByDisplayValue("Dentist")).toBeTruthy();
    expect(d.getByLabelText("Starts: 4:00 PM")).toBeTruthy();
    expect(d.getByText("Health").closest("button")!.getAttribute("aria-pressed")).toBe("true");
    expect(box.value).toBe("");
    fireEvent.click(d.getByText("Add task"));
    await waitFor(() => expect(loadTodos(T)[0]).toMatchObject({ text: "Dentist", start: 960, duration: 30, tag: "health" }));
  });

  it("keeps an attachment with the task, and deletes the file when it's removed or the window is cancelled", async () => {
    const d = await show();
    const pick = () => fireEvent.change(d.getByTestId("task-file-input"), { target: { files: [new File(["hi"], "a.txt", { type: "text/plain" })] } });
    const deletes = () => fetchMock.mock.calls.filter(([url, init]) => String(url).startsWith("/api/media/") && (init as RequestInit | undefined)?.method === "DELETE").length;
    pick();
    fireEvent.click(await d.findByLabelText("Remove file"));
    expect(d.queryByLabelText("Remove file")).toBeNull();
    expect(deletes()).toBe(1);
    pick();
    await d.findByLabelText("Remove file");
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "Form" } });
    fireEvent.click(d.getByText("Add task"));
    await waitFor(() => expect(loadTodos(T)[0]?.media).toHaveLength(1));
    expect(deletes()).toBe(1);
    fireEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "New task" }));
    const again = within(dialog("New task")!);
    fireEvent.change(again.getByTestId("task-file-input"), { target: { files: [new File(["hi"], "b.txt", { type: "text/plain" })] } });
    await again.findByLabelText("Remove file");
    fireEvent.click(again.getByText("Cancel"));
    expect(dialog("New task")).toBeNull();
    expect(deletes()).toBe(2);
  });

  it("closes by Esc or a click beside it only while nothing is filled in", async () => {
    const d = await show();
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "Half a thought" } });
    fireEvent.keyDown(document.body, { key: "Escape" });
    fireEvent.click(d.getByLabelText("Close details"));
    expect(dialog("New task")).toBeTruthy();
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "" } });
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(dialog("New task")).toBeNull();
    expect(loadTodos(T)).toHaveLength(0);
  });
});
