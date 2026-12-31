// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { addList, loadItems } from "@/lib/todos/lists";
import { activeLogItems, addGoal, addLogItem, loadGoals, saveEvent, setLogTarget, setWaterGoal } from "@/lib/todos/plannerSettings";
import { getFocusSession, loadDayLog, loadTodos, saveTodos, updateDayLog } from "@/lib/todos/todos";
import { T, Y, todo, at, open, tasks, line, heading, flashed, add } from "@/test/planner";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  fetchMock = routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("header and days", () => {
  it("opens on today, and moves between days by button and key", async () => {
    saveTodos([todo("Today's task")], T);
    saveTodos([todo("Yesterday's task")], Y);
    open();
    expect(await heading("Today")).toBeTruthy();
    expect(screen.getByText("Sun · Nov 8")).toBeTruthy();
    expect(tasks().getByText("Today's task")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Previous day"));
    expect(await screen.findByText("Yesterday's task")).toBeTruthy();
    expect(await heading("Yesterday")).toBeTruthy();
    expect(screen.getByText("Sat · Nov 7")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Go to today"));
    expect(await tasks().findByText("Today's task")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await heading("Tomorrow")).toBeTruthy();
    expect(screen.getByText("Mon · Nov 9")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Next day"));
    expect(await screen.findByText("Tue", { selector: "header div" })).toBeTruthy();
    expect(await heading("Nov 10")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.keyDown(window, { key: "t" });
    expect(await heading("Today")).toBeTruthy();
    // Keys typed into a field are text, not shortcuts.
    fireEvent.keyDown(screen.getByLabelText("Add a task"), { key: "ArrowLeft" });
    expect(await heading("Today")).toBeTruthy();
  });

  it("syncs on request, and says when it can't", async () => {
    // "Synced" turns back into "Sync now" after 2 s; shorten that wait so the test doesn't sit through it.
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => realSetTimeout(fn, ms === 2000 ? 100 : ms)) as typeof setTimeout);
    open();
    fireEvent.click(await screen.findByLabelText("Sync now"));
    expect(await screen.findByLabelText("Synced")).toBeTruthy();
    fetchMock.mockImplementation(async () => {
      throw new Error("offline");
    });
    await waitFor(() => expect(screen.getByLabelText("Sync now")).toBeTruthy(), { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("Sync now"));
    expect(await screen.findByLabelText("Sync failed, try again")).toBeTruthy();
  });

  it("has four tabs, and marks a review due on Sunday", async () => {
    open();
    const bar = within(screen.getByRole("navigation", { name: "Planner tabs" }));
    expect(await bar.findByLabelText("Weekly review is ready")).toBeTruthy();
    fireEvent.click(bar.getByText("Plans"));
    expect(screen.getByRole("group", { name: "Plans view" })).toBeTruthy();
    expect(screen.queryByLabelText("Previous day")).toBeNull();
    fireEvent.click(bar.getByText("Calendar"));
    expect(screen.getByRole("group", { name: "Calendar view" })).toBeTruthy();
    fireEvent.click(bar.getByText("Stats"));
    expect(screen.getByRole("group", { name: "Section" })).toBeTruthy();
    expect(bar.queryByText("More")).toBeNull();
    fireEvent.click(bar.getByText("Today"));
    expect(screen.getByLabelText("Add a task")).toBeTruthy();
    expect(bar.getByText("Today").closest("button")!.getAttribute("aria-current")).toBe("page");
  });

  it("shows the year for a day in another one", async () => {
    vi.setSystemTime(new Date(2026, 11, 31, 9, 0));
    open();
    fireEvent.click(await screen.findByLabelText("Next day"));
    fireEvent.click(screen.getByLabelText("Next day"));
    expect(await heading("Jan 2, 2027")).toBeTruthy();
  });

  it("shows no review dot once the week is reviewed, or on another weekday", async () => {
    updateDayLog(T, { reviewedAt: 1 });
    open();
    await heading("Today");
    expect(screen.queryByLabelText("Weekly review is ready")).toBeNull();
  });
});

describe("countdown events", () => {
  it("shows today's event, with the next ones behind +2, and a tap opens Plans › Events", async () => {
    saveEvent({ name: "Diwali", date: T, emoji: "🪔" });
    saveEvent({ name: "Goa", date: "2026-11-20", emoji: "✈️" });
    saveEvent({ name: "Mom", date: "2026-11-09", emoji: "🎂" });
    open();
    const row = within(await screen.findByRole("region", { name: "Heads-up" }));
    expect(row.getByLabelText("Event: Diwali, today").textContent).toBe("🪔Diwali today");
    expect(row.queryByLabelText("Event: Goa, Nov 20")).toBeNull();
    fireEvent.click(row.getByLabelText("2 more heads-up"));
    expect(row.getByLabelText("Event: Goa, Nov 20").textContent).toBe("✈️Goa in 12 days");
    expect(row.getByLabelText("Event: Mom, Nov 9").textContent).toBe("🎂Mom tomorrow");
    fireEvent.click(row.getByLabelText("Event: Goa, Nov 20"));
    expect(within(screen.getByRole("group", { name: "Plans view" })).getByText("events").getAttribute("aria-pressed")).toBe("true");
  });

  it("shows events on any day, and no heads-up row when there is nothing to say", async () => {
    saveEvent({ name: "Goa", date: "2026-11-20" });
    open();
    fireEvent.click(await screen.findByLabelText("Next day"));
    expect(await screen.findByLabelText("Event: Goa, Nov 20")).toBeTruthy();
    expect(screen.getByLabelText("Event: Goa, Nov 20").textContent).toBe("Goa in 11 days");
    expect(screen.getByLabelText("Event: Goa, Nov 20").querySelector('[data-icon="calendar"]')).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Go to today"));
    fireEvent.click(await screen.findByLabelText("Event: Goa, Nov 20"));
    expect(window.location.hash).toBe("#plans/events");
    cleanup();
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    open();
    await screen.findByLabelText("Add a task");
    expect(screen.queryByRole("region", { name: "Heads-up" })).toBeNull();
  });
});

describe("the card at now", () => {
  const day = () => [
    todo("Gym", { start: 420, duration: 45, completed: true, doneAt: new Date(2026, 10, 8, 7, 50).getTime() }),
    todo("Report", { start: 570, duration: 90, tag: "work" }),
    todo("Call", { start: 720, duration: 15 }),
    todo("Dentist"),
  ];

  it("counts down the block under way, and finishes it", async () => {
    saveTodos(day(), T);
    open();
    const card = within(await screen.findByRole("region", { name: "Under way" }));
    expect(card.getByText("Report")).toBeTruthy();
    expect(card.getByText("1:20:00")).toBeTruthy();
    expect(card.getByText("left, ends 11:00")).toBeTruthy();
    expect(card.getByLabelText("Now, 9:40 AM")).toBeTruthy(); // the now line runs across the card
    expect(screen.getByText(/1\/4 done/)).toBeTruthy(); // the progress is in the header
    fireEvent.click(card.getByText("Finish"));
    expect(loadTodos(T).find((t) => t.id === "Report")!.completed).toBe(true);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Under way" })).toBeNull());
    expect(line().getByLabelText("Now, 9:40 AM")).toBeTruthy();
    expect(line().getByText("Free until 12:00")).toBeTruthy();
  });

  it("splits the progress into a segment per task, done ones first, in their tags' colours", async () => {
    saveTodos(day(), T);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "1 done" }));
    const bar = screen.getByRole("progressbar", { name: "Tasks done" });
    expect(bar.getAttribute("aria-valuenow")).toBe("1");
    const segments = [...bar.children] as HTMLElement[];
    expect(segments).toHaveLength(4);
    expect(segments.map((s) => s.hasAttribute("data-done"))).toEqual([true, false, false, false]);
    expect(segments.filter((s) => s.style.background)).toHaveLength(1); // only Report has a tag
    expect(screen.getByText("1 of 4 done")).toBeTruthy();
    expect(screen.getByText("45m of 2h 30m")).toBeTruthy();
  });

  it("times a focus session, then records it, and can mark the task done", async () => {
    saveTodos(day(), T);
    open();
    fireEvent.click(within(await screen.findByRole("region", { name: "Under way" })).getByText("Focus"));
    const card = within(screen.getByRole("region", { name: "Focusing" }));
    expect(getFocusSession()).toMatchObject({ todoId: "Report", date: T });
    expect(card.getByTestId("focus-clock").textContent).toBe("1:30:00");
    at(10, 5);
    fireEvent.click(card.getByText("Stop"));
    expect(await flashed("Recorded 25m on “Report”")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.id === "Report")).toMatchObject({ spent: 25, completed: false });
    // From a task's row, then finished from the card. Under a minute records nothing.
    fireEvent.click(tasks().getByLabelText("Focus on “Dentist”"));
    expect(screen.getByText("spent so far")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("region", { name: "Focusing" })).getByText("Finish"));
    expect(await flashed("Under a minute, so nothing was recorded")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.id === "Dentist")!.completed).toBe(true);
    expect(getFocusSession()).toBeNull();
  });

  it("between blocks, shows how long is free, and what waits without a time can be started", async () => {
    at(11, 15);
    saveTodos(day(), T);
    open();
    await screen.findByRole("list", { name: "Timeline" });
    expect(line().getByLabelText("Now, 11:15 AM")).toBeTruthy();
    expect(line().getByText("Free until 12:00")).toBeTruthy();
    expect(line().getByText("Report")).toBeTruthy(); // its time went by unticked, so it stays above now
    fireEvent.click(tasks().getByLabelText("Focus on “Dentist”"));
    expect(getFocusSession()).toMatchObject({ todoId: "Dentist" });
  });

  it("after the last block says how many are still open, and when all is done, the button goes to the wrap-up's first field", async () => {
    at(22, 30);
    saveTodos(day(), T);
    open();
    expect(within(await screen.findByRole("region", { name: "Wrap-up" })).getByText("3 still open")).toBeTruthy();

    saveTodos(day().map((t) => ({ ...t, completed: true })), T);
    fireEvent.click(screen.getByLabelText("Previous day"));
    fireEvent.click(screen.getByLabelText("Next day"));
    const done = within(await screen.findByRole("region", { name: "All done" }));
    expect(done.getByText(/4 tasks done/)).toBeTruthy();
    expect(screen.queryByText(/still open/)).toBeNull();
    fireEvent.click(done.getByText("Write the wrap-up"));
    expect(document.activeElement).toBe(screen.getByLabelText("What went well"));
  });

  it("isn't shown on another day, or on an empty one", async () => {
    saveTodos(day(), Y);
    open();
    await heading("Today");
    expect(screen.queryByRole("region", { name: /Under way|All done/ })).toBeNull();
    expect(screen.getByText("Nothing planned yet. Add the first task below.")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    fireEvent.click(screen.getByLabelText("Previous day"));
    fireEvent.click(await screen.findByRole("button", { name: "1 done" }));
    expect(line().getByText("Gym")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Under way" })).toBeNull();
    expect(line().queryByLabelText(/^Now, /)).toBeNull();
    expect(screen.getByRole("progressbar", { name: "Tasks done" }).getAttribute("aria-valuenow")).toBe("1");
    expect(screen.getByText("1 of 4 done")).toBeTruthy();
  });
});

