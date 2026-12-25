// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { jsonResponse } from "@/test/fixtures";
import { requests, routeFetch } from "@/test/pages";
import { addItem, addList } from "@/lib/todos/lists";
import { MAX_TASK_HITS } from "@/lib/todos/plannerSearch";
import { addGoal, setGoalDone, loadGoals } from "@/lib/todos/plannerSettings";
import { saveDailyTasks, saveTodos, updateDayLog, type Todo } from "@/lib/todos/todos";

import { Search } from "./Search";

const onOpenDay = vi.fn();
const onOpenGoals = vi.fn();
const onOpenItem = vi.fn();
const onClose = vi.fn();
const PlannerSearchPage = ({ q }: { q?: string }) => <Search initialQuery={q} onOpenDay={onOpenDay} onOpenGoals={onOpenGoals} onOpenItem={onOpenItem} onClose={onClose} />;

const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "2026-03-01T00:00:00.000Z", ...extra });
const search = (text: string) => fireEvent.change(screen.getByLabelText("Search the whole planner"), { target: { value: text } });
const tap = (text: string | RegExp) => fireEvent.click(screen.getByText(text).closest("button")!);

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  fetchMock = routeFetch();
});
afterEach(() => vi.clearAllMocks());

describe("Search", () => {
  it("shows nothing until you type, then what's in tasks, notes, goals and lists", async () => {
    saveTodos([todo("Call dentist", { completed: true, note: "ask about the crown" }), todo("Gym")], "2026-03-02");
    saveTodos([todo("Dentist forms")], "2026-03-09");
    updateDayLog("2026-03-03", { bad: "The dentist ran late" });
    addGoal("See the dentist twice");
    setGoalDone(loadGoals()[0].id, true);
    const list = addList("Gifts");
    addItem(list.id, "Dentist voucher");
    addItem(list.id, "Dentist floss", { done: true });
    render(<PlannerSearchPage />);
    expect(screen.queryByText("Tasks")).toBeNull();
    search("  DENTIST ");
    tap("Dentist forms");
    expect(onOpenDay).toHaveBeenLastCalledWith("2026-03-09");
    tap("✓ Call dentist");
    expect(onOpenDay).toHaveBeenLastCalledWith("2026-03-02");
    expect(screen.getByText("ask about the crown")).toBeTruthy();
    expect(screen.queryByText("Gym")).toBeNull();
    tap("✓ See the dentist twice");
    expect(onOpenGoals).toHaveBeenCalled();
    tap("The dentist ran late");
    expect(onOpenDay).toHaveBeenLastCalledWith("2026-03-03");
    expect(screen.getByText(/Went badly/)).toBeTruthy();
    tap("Dentist voucher");
    expect(onOpenItem).toHaveBeenCalledWith(list.id, expect.any(String));
    expect(screen.getByText("✓ Dentist floss")).toBeTruthy();
    expect(screen.getAllByText("Gifts")).toHaveLength(2);
  });

  it("answers when something was last done, for a repeating task", async () => {
    saveDailyTasks([{ id: "d", text: "Swim", startDate: "2026-03-01" }, { id: "e", text: "Swim laps", startDate: "2026-03-01" }]);
    saveTodos([todo("d:1", { text: "Swim", dailyId: "d", completed: true })], "2026-03-01");
    saveTodos([todo("d:4", { text: "Swim", dailyId: "d", completed: true })], "2026-03-04");
    saveTodos([todo("d:5", { text: "Swim", dailyId: "d" })], "2026-03-05");
    render(<PlannerSearchPage />);
    search("swim");
    expect(screen.getByText("Done 2× · last Mar 4")).toBeTruthy();
    tap("↻ Swim");
    expect(onOpenDay).toHaveBeenLastCalledWith("2026-03-04");
    expect(screen.getByText("Not done yet")).toBeTruthy();
  });

  it("says when nothing matches", () => {
    render(<PlannerSearchPage />);
    search("zzz");
    expect(screen.getByText("Nothing matches “zzz”.")).toBeTruthy();
  });

  it("starts from a search it was handed, and closes by button or Escape", async () => {
    saveTodos([todo("Gym")], "2026-03-02");
    render(<PlannerSearchPage q="gym" />);
    expect(await screen.findByText("Gym")).toBeTruthy();
    fireEvent.click(screen.getByText("Close"));
    fireEvent.keyDown(screen.getByLabelText("Search the whole planner"), { key: "a" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByLabelText("Search the whole planner"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("caps long results and asks for another word", () => {
    saveTodos(Array.from({ length: MAX_TASK_HITS + 1 }, (_, i) => todo(`Task ${i}`)), "2026-03-02");
    render(<PlannerSearchPage />);
    search("task");
    expect(screen.getByText(`Showing the latest ${MAX_TASK_HITS}. Add a word to narrow it down.`)).toBeTruthy();
    expect(screen.getByRole("heading", { name: `Tasks · ${MAX_TASK_HITS + 1}` })).toBeTruthy();
  });

  it("pulls everything once when it opens, not as you type", async () => {
    render(<PlannerSearchPage />);
    await waitFor(() => expect(requests(fetchMock, "/api/sync").length).toBeGreaterThan(0));
    const before = fetchMock.mock.calls.length;
    search("g");
    search("gy");
    search("gym");
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("finds what another device added, once the pull is back", async () => {
    const item = { date: "2026-03-02", pos: 0, todo: todo("From phone"), updatedAt: 1 };
    routeFetch({ "/api/sync": (url: URL) => {
      const keys = url.searchParams.get("keys") ?? "";
      return keys.includes("planner-2026-10") ? { docs: { "planner-2026-10": { etag: '"e"', data: { items: [{ ...item, date: "2026-10-02" }] } } } } : { docs: {} };
    } });
    render(<PlannerSearchPage />);
    search("phone");
    expect(await screen.findByText("From phone")).toBeTruthy();
  });

  it("says so when the server can't be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, { status: 500 })));
    render(<PlannerSearchPage />);
    expect(await screen.findByText(/only searches what's on this device/)).toBeTruthy();
  });
});