describe("heads-up", () => {
  const chips = () => within(screen.getByRole("region", { name: "Heads-up" }));

  it("shows late and due-soon deadlines nearest first, red when late, and acts on them from a panel", async () => {
    saveTodos([todo("Tax return", { due: "2026-11-06" }), todo("Card bill", { due: "2026-11-10" })], "2026-11-02");
    open();
    const late = await screen.findByLabelText("Deadline: Tax return 2 days late");
    expect(late.innerHTML).toContain("text-bf-late");
    expect(late.textContent).toBe("Tax return 2 days late");
    fireEvent.click(chips().getByLabelText("1 more heads-up"));
    expect(late.querySelector('[data-icon="due"]')).toBeTruthy();
    expect(chips().getByLabelText("Deadline: Card bill due Tue").innerHTML).not.toContain("text-bf-late");
    // Done ticks it where it's planned.
    fireEvent.click(late);
    const pop = () => within(screen.getByRole("group", { name: "Tax return: deadline" }));
    expect(pop().getByText("2 days late · planned Nov 2")).toBeTruthy();
    fireEvent.click(pop().getByText("Done"));
    expect(await flashed("Done: Tax return")).toBeTruthy();
    expect(loadTodos("2026-11-02").find((t) => t.id === "Tax return")!.completed).toBe(true);
    expect(screen.queryByLabelText(/Deadline: Tax return/)).toBeNull();
    // Today moves it here, keeping the deadline.
    fireEvent.click(chips().getByLabelText("Deadline: Card bill due Tue"));
    fireEvent.click(within(screen.getByRole("group", { name: "Card bill: deadline" })).getByText("Today"));
    expect(await flashed("Moved to today")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.id === "Card bill")!.due).toBe("2026-11-10");
    // Planned today now, so there's nowhere to move it; Open shows its details.
    fireEvent.click(chips().getByLabelText("Deadline: Card bill due Tue"));
    const card = within(screen.getByRole("group", { name: "Card bill: deadline" }));
    expect(card.queryByText("Today")).toBeNull();
    fireEvent.click(card.getByText("Open"));
    expect(within(screen.getByRole("dialog", { name: "Task details" })).getByDisplayValue("Card bill")).toBeTruthy();
  });

  it("opens the details of a deadline planned on another day, and closes the popover on a second tap", async () => {
    saveTodos([todo("Card bill", { due: "2026-11-10" })], "2026-11-02");
    open();
    const chip = await screen.findByLabelText("Deadline: Card bill due Tue");
    fireEvent.click(chip);
    fireEvent.click(chip);
    expect(screen.queryByRole("group", { name: "Card bill: deadline" })).toBeNull();
    fireEvent.click(chip);
    fireEvent.click(within(screen.getByRole("group", { name: "Card bill: deadline" })).getByText("Open"));
    expect(within(screen.getByRole("dialog", { name: "Task details" })).getByDisplayValue("Card bill")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Task details" })).getByLabelText("Close"));
  });

  it("lists a goal with no next step, and adding a step links it to the goal", async () => {
    addGoal("Run a 10K");
    addGoal("Read more");
    const read = loadGoals().find((g) => g.name === "Read more")!;
    saveTodos([todo("Read 20 pages", { goalId: read.id })], T);
    open();
    const chip = await screen.findByLabelText("Goal with no next step: Run a 10K");
    expect(chip.textContent).toBe("Run a 10K no next step");
    expect(chip.querySelector('[data-icon="target"]')).toBeTruthy();
    expect(screen.queryByLabelText("Goal with no next step: Read more")).toBeNull();
    fireEvent.click(chip);
    expect(document.activeElement).toBe(screen.getByLabelText("Add a task"));
    add("Buy running shoes");
    expect(await flashed("Added a step for Run a 10K")).toBeTruthy();
    const goal = loadGoals().find((g) => g.name === "Run a 10K")!;
    expect(loadTodos(T).find((t) => t.text === "Buy running shoes")!.goalId).toBe(goal.id);
    await waitFor(() => expect(screen.queryByLabelText("Goal with no next step: Run a 10K")).toBeNull());
  });

  it("shows deadlines and goals on today only", async () => {
    addGoal("Run a 10K");
    saveTodos([todo("Tax return", { due: "2026-11-06" })], "2026-11-02");
    open();
    await screen.findByLabelText("Deadline: Tax return 2 days late");
    fireEvent.click(screen.getByLabelText("Next day"));
    await waitFor(() => expect(screen.queryByLabelText(/Deadline: /)).toBeNull());
    expect(screen.queryByLabelText(/Goal with no next step/)).toBeNull();
  });
});

describe("left from earlier", () => {
  const strip = () => within(screen.getByRole("region", { name: "Left from earlier" }));

  it("on today holds the overdue tasks, titled and listed, without the ones under deadlines", async () => {
    saveTodos([todo("Tax return", { due: "2026-11-06" }), todo("Passport photo")], "2026-11-05");
    saveTodos([todo("Water plants")], Y);
    open();
    expect(await screen.findByRole("button", { name: /2 left from earlier, open/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /2 left from earlier, open/ }));
    // Oldest day first, as the overdue list has always run, and each task once.
    expect(strip().getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("Passport photo"), expect.stringContaining("Water plants")]);
    expect(strip().queryByText("Tax return")).toBeNull();
    expect(strip().getByText("Nov 5")).toBeTruthy();
  });

  it("is titled from yesterday when every task is", async () => {
    saveTodos([todo("Water plants"), todo("Call Ana")], Y);
    open();
    expect(await screen.findByRole("button", { name: /2 left from yesterday, open/ })).toBeTruthy();
  });

  it("moves a task to today, drops one with undo, notes how often one moved, and adds the rest", async () => {
    saveTodos([todo("Bike brakes", { postponed: 3 }), todo("Renew photo"), todo("Old one")], "2026-11-05");
    open();
    fireEvent.click(await screen.findByRole("button", { name: /3 left from earlier, open/ }));
    expect(strip().getByText("Nov 5 · moved 3×")).toBeTruthy();
    expect(strip().getByText("Drop it or break it down?")).toBeTruthy();
    expect(strip().queryByText(/moved 1×|moved 0×/)).toBeNull();
    fireEvent.click(strip().getByLabelText("Today: Renew photo"));
    expect(await flashed("Moved to today")).toBeTruthy();
    expect(tasks().getByText("Renew photo")).toBeTruthy();
    expect(strip().queryByLabelText("Drop Bike brakes")).toBeNull(); // behind ⋯
    fireEvent.click(strip().getByLabelText("More for Bike brakes"));
    fireEvent.click(strip().getByLabelText("Drop Bike brakes"));
    expect(await flashed("Dropped “Bike brakes”")).toBeTruthy();
    expect(loadTodos("2026-11-05").map((t) => t.id)).toEqual(["Old one"]);
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(loadTodos("2026-11-05").map((t) => t.id).sort()).toEqual(["Bike brakes", "Old one"]));
    fireEvent.click(screen.getByText("Add all"));
    expect(await flashed("Added 2 tasks to today")).toBeTruthy();
    expect(loadTodos("2026-11-05")).toEqual([]);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Left from earlier" })).toBeNull());
  });

  it("moves a task to a day picked with Pick day, counting it as postponed", async () => {
    saveTodos([todo("Renew photo"), todo("Old one")], "2026-11-05");
    open();
    fireEvent.click(await screen.findByRole("button", { name: /2 left from earlier, open/ }));
    expect(strip().queryByLabelText(/Pick a day for/)).toBeNull();
    fireEvent.click(strip().getByLabelText("More for Renew photo"));
    fireEvent.click(strip().getByLabelText("Pick day for Renew photo"));
    fireEvent.change(strip().getByLabelText("Pick a day for “Renew photo”"), { target: { value: "2026-11-12" } });
    expect(await flashed("Moved “Renew photo” to Nov 12")).toBeTruthy();
    expect(loadTodos("2026-11-12")[0]).toMatchObject({ id: "Renew photo", carriedFrom: "2026-11-05", postponed: 1 });
    expect(loadTodos("2026-11-05").map((t) => t.id)).toEqual(["Old one"]);
    expect(strip().queryByText("Renew photo")).toBeNull();
    // Picking the day it is already on does nothing, and the picker closes.
    fireEvent.click(strip().getByLabelText("More for Old one"));
    fireEvent.click(strip().getByLabelText("Pick day for Old one"));
    fireEvent.change(strip().getByLabelText("Pick a day for “Old one”"), { target: { value: "2026-11-05" } });
    expect(loadTodos("2026-11-05").map((t) => t.id)).toEqual(["Old one"]);
    expect(strip().queryByLabelText(/Pick a day for/)).toBeNull();
    fireEvent.click(strip().getByLabelText("Pick day for Old one"));
    fireEvent.click(strip().getByLabelText("Pick day for Old one")); // a second tap closes it
    expect(strip().queryByLabelText(/Pick a day for/)).toBeNull();
  });

  it("hides for the rest of today, and comes back tomorrow or when a new task lands in it", async () => {
    saveTodos([todo("Old one")], "2026-11-05");
    open();
    await screen.findByRole("region", { name: "Left from earlier" });
    fireEvent.click(strip().getByRole("button", { name: /1 left from .*, open/ }));
    fireEvent.click(strip().getByText("Hide until tomorrow"));
    expect(screen.queryByRole("region", { name: "Left from earlier" })).toBeNull();
    expect(JSON.parse(localStorage.getItem("reel-radar-planner-leftover-hidden")!)).toEqual({ date: T, ids: ["Old one"] });
    // Still hidden after the page is opened again.
    cleanup();
    open();
    await screen.findByLabelText("Add a task");
    expect(screen.queryByRole("region", { name: "Left from earlier" })).toBeNull();
    // A task that wasn't there lands in it.
    saveTodos([todo("Old one"), todo("New one")], "2026-11-05");
    fireEvent.click(screen.getByLabelText("Previous day"));
    fireEvent.click(await screen.findByLabelText("Go to today"));
    expect(await screen.findByRole("button", { name: /2 left from earlier, open/ })).toBeTruthy();
    // The next day it is back.
    fireEvent.click(strip().getByRole("button", { name: /2 left from earlier, open/ }));
    fireEvent.click(strip().getByText("Hide until tomorrow"));
    cleanup();
    at(9, 40);
    vi.setSystemTime(new Date(2026, 10, 9, 9, 40));
    open();
    expect(await screen.findByRole("button", { name: /left from .*, open/ })).toBeTruthy();
  });

  it("on another day, holds the day before's unfinished tasks, with Add and Add all, and no hiding", async () => {
    saveTodos([todo("Groceries"), todo("Laundry"), todo("Done one", { completed: true })], "2026-11-09");
    open();
    fireEvent.click(await screen.findByLabelText("Next day"));
    fireEvent.click(await screen.findByLabelText("Next day"));
    fireEvent.click(await screen.findByRole("button", { name: /2 left from Monday, open/ }));
    expect(strip().queryByText("Hide until tomorrow")).toBeNull();
    fireEvent.click(strip().getByLabelText("Add: Groceries"));
    expect(await flashed("Added to this day")).toBeTruthy();
    expect(loadTodos("2026-11-10").map((t) => t.id)).toEqual(["Groceries"]);
    fireEvent.click(screen.getByText("Add all"));
    expect(await flashed("Added 1 task to this day")).toBeTruthy();
    expect(loadTodos("2026-11-09").map((t) => t.id)).toEqual(["Done one"]);
    expect(loadTodos("2026-11-10").map((t) => t.id).sort()).toEqual(["Groceries", "Laundry"]);
  });

  it("is on screen only when something is left", async () => {
    open();
    await screen.findByLabelText("Add a task");
    expect(screen.queryByRole("region", { name: "Left from earlier" })).toBeNull();
  });
});

describe("day log", () => {
  const habits = () => within(screen.getByRole("group", { name: "Log items" }));
  const fold = () => habits().getByRole("button", { name: /^\d+ done/ });
  const check = () => within(screen.getByRole("region", { name: "Check-in" }));

  it("shows a streak of two days or more on a tile, counting today once it's ticked", async () => {
    updateDayLog("2026-11-06", { ticks: { bath: {}, yoga: {} } });
    updateDayLog(Y, { ticks: { bath: {} }, counts: { walk: 5000 } });
    open();
    await screen.findByRole("group", { name: "Log items" });
    expect(habits().getByLabelText("Bath: 2 days in a row").textContent).toBe("2");
    expect(habits().getByLabelText("Bath: 2 days in a row").querySelector('[data-icon="flame"]')).toBeTruthy();
    expect(habits().queryByLabelText(/Yoga: /)).toBeNull();
    expect(habits().queryByLabelText(/Walk: /)).toBeNull();
    fireEvent.click(habits().getByRole("button", { name: /Bath/ }));
    fireEvent.click(fold()); // ticked, so it folds away
    expect(habits().getByLabelText("Bath: 3 days in a row")).toBeTruthy();
  });

  it("ticks items in one tap, takes steps, folds what's done into one tile and unticks from it", async () => {
    open();
    await screen.findByRole("group", { name: "Log items" });
    expect(screen.queryByRole("button", { name: /^\d+ done/ })).toBeNull();
    fireEvent.click(habits().getByRole("button", { name: /Bath/ }));
    expect(loadDayLog(T).ticks).toEqual({ bath: { at: 580 } });
    // Ticked, Bath folds into "1 done"; the tile opens it.
    expect(habits().queryByRole("button", { name: /Bath/ })).toBeNull();
    expect(fold().textContent).toContain("1 done");
    fireEvent.click(fold());
    expect(habits().getByRole("button", { name: /Bath/ }).textContent).toContain("9:40 AM");
    fireEvent.click(fold()); // fold it again
    fireEvent.click(habits().getByRole("button", { name: /Walk/ }));
    fireEvent.change(habits().getByLabelText("Walk, steps"), { target: { value: "3,240" } });
    fireEvent.keyDown(habits().getByLabelText("Walk, steps"), { key: "Enter" });
    expect(loadDayLog(T).counts).toEqual({ walk: 3240 });
    expect(fold().textContent).toContain("2 done");
    fireEvent.click(fold());
    expect(habits().getByRole("button", { name: /3,240/ })).toBeTruthy();
    // Escape leaves it; blurring an empty box clears it.
    fireEvent.click(habits().getByRole("button", { name: /3,240/ }));
    fireEvent.keyDown(habits().getByLabelText("Walk, steps"), { key: "Escape" });
    expect(loadDayLog(T).counts).toEqual({ walk: 3240 });
    fireEvent.click(habits().getByRole("button", { name: /3,240/ }));
    fireEvent.change(habits().getByLabelText("Walk, steps"), { target: { value: "" } });
    fireEvent.blur(habits().getByLabelText("Walk, steps"));
    expect(loadDayLog(T).counts).toBeUndefined();
    // Unticking from the fold sends it back to the row.
    fireEvent.click(habits().getByRole("button", { name: /Bath/ }));
    expect(loadDayLog(T).ticks).toBeUndefined();
    expect(screen.queryByRole("button", { name: /^\d+ done/ })).toBeNull();
    expect(habits().getByRole("button", { name: /Bath/ })).toBeTruthy();
  });

  it("adds water from the check-in", async () => {
    open();
    await screen.findByRole("region", { name: "Check-in" });
    fireEvent.click(check().getByLabelText("More water"));
    expect(loadDayLog(T)).toEqual({ water: 250, drinks: [{ at: 580, ml: 250 }] });
    expect(check().getByTestId("water-total").textContent).toBe("0.25 L");
    expect(check().getByLabelText("Water details").textContent).toBe("Water0.25 Lof 2.5 L");
  });

  it("lays the rings out four or five across, still-to-do ones first and what's done in one ring at the end", async () => {
    updateDayLog(T, { ticks: { bath: { at: 500 } } });
    open();
    const group = await screen.findByRole("group", { name: "Log items" });
    expect([...group.querySelectorAll("button")].at(-1)!.textContent).toContain("1 done");
    expect(group.style.gridTemplateColumns).toBe("repeat(5, minmax(0, 1fr))");
    expect(habits().getByRole("button", { name: /Walk/ }).querySelector('[data-share="0"]')).toBeTruthy();
  });

  it("shows habit progress and streaks against targets", async () => {
    // T is a Sunday: its week runs from Monday 2 Nov.
    setLogTarget("yoga", { kind: "week", n: 3 });
    for (const d of ["2026-10-20", "2026-10-21", "2026-10-23", "2026-10-27", "2026-10-29", "2026-11-01", "2026-11-03", "2026-11-05"]) updateDayLog(d, { ticks: { yoga: {} } });
    setLogTarget("walk", { kind: "daily", n: 10000 });
    setLogTarget("bath", { kind: "daily", days: [1, 3, 5] });
    addLogItem("Coffee", "number");
    setLogTarget(activeLogItems().at(-1)!.id, { kind: "atMost", n: 1 });
    setWaterGoal(3000);
    open();
    await screen.findByRole("group", { name: "Log items" });
    const yoga = () => habits().getByRole("button", { name: /^Yoga/ });
    expect(yoga().textContent).toContain("2/3 wk");
    expect(habits().getByLabelText("Yoga: 2 weeks in a row").textContent).toBe("2w");
    fireEvent.click(yoga());
    fireEvent.click(fold()); // met, so it folds
    expect(yoga().textContent).toContain("3/3 wk");
    expect(habits().getByLabelText("Yoga: 3 weeks in a row")).toBeTruthy();
    // Bath is only on Monday, Wednesday and Friday, so it's a rest day, not folded.
    expect(habits().getByRole("button", { name: /Bath/ }).textContent).toContain("rest day");
    // Walk is short of its 10,000 until it gets there, with its progress as "6k/10k".
    fireEvent.click(habits().getByRole("button", { name: /Walk/ }));
    fireEvent.change(habits().getByLabelText("Walk, steps"), { target: { value: "6000" } });
    fireEvent.keyDown(habits().getByLabelText("Walk, steps"), { key: "Enter" });
    expect(habits().getByLabelText("Walk: 6000 of 10000").textContent).toContain("6k/10k");
    fireEvent.click(habits().getByLabelText("Walk: 6000 of 10000"));
    fireEvent.change(habits().getByLabelText("Walk, steps"), { target: { value: "10500" } });
    fireEvent.keyDown(habits().getByLabelText("Walk, steps"), { key: "Enter" });
    expect(habits().getByLabelText("Walk: 10500 of 10000").querySelector('[data-share="1"]')).toBeTruthy();
    // Coffee, at most 1, is met at 0 (so folded) and turns red past its limit.
    expect(habits().getByLabelText("Coffee: 0 of at most 1").textContent).toContain("0/1 max");
    fireEvent.click(habits().getByLabelText("Coffee: 0 of at most 1"));
    fireEvent.change(habits().getByLabelText("Coffee"), { target: { value: "2" } });
    fireEvent.keyDown(habits().getByLabelText("Coffee"), { key: "Enter" });
    expect(habits().getByLabelText("Coffee: 2 of at most 1, over the limit").innerHTML).toContain("text-bf-late");
    // Water fills toward its own goal.
    fireEvent.click(check().getByLabelText("More water"));
    expect(check().getByLabelText("Water details").textContent).toContain("0.25 Lof 3 L");
  });

  it("shows water's streak against its goal", async () => {
    updateDayLog("2026-11-06", { water: 2500 });
    updateDayLog(Y, { water: 2600 });
    open();
    expect(await screen.findByLabelText("Water: 2 days in a row")).toBeTruthy();
  });

  it("keeps no time for ticks or drinks logged for another day", async () => {
    open();
    fireEvent.click(await screen.findByLabelText("Previous day"));
    await heading("Yesterday");
    fireEvent.click(habits().getByRole("button", { name: /Yoga/ }));
    fireEvent.click(check().getByLabelText("More water"));
    expect(loadDayLog(Y)).toEqual({ ticks: { yoga: {} }, water: 250 });
    fireEvent.click(fold());
    expect(habits().getByRole("button", { name: /Yoga/ }).textContent).toContain("done");
    fireEvent.click(check().getByLabelText("Open the check-in")); // another day's is one line until it's tapped
    fireEvent.click(check().getByLabelText("Water details"));
    fireEvent.click(screen.getByLabelText("Add a bottle"));
    expect(loadDayLog(Y).drinks).toBeUndefined();
  });

  it("opens the check-in at now while it's unfilled: wake, last night's bedtime, weight and water, with drink times", async () => {
    updateDayLog(T, { weight: 71.4 });
    updateDayLog(Y, { sleep: "23:00" });
    open();
    await screen.findByRole("region", { name: "Check-in" });
    expect((screen.getByLabelText("Weight in kg") as HTMLInputElement).value).toBe("71.4");
    // In the morning the bedtime is last night's, which is kept on the day the night began.
    expect(screen.getByRole("button", { name: "Went to sleep: 11:00 PM" }).textContent).toContain("last night");
    fireEvent.click(screen.getByRole("button", { name: "Woke up: not set" }));
    fireEvent.click(screen.getByLabelText("6 o'clock"));
    fireEvent.click(screen.getByLabelText("45 minutes"));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Done"));
    expect(loadDayLog(T).wake).toBe("06:45");
    // All three are in, so it folds to one line. Slept: the hours as Stats counts them (11 PM to 6:45 AM).
    const folded = check().getByLabelText("Open the check-in");
    expect(folded.textContent).toBe("Slept 7.8 h71.4 kg");
    fireEvent.click(folded);
    expect(screen.getByRole("button", { name: "Went to sleep: 11:00 PM" }).textContent).toBe("Slept7.8 hbed 11:00PM");
    // Bedtime starts on PM, but 12 to 5 means after midnight.
    fireEvent.click(screen.getByRole("button", { name: "Went to sleep: 11:00 PM" }));
    fireEvent.click(screen.getByLabelText("12 o'clock"));
    fireEvent.click(screen.getByLabelText("30 minutes"));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Done"));
    expect(loadDayLog(Y).sleep).toBe("00:30");
    expect(loadDayLog(T).sleep).toBeUndefined();
    expect(screen.getByRole("button", { name: "Went to sleep: 12:30 AM" }).textContent).toContain("bed 12:30AM");
    fireEvent.change(screen.getByLabelText("Weight in kg"), { target: { value: "" } });
    expect(loadDayLog(T).weight).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Weight in kg"), { target: { value: "70.9" } });
    // Water: + glass in a tap; the litres open − glass, + bottle and the drink times.
    fireEvent.click(check().getByLabelText("More water"));
    fireEvent.click(check().getByLabelText("Water details"));
    expect(check().getByLabelText("Drink times").textContent).toBe("Drinks: 9:40 AM 250 ml");
    fireEvent.click(screen.getByLabelText("Add a bottle"));
    expect(check().getByLabelText("Drink times").textContent).toBe("Drinks: 9:40 AM 250 ml · 9:40 AM 500 ml");
    expect(check().getByTestId("water-total").textContent).toBe("0.75 L");
    // − Glass takes off a glass and the latest drink time with it.
    fireEvent.click(screen.getByLabelText("Less water"));
    expect(check().getByTestId("water-total").textContent).toBe("0.5 L");
    expect(check().getByLabelText("Drink times").textContent).toBe("Drinks: 9:40 AM 250 ml");
    fireEvent.click(screen.getByLabelText("Less water"));
    expect(check().getByTestId("water-total").textContent).toBe("0.25 L");
    expect(check().getByLabelText("Drink times").textContent).toContain("No drink times yet");
    fireEvent.click(check().getByLabelText("Water details")); // closes
    expect(screen.queryByLabelText("Add a bottle")).toBeNull();
    fireEvent.click(check().getByLabelText("Fold the check-in"));
    expect(check().getByTestId("water-total").textContent).toBe("0.25 L"); // the line keeps water one tap away
    fireEvent.click(check().getByLabelText("More water"));
    expect(loadDayLog(T).water).toBe(500);
  });

  it("from the evening on, the bedtime set is tonight's", async () => {
    at(21, 30);
    open();
    fireEvent.click(await screen.findByLabelText("Open the check-in"));
    fireEvent.click(screen.getByRole("button", { name: "Went to sleep: not set" }));
    fireEvent.click(screen.getByLabelText("11 o'clock"));
    fireEvent.click(screen.getByLabelText("0 minutes"));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Done"));
    expect(loadDayLog(T).sleep).toBe("23:00");
    expect(loadDayLog(Y).sleep).toBeUndefined();
  });

  it("folds an unfinished check-in once the first block starts, and not while the weight is being typed", async () => {
    updateDayLog(T, { wake: "06:45" });
    updateDayLog(Y, { sleep: "23:00" });
    open();
    const weight = await screen.findByLabelText("Weight in kg");
    fireEvent.focus(weight);
    fireEvent.change(weight, { target: { value: "7" } });
    fireEvent.change(weight, { target: { value: "71.4" } });
    expect(screen.getByLabelText("Weight in kg")).toBeTruthy(); // still open after the first digit
    fireEvent.blur(weight);
    expect(check().getByLabelText("Open the check-in").textContent).toContain("71.4 kg");
    cleanup();
    localStorage.clear();
    saveTodos([todo("Walk", { start: 480 })], T); // started at 8
    open();
    expect((await screen.findByLabelText("Open the check-in")).textContent).toBe("Check-in · 3 left");
  });

  it("has the wrap-up always on screen, three one-line fields, with the habit tick times on the tiles", async () => {
    updateDayLog(T, { ticks: { med1: { at: 495 } } });
    open();
    await screen.findByRole("region", { name: "Wrap-up" });
    fireEvent.click(fold());
    expect(habits().getByRole("button", { name: /Med 1/ }).textContent).toContain("8:15 AM");
    fireEvent.change(screen.getByLabelText("What went well"), { target: { value: "Shipped it" } });
    fireEvent.change(screen.getByLabelText("What went badly"), { target: { value: "Late lunch" } });
    fireEvent.change(screen.getByLabelText("What to improve"), { target: { value: "Plan breaks" } });
    expect(loadDayLog(T)).toMatchObject({ well: "Shipped it", bad: "Late lunch", improve: "Plan breaks", ticks: { med1: { at: 495 } } });
    expect((screen.getByLabelText("What went well") as HTMLTextAreaElement).rows).toBe(1);
  });

  it("shows the change from the last weight logged, and fills the glass with the day's water", async () => {
    updateDayLog("2026-11-05", { weight: 73 });
    updateDayLog(Y, { weight: 72 });
    updateDayLog(T, { weight: 71.4 });
    open();
    await screen.findByRole("region", { name: "Check-in" });
    expect(check().getByLabelText("Change since the last weight: ▼0.6")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Weight in kg"), { target: { value: "72.3" } });
    expect(check().getByLabelText("Change since the last weight: ▲0.3")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Weight in kg"), { target: { value: "72" } });
    expect(check().getByLabelText("Change since the last weight: ±0")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Weight in kg"), { target: { value: "" } });
    expect(check().queryByLabelText(/Change since the last weight/)).toBeNull();
    fireEvent.click(check().getByLabelText("Water details"));
    const fill = () => (check().getByTestId("water-glass").querySelectorAll("rect")[1] as SVGRectElement).style.transform;
    expect(fill()).toBe("scaleY(0)");
    fireEvent.click(check().getByLabelText("More water"));
    expect(fill()).toBe("scaleY(0.1)"); // 250 ml of the 2.5 L goal
    for (let i = 0; i < 12; i++) fireEvent.click(check().getByLabelText("More water"));
    expect(fill()).toBe("scaleY(1)"); // past the goal it stays full
  });

  it("shows no weight change on the first weight ever logged", async () => {
    updateDayLog(T, { weight: 71.4 });
    open();
    await screen.findByRole("region", { name: "Check-in" });
    expect(check().queryByLabelText(/Change since the last weight/)).toBeNull();
  });

  it("jumps to the check-in on L, and keeps N and / for the add box", async () => {
    open();
    await screen.findByRole("region", { name: "Check-in" });
    fireEvent.keyDown(document.body, { key: "l" });
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Check-in" }));
    fireEvent.keyDown(document.body, { key: "n" });
    expect(document.activeElement).toBe(screen.getByLabelText("Add a task"));
  });
});

describe("adding", () => {
  it("reads the shorthand, shows what it set, and schedules the task", async () => {
    open();
    const input = await screen.findByLabelText("Add a task");
    // One field until it's used: CSS shows the options while the box has the focus, and typing keeps them.
    const extras = () => screen.getByTestId("quick-add-preview").parentElement!.className.split(" ");
    expect(extras()).toContain("hidden");
    expect(extras()).toContain("group-focus-within:flex");
    expect(screen.getByTestId("quick-add-preview").textContent).toContain("6pm · 45m");
    fireEvent.change(input, { target: { value: "Gym 6pm 45m #health !high" } });
    expect(extras()).not.toContain("hidden");
    const preview = screen.getByTestId("quick-add-preview").textContent!;
    expect(preview).toContain("6 PM · 45m");
    expect(preview).toContain("# Health");
    expect(preview).toContain("High");
    expect(screen.getByTestId("quick-add-preview").querySelector('[data-icon="flag"]')).toBeTruthy();
    fireEvent.submit(input);
    expect(loadTodos(T)[0]).toMatchObject({ text: "Gym", start: 1080, duration: 45, tag: "health", priority: "high" });
    expect(line().getByText("Gym")).toBeTruthy(); // it has a time, so it's on the timeline
    expect((input as HTMLInputElement).value).toBe("");
    fireEvent.submit(input); // nothing typed: nothing added
    expect(loadTodos(T)).toHaveLength(1);
  });

  it("adds to another day, a repeat, and a monthly repeat that starts later", async () => {
    open();
    await screen.findByLabelText("Add a task");
    add("Dentist tomorrow");
    expect(await flashed("Added to Mon, Nov 9")).toBeTruthy();
    expect(loadTodos("2026-11-09")[0].text).toBe("Dentist");
    add("Stretch daily");
    await waitFor(() => expect(tasks().getByText("Stretch")).toBeTruthy());
    expect(loadTodos(T).find((t) => t.text === "Stretch")!.dailyId).toBeTruthy();
    add("Pay rent on the 1st");
    expect(await flashed(/Nothing to do until then/)).toBeTruthy();
  });

  it("sends an entry to a list, reading a price and link", async () => {
    const list = addList("Wishlist", "🎧");
    open();
    const where = await screen.findByLabelText("Add to");
    await waitFor(() => expect(within(where).getByText("List · 🎧 Wishlist")).toBeTruthy());
    fireEvent.change(where, { target: { value: `list:${list.id}` } });
    fireEvent.change(screen.getByLabelText("Add a task"), { target: { value: "Headphones ₹2,999 amazon.in/x" } });
    expect(screen.getByTestId("quick-add-preview").textContent).toBe("₹2,999 · link");
    fireEvent.submit(screen.getByLabelText("Add a task"));
    expect(await flashed("Added to Wishlist")).toBeTruthy();
    expect(loadItems(list.id)[0]).toMatchObject({ text: "Headphones", price: 2999, link: "https://amazon.in/x" });
    expect(loadTodos(T)).toEqual([]);
    fireEvent.change(screen.getByLabelText("Add a task"), { target: { value: "Socks amazon.in/s" } });
    expect(screen.getByTestId("quick-add-preview").textContent).toBe("link");
    fireEvent.change(screen.getByLabelText("Add a task"), { target: { value: "Scarf ₹900" } });
    expect(screen.getByTestId("quick-add-preview").textContent).toBe("₹900");
    fireEvent.change(where, { target: { value: "day" } });
    expect(screen.getByTestId("quick-add-preview").textContent).toBe("");
  });

  it("N or / jumps to the add box", async () => {
    open();
    const input = await screen.findByLabelText("Add a task");
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(window, { key: "n" });
    expect(document.activeElement).toBe(input);
    input.blur();
    fireEvent.keyDown(window, { key: "/" });
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(window, { key: "n", ctrlKey: true }); // not a shortcut
  });
});

describe("adding by voice", () => {
  // A stand-in for the browser's speech recognition: the test says what was heard, or what went wrong.
  class FakeRecognition {
    static last: FakeRecognition | null = null;
    static failStart = false;
    lang = "";
    interimResults = true;
    continuous = true;
    started = false;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() {
      FakeRecognition.last = this;
    }
    start() {
      if (FakeRecognition.failStart) throw new Error("busy");
      this.started = true;
    }
    stop() {
      this.started = false;
      this.onend?.();
    }
    hear(...phrases: [string, boolean][]) {
      act(() => {
        this.onresult?.({ results: phrases.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) });
        this.onend?.();
      });
    }
    fail(error: string) {
      act(() => {
        this.onerror?.({ error });
        this.onend?.();
      });
    }
  }
  beforeEach(() => {
    FakeRecognition.last = null;
    FakeRecognition.failStart = false;
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("turns what was said into shorthand in the add box", async () => {
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.click(await screen.findByRole("button", { name: "Say a task" }));
    const rec = FakeRecognition.last!;
    expect(rec).toMatchObject({ started: true, interimResults: false, continuous: false });
    expect(rec.lang).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop listening" }).getAttribute("aria-pressed")).toBe("true");
    rec.hear(["call bank tomorrow 4 p.m. 15 minutes", true], ["ignored", false]);
    expect(input.value).toBe("call bank tomorrow 4 pm 15m");
    expect(screen.getByTestId("quick-add-preview").textContent).toContain("4 PM · 15m");
    expect(screen.getByRole("button", { name: "Say a task" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.submit(input);
    await waitFor(() => expect(loadTodos("2026-11-09")[0]).toMatchObject({ text: "call bank", start: 16 * 60, duration: 15 }));
  });

  it("adds to what was typed, and hearing nothing changes nothing", async () => {
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Gym " } });
    fireEvent.click(await screen.findByRole("button", { name: "Say a task" }));
    FakeRecognition.last!.hear(["6 p.m. for an hour", true]);
    expect(input.value).toBe("Gym 6 pm for 1h");
    fireEvent.click(screen.getByRole("button", { name: "Say a task" }));
    FakeRecognition.last!.hear(["", true]);
    expect(input.value).toBe("Gym 6 pm for 1h");
  });

  it("tapping again stops listening", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Say a task" }));
    const rec = FakeRecognition.last!;
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    expect(rec.started).toBe(false);
    expect(screen.getByRole("button", { name: "Say a task" })).toBeTruthy();
  });

  it("explains a blocked microphone, silence and other failures", async () => {
    open();
    const mic = await screen.findByRole("button", { name: "Say a task" });
    fireEvent.click(mic);
    FakeRecognition.last!.fail("not-allowed");
    expect(await flashed("Allow the microphone to add tasks by voice")).toBeTruthy();
    fireEvent.click(mic);
    FakeRecognition.last!.fail("no-speech");
    expect(await flashed("Didn't hear anything. Tap the mic and try again")).toBeTruthy();
    fireEvent.click(mic);
    FakeRecognition.last!.fail("network");
    expect(await flashed("Voice input stopped. Try again or type it")).toBeTruthy();
    fireEvent.click(mic);
    FakeRecognition.last!.fail("aborted");
    expect(screen.getByText("Voice input stopped. Try again or type it")).toBeTruthy(); // aborted says nothing new
    FakeRecognition.failStart = true;
    fireEvent.click(mic);
    expect(screen.getByRole("button", { name: "Say a task" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("shows no mic where the browser can't listen", async () => {
    vi.unstubAllGlobals();
    open();
    await screen.findByLabelText("Add a task");
    expect(screen.queryByRole("button", { name: "Say a task" })).toBeNull();
  });
});

describe("tasks", () => {
  it("puts blocks on the timeline in time order, the rest under Any time, and folds finished ones", async () => {
    addGoal("Q4 launch");
    const goal = loadGoals()[0];
    saveTodos(
      [
        todo("Unscheduled", { priority: "low" }),
        todo("Late", { start: 900, tag: "home", due: "2026-11-07", priority: "medium" }),
        todo("Early", { start: 480, duration: 30, priority: "high", goalId: goal.id, due: T, subtasks: [{ id: "s", text: "s", done: true }, { id: "u", text: "u", done: false }] }),
        todo("Done any", { completed: true, doneAt: new Date(2026, 10, 8, 9, 5).getTime() }),
        todo("Done block", { completed: true, start: 420, tag: "health", doneAt: new Date(2026, 10, 8, 7, 50).getTime() }),
        todo("Due later", { due: "2026-11-20" }),
      ],
      T
    );
    open();
    await tasks().findByText("Unscheduled");
    const opens = (list: ReturnType<typeof line>) => list.getAllByRole("button", { name: /^Open “/ }).map((b) => b.getAttribute("aria-label")!.slice(6, -1));
    expect(opens(line())).toEqual(["Early", "Late"]);
    expect(opens(tasks())).toEqual(["Unscheduled", "Due later"]);
    expect(screen.getByRole("button", { name: /^Any time · 2$/ })).toBeTruthy();
    const early = within(line().getByText("Early").closest("li")!);
    expect(early.getByText("8:00")).toBeTruthy();
    for (const [m, icon] of [["30m"], ["High", "flag"], ["due today", "due"], ["Q4 launch", "target"], ["1/2", "checklist"]]) {
      const marker = early.getByText(m);
      if (icon) expect(marker.querySelector(`[data-icon="${icon}"]`)).toBeTruthy();
    }
    const late = within(line().getByText("Late").closest("li")!);
    expect(late.getByText("due Nov 7").className).toContain("text-bf-late");
    expect(late.getByText("Medium")).toBeTruthy();
    expect(late.getByText("Home · 1h")).toBeTruthy();
    expect(tasks().getByText("due Nov 20").className).not.toContain("text-bf-late");
    // Finished ones are one line, which opens to when each was ticked.
    fireEvent.click(line().getByRole("button", { name: "2 done" }));
    expect(opens(line())).toEqual(["Done block", "Done any", "Early", "Late"]);
    expect(within(line().getByText("Done block").closest("li")!).getByText("7:50")).toBeTruthy();
    expect(within(line().getByText("Done any").closest("li")!).getByText("9:05")).toBeTruthy();
    fireEvent.click(line().getByRole("button", { name: "2 done" }));
    expect(line().queryByText("Done any")).toBeNull();
    fireEvent.click(line().getByRole("button", { name: "2 done" }));

    fireEvent.click(line().getByLabelText("Mark “Early” done"));
    expect(loadTodos(T).find((t) => t.id === "Early")!.completed).toBe(true);
    expect(await line().findByRole("button", { name: "3 done" })).toBeTruthy();
    fireEvent.click(line().getByLabelText("Mark “Done any” not done"));
    expect(loadTodos(T).find((t) => t.id === "Done any")!.completed).toBe(false);
  });

  it("shows a repeating task's streak", async () => {
    open();
    await screen.findByLabelText("Add a task");
    add("Meditate daily");
    await waitFor(() => expect(tasks().getByText("Meditate")).toBeTruthy());
    fireEvent.click(tasks().getByLabelText("Mark “Meditate” done"));
    const fold = await waitFor(() => screen.getAllByRole("button", { name: /^1 done/ }).find((b) => line().queryAllByRole("button").includes(b))!);
    fireEvent.click(fold);
    await waitFor(() => expect(screen.getAllByText("1").some((el) => el.querySelector('[data-icon="flame"]'))).toBe(true));
  });

  it("picks up edits made on another device", async () => {
    open();
    await screen.findByLabelText("Add a task");
    act(() => {
      saveTodos([todo("From the phone")], T);
      window.dispatchEvent(new CustomEvent("reel-radar-sync", { detail: { keys: ["planner-2026-11"] } }));
    });
    expect(await tasks().findByText("From the phone")).toBeTruthy();
  });
});

describe("ticking with motion on", () => {
  const motion = () => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("no-preference"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it("draws the check and strikes the text, then moves the row to Done inside a view transition", async () => {
    motion();
    const start = vi.fn((cb: () => void) => cb());
    Object.assign(document, { startViewTransition: start });
    saveTodos([todo("Read"), todo("Walk")], T);
    open();
    const tickRead = await tasks().findByLabelText("Mark “Read” done");
    fireEvent.click(tickRead);
    // For a moment it only looks done: nothing is saved yet.
    expect(tickRead.hasAttribute("data-ticking")).toBe(true);
    expect(tasks().getByText("Read").hasAttribute("data-done")).toBe(true);
    expect(loadTodos(T).find((t) => t.id === "Read")!.completed).toBe(false);
    fireEvent.click(tickRead); // a second tap while it plays does nothing more
    await waitFor(() => expect(loadTodos(T).find((t) => t.id === "Read")!.completed).toBe(true));
    expect(start).toHaveBeenCalledTimes(1);
    expect(tasks().queryByText("Read")).toBeNull();
    expect(screen.queryByTestId("celebration")).toBeNull(); // Walk is still open
  });

  it("sets off a burst on the day's last tick, which clears itself", async () => {
    motion();
    const realSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => realSetTimeout(fn, ms === 1600 ? 50 : ms)) as typeof setTimeout);
    saveTodos([todo("Read", { completed: true, doneAt: Date.now() }), todo("Walk")], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Mark “Walk” done"));
    expect(await screen.findByTestId("celebration")).toBeTruthy();
    await waitFor(() => expect(loadTodos(T).every((t) => t.completed)).toBe(true));
    await waitFor(() => expect(screen.queryByTestId("celebration")).toBeNull());
  });

  it("plays no burst with reduced motion, or on another day", async () => {
    saveTodos([todo("Walk")], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Mark “Walk” done"));
    expect(loadTodos(T)[0].completed).toBe(true); // at once, no animation
    expect(screen.queryByTestId("celebration")).toBeNull();
    cleanup();
    motion();
    saveTodos([todo("Swim")], "2026-11-09");
    open();
    fireEvent.click(await screen.findByLabelText("Next day"));
    fireEvent.click(await tasks().findByLabelText("Mark “Swim” done"));
    await waitFor(() => expect(loadTodos("2026-11-09")[0].completed).toBe(true));
    expect(screen.queryByTestId("celebration")).toBeNull();
  });

  it("bursts when the last task is finished from its focus session", async () => {
    motion();
    saveTodos([todo("Walk", { start: 570, duration: 30 })], T);
    open();
    fireEvent.click(within(await screen.findByRole("region", { name: "Under way" })).getByText("Focus"));
    fireEvent.click(within(await screen.findByRole("region", { name: "Focusing" })).getByText("Finish"));
    expect(await screen.findByTestId("celebration")).toBeTruthy();
  });
});

describe("messages", () => {
  it("can be dismissed", async () => {
    saveTodos([todo("Old", {})], "2026-11-01");
    open();
    fireEvent.click(await screen.findByText("Add all"));
    await flashed("Added 1 task to today");
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(screen.queryByText("Added 1 task to today")).toBeNull();
  });
});
