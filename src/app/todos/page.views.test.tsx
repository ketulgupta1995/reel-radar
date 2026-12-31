// @vitest-environment jsdom
import { SHARED_TEXT_KEY } from "@/lib/books/articleUrl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, createEvent, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { jsonResponse } from "@/test/fixtures";
import { requests, routeFetch } from "@/test/pages";
import { loadChecks } from "@/lib/todos/push";
import { addItem, addList, loadItems } from "@/lib/todos/lists";
import { addGoal, allLogItems, loadGoals, saveEvent, setGoalArchived, setLogRemind, waterGoal } from "@/lib/todos/plannerSettings";
import { addTodo, loadDayLog, loadTodos, saveTodos, updateDayLog } from "@/lib/todos/todos";
import { T, Y, todo, at, open, tasks, line, heading, showTools, flashed, FakeNotification, resetNotifications, weekDrag } from "@/test/planner";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

import PlannerPage from "./page";
import { clearCalendarCache } from "./CalendarLink";

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  fetchMock = routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("laptop Today", () => {
  const media = (xl: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024") || (xl && query.includes("1280")), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const laptop = () => media(false); // from lg
  const wide = () => media(true); // from xl: the left pane has its calendar
  afterEach(() => {
    vi.stubGlobal("matchMedia", undefined);
  });
  const cal = () => within(screen.getByRole("region", { name: "Week calendar" }));

  it("lays the sections out in columns: calendar, heads-up and habits, the day, then Any time; the days strip only below xl", async () => {
    wide();
    saveTodos([todo("Dentist", { due: "2026-11-10" }), todo("Gym", { start: 1080 })], T);
    saveTodos([todo("Old one")], "2026-11-05");
    open();
    await screen.findByLabelText("Add a task");
    expect(screen.getByRole("group", { name: "Days around this one" }).closest(".xl\\:hidden")).toBeTruthy(); // the strip, below xl
    const left = screen.getByRole("region", { name: "Week calendar" }).parentElement!;
    const centre = screen.getByRole("list", { name: "Timeline" }).parentElement!;
    const right = screen.getByRole("region", { name: "Any time" }).closest("aside")!;
    expect(left.contains(screen.getByRole("region", { name: "Heads-up" }))).toBe(true);
    expect(left.contains(screen.getByRole("group", { name: "Log items" }))).toBe(true);
    expect(centre.className).toContain("xl:col-start-2");
    // The check-in, once and in columns, is the first thing on the day; the wrap-up is the last.
    const lines = line().getAllByRole("listitem").filter((li) => li.parentElement === screen.getByRole("list", { name: "Timeline" }));
    const checkIn = screen.getByRole("region", { name: "Check-in" });
    expect(lines[0].contains(checkIn)).toBe(true);
    expect(checkIn.querySelector(".grid-cols-2")).toBeNull(); // one line, not a phone's boxes
    expect(lines.at(-1)!.contains(screen.getByRole("region", { name: "Wrap-up" }))).toBe(true);
    expect(right.className).toContain("xl:col-start-3");
    expect(right.contains(screen.getByLabelText("Add a task"))).toBe(true);
    expect(right.contains(screen.getByRole("region", { name: "Left from earlier" }))).toBe(true);
    expect(right.contains(screen.getByRole("progressbar", { name: "Tasks done" }))).toBe(true);
  });

  it("logs from the check-in, with the drink times under the water, and lists finished tasks and every heads-up line", async () => {
    laptop();
    saveTodos([todo("Read", { completed: true, doneAt: new Date(2026, 10, 8, 8, 34).getTime() }), todo("Tax", { due: "2026-11-09" }), todo("Visa", { due: "2026-11-10" })], T);
    open();
    const check = within(await screen.findByRole("region", { name: "Check-in" }));
    fireEvent.change(check.getByLabelText("Weight in kg"), { target: { value: "70.5" } });
    fireEvent.click(check.getByLabelText("More water"));
    expect(loadDayLog(T)).toMatchObject({ weight: 70.5, water: 250 });
    fireEvent.click(check.getByLabelText("Water details"));
    expect(check.getByLabelText("Drink times").textContent).toContain("9:40 AM 250 ml");
    fireEvent.keyDown(window, { key: "l" });
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Check-in" }));
    expect(line().getByText("Read")).toBeTruthy(); // no fold on a laptop
    expect(line().getByText("8:34")).toBeTruthy();
    expect(screen.getByLabelText(/^Deadline: Tax/)).toBeTruthy();
    expect(screen.getByLabelText(/^Deadline: Visa/)).toBeTruthy();
  });

  it("shows habits as pills, with the count typed in place and finished ones solid", async () => {
    laptop();
    open();
    const group = within(await screen.findByRole("group", { name: "Log items" }));
    fireEvent.click(group.getByRole("button", { name: "Bath" }));
    expect(loadDayLog(T).ticks).toEqual({ bath: { at: 580 } });
    expect(group.getByRole("button", { name: "Bath" }).className).toContain("bg-bf-ink");
    fireEvent.click(group.getByRole("button", { name: /^Walk/ }));
    fireEvent.change(group.getByLabelText("Walk, steps"), { target: { value: "3000" } });
    fireEvent.keyDown(group.getByLabelText("Walk, steps"), { key: "Enter" });
    expect(loadDayLog(T).counts).toEqual({ walk: 3000 });
  });

  it("drags an Any time row onto free time, which opens into times while it's dragged", async () => {
    laptop();
    updateDayLog(T, { wake: "06:00", weight: 70 });
    saveTodos([todo("Dentist"), todo("Call", { start: 720, duration: 30 })], T);
    open();
    const row = (await tasks().findByText("Dentist")).closest("li")!;
    expect(document.querySelector("[data-slot-time]")).toBeNull();
    const data = { dataTransfer: { setData: vi.fn(), getData: () => "Dentist" } };
    fireEvent(row, createEvent.dragStart(row, data));
    const slot = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-slot-time='840']");
      expect(el).toBeTruthy();
      return el!;
    });
    expect(slot.textContent).toBe("2 PM");
    fireEvent(slot, createEvent.dragOver(slot, data));
    expect(slot.className).toContain("bg-gold");
    fireEvent.dragLeave(slot);
    expect(slot.className).not.toContain("bg-gold");
    fireEvent(slot, createEvent.drop(slot, data));
    expect(loadTodos(T).find((t) => t.id === "Dentist")).toMatchObject({ start: 840, duration: 60 });
    await waitFor(() => expect(document.querySelector("[data-slot-time]")).toBeNull());
  });

  it("adds a task in free time with a tap on it", async () => {
    laptop();
    saveTodos([todo("Call", { start: 720, duration: 30 })], T);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Free from 12:30, add a task here" }));
    const box = line().getByLabelText("What's planned at 12:30 PM?");
    fireEvent.change(box, { target: { value: "Tea" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(loadTodos(T).find((t) => t.text === "Tea")).toMatchObject({ start: 750 });
    fireEvent.click(screen.getByRole("button", { name: /^Free until 12:00/ }));
    fireEvent.keyDown(line().getByRole("textbox", { name: /What's planned at/ }), { key: "Escape" });
    expect(loadTodos(T)).toHaveLength(2);
  });

  it("has no week calendar between lg and xl, or on a phone, so those never load its days", async () => {
    addTodo("Stretch", "2026-11-01", "medium", { start: 420, duration: 15 }, true);
    for (const stub of [laptop, () => vi.stubGlobal("matchMedia", undefined)]) {
      stub();
      open();
      await screen.findByLabelText("Add a task");
      expect(screen.queryByRole("region", { name: "Week calendar" })).toBeNull();
      cleanup();
    }
  });

  it("looks at other days without saving repeat copies into them", async () => {
    wide();
    addTodo("Stretch", "2026-11-01", "medium", { start: 420, duration: 15 }, true);
    open();
    await screen.findByRole("region", { name: "Week calendar" });
    fireEvent.click(cal().getByLabelText("Next month"));
    expect(await cal().findByLabelText("Dec 15: 0 of 1 done")).toBeTruthy(); // the repeat counts in the load
    expect(loadTodos("2026-12-15")).toEqual([]); // but nothing is stored for any day looked at
    expect(loadTodos("2026-11-06")).toEqual([]);
  });

  it("shows the week as rows with load, counts and what's due, and opens a day in the centre", async () => {
    wide();
    saveTodos([todo("A", { tag: "work" }), todo("B", { tag: "work", completed: true }), todo("Tax filing", { due: "2026-11-06" })], "2026-11-03");
    saveEvent({ name: "Goa", date: "2026-11-07", emoji: "✈️" });
    open();
    await screen.findByRole("region", { name: "Week calendar" });
    fireEvent.click(cal().getByText("week"));
    expect(cal().getByText("Nov 2 – Nov 8")).toBeTruthy();
    const days = cal().getAllByRole("listitem");
    expect(days).toHaveLength(7);
    expect(days.map((li) => li.textContent!.slice(0, 5))).toEqual(["Mon2", "Tue3", "Wed4", "Thu5", "Fri6", "Sat7", "Sun8"].map((x) => expect.stringContaining(x.slice(0, 3))));
    const row = (label: RegExp) => cal().getByLabelText(label).closest("li")!;
    await waitFor(() => expect(row(/Nov 3/).textContent).toContain("3")); // three tasks
    expect(cal().getByLabelText("Nov 3: 1 of 3 done")).toBeTruthy();
    expect(within(row(/Nov 3/)).getByTestId("load-bar")).toBeTruthy();
    expect(cal().getByLabelText(/Nov 6/).getAttribute("aria-label")).toContain("Tax filing due");
    expect(cal().getByLabelText(/Nov 7/).getAttribute("aria-label")).toContain("✈️ Goa");
    expect(cal().getByLabelText(/Nov 8/).getAttribute("aria-label")).toContain("Weekly review");
    expect(cal().getByLabelText(/Nov 8/).getAttribute("aria-current")).toBe("date"); // the day shown
    fireEvent.click(cal().getByLabelText("Nov 3: 1 of 3 done"));
    expect(await heading("Nov 3")).toBeTruthy();
    expect(cal().getByLabelText("Nov 3: 1 of 3 done").getAttribute("aria-current")).toBe("date");
    expect(tasks().getByText("A")).toBeTruthy();
  });

  it("pages by week with ‹ ›, following the day shown, and pulls a month Today doesn't hold", async () => {
    wide();
    open();
    await screen.findByRole("region", { name: "Week calendar" });
    fireEvent.click(cal().getByText("week"));
    const before = requests(fetchMock, "/api/sync").length;
    fireEvent.click(cal().getByLabelText("Previous week"));
    expect(cal().getByText("Oct 26 – Nov 1")).toBeTruthy();
    await waitFor(() => expect(requests(fetchMock, "/api/sync").length).toBeGreaterThan(before)); // October
    fireEvent.click(cal().getByLabelText("Next week"));
    expect(cal().getByText("Nov 2 – Nov 8")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Next day")); // the week follows the day shown
    expect(await cal().findByText("Nov 9 – Nov 15")).toBeTruthy();
  });

  it("opens on a month grid with the same load colouring, paged by ‹ ›, that opens a day", async () => {
    wide();
    saveTodos([todo("A", { tag: "work" }), todo("B", { tag: "work" }), todo("C")], "2026-11-12");
    open();
    await screen.findByRole("region", { name: "Week calendar" });
    expect(cal().getByRole("group", { name: "Week or month" })).toBeTruthy();
    expect(cal().getByText("November 2026")).toBeTruthy();
    const grid = within(cal().getByRole("grid", { name: "Month" }));
    expect(grid.getAllByRole("button")).toHaveLength(30);
    expect(grid.getByLabelText("Nov 8: nothing planned").getAttribute("aria-current")).toBe("date");
    await waitFor(() => expect(within(grid.getByLabelText("Nov 12: 0 of 3 done")).getAllByTestId("load-bar")).toHaveLength(1));
    const segments = [...(within(grid.getByLabelText("Nov 12: 0 of 3 done")).getByTestId("load-bar").firstElementChild!.children as HTMLCollectionOf<HTMLElement>)];
    expect(segments.map((c) => c.style.width.slice(0, 5))).toEqual(["66.66", "33.33"]); // work, no tag
    fireEvent.click(grid.getByLabelText("Nov 12: 0 of 3 done"));
    expect(await heading("Nov 12")).toBeTruthy();
    fireEvent.click(cal().getByLabelText("Previous month"));
    expect(cal().getByText("October 2026")).toBeTruthy();
    expect(within(cal().getByRole("grid", { name: "Month" })).getAllByRole("button")).toHaveLength(31);
    fireEvent.click(cal().getByLabelText("Next month"));
    fireEvent.click(cal().getByText("week"));
    expect(cal().getByLabelText("Previous week")).toBeTruthy();
  });

  it("lists Left from earlier without a tap, and opens Auto-plan apart from the tools behind ⋯", async () => {
    laptop();
    saveTodos([todo("Old one")], "2026-11-05");
    saveTodos([todo("Write", { duration: 30 })], T);
    open();
    const strip = await screen.findByRole("region", { name: "Left from earlier" });
    await waitFor(() => expect(within(strip).getByText("Old one")).toBeTruthy()); // open without a tap
    // Auto-plan opens the plan; the chips stay behind ⋯.
    fireEvent.click(screen.getByText("Auto-plan"));
    expect(screen.getByRole("region", { name: "Proposed schedule" })).toBeTruthy();
    expect(screen.queryByLabelText("Reminders")).toBeNull();
    fireEvent.click(screen.getByText("Auto-plan"));
    expect(screen.queryByRole("region", { name: "Proposed schedule" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Day tools" }));
    expect(screen.getByLabelText("Reminders")).toBeTruthy();
    fireEvent.click(screen.getByText(/^Templates/));
    expect(screen.getByLabelText("Template name")).toBeTruthy();
  });

  it("keeps Left from earlier closed on a phone until it's opened", async () => {
    saveTodos([todo("Old one")], "2026-11-05");
    open();
    const strip = await screen.findByRole("region", { name: "Left from earlier" });
    expect(within(strip).queryByText("Old one")).toBeNull();
    fireEvent.click(within(strip).getByRole("button", { name: /left from earlier/ }));
    expect(within(strip).getByText("Old one")).toBeTruthy();
  });

  it("has Auto-plan only when there is something to place", async () => {
    saveTodos([todo("Daily", { dailyId: "d1" })], T);
    open();
    await screen.findByLabelText("Add a task");
    expect(screen.queryByText("Auto-plan")).toBeNull();
  });
});

describe("calendar", () => {
  const openCalendar = async () => {
    open();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Planner tabs" })).getByText("Calendar"));
  };
  const row = (date: string) => document.querySelector<HTMLElement>(`[data-day='${date}']`)!;

  it("shows the week as a card a day on a phone: past days summed up, today and later days listed", async () => {
    saveTodos([todo("Gym", { start: 420, completed: true }), todo("Report", { start: 570, tag: "work" }), todo("Loose")], T);
    saveTodos([todo("Missed", { start: 600 })], "2026-11-03");
    saveTodos([todo("Tax filing", { due: "2026-11-12" }), todo("Plan", { start: 540 }), todo("Any", {}), todo("Done", { due: "2026-11-11", completed: true })], "2026-11-10");
    await openCalendar();
    expect(await screen.findByText("Nov 2 – Nov 8")).toBeTruthy();
    expect(screen.getAllByText("4 tasks · 3h planned · 1 done").length).toBeGreaterThan(0);
    expect(within(row(T)).getByText("1/3")).toBeTruthy();
    expect(within(row(T)).getByText("Report")).toBeTruthy();
    expect(within(row(T)).getByText("+ 1 unscheduled")).toBeTruthy();
    expect(row(T).className).toContain("ring-bf-ink");
    expect(within(row("2026-11-03")).getByText("0 of 1 done")).toBeTruthy(); // a past day is summed up
    expect(within(row("2026-11-03")).queryByText("Missed")).toBeNull();
    expect(within(row("2026-11-04")).getByText("Nothing planned")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Next week"));
    expect(await screen.findByText("Nov 9 – Nov 15")).toBeTruthy();
    expect(within(row("2026-11-10")).getByText("Plan")).toBeTruthy();
    expect(within(row("2026-11-10")).getByText("+ 2 unscheduled")).toBeTruthy();
    expect(within(row("2026-11-12")).getByText("Deadline · Tax filing")).toBeTruthy();
    expect(within(row("2026-11-11")).queryByText(/Deadline/)).toBeNull(); // done already
    fireEvent.click(screen.getByLabelText("Previous week"));
    fireEvent.click(within(row("2026-11-03")).getByLabelText(/^Open /));
    expect(await screen.findByText("Tue", { selector: "header div" })).toBeTruthy();
    expect(await heading("Nov 3")).toBeTruthy();
    expect(screen.getByLabelText("Add a task")).toBeTruthy();
  });

  it("moves a dragged block to another day at the same time, or copies it with Ctrl", async () => {
    saveTodos([todo("Report", { start: 570, duration: 90 }), todo("Daily", { dailyId: "d1", start: 420 })], T);
    await openCalendar();
    await screen.findByText("Nov 2 – Nov 8");
    const block = row(T).querySelector<HTMLElement>("[title^='Report']")!;
    const setData = vi.fn();
    fireEvent(block, createEvent.dragStart(block, { dataTransfer: { setData } }));
    expect(setData).toHaveBeenCalledWith("text/todo-date", T);
    weekDrag("dragOver", row("2026-11-05"), "Report", T, { ctrlKey: true });
    expect(row("2026-11-05").className).toContain("ring-gold");
    fireEvent.dragLeave(row("2026-11-05"));
    weekDrag("drop", row("2026-11-05"), "Report", T, { ctrlKey: true });
    expect(await flashed("Copied to Thu, Nov 5, 2026")).toBeTruthy();
    expect(loadTodos("2026-11-05")[0]).toMatchObject({ text: "Report", start: 570 });
    weekDrag("drop", row("2026-11-04"), "Report", T);
    expect(await flashed("Moved to Wed, Nov 4, 2026")).toBeTruthy();
    expect(loadTodos("2026-11-04")[0]).toMatchObject({ text: "Report", start: 570, duration: 90 });
    expect(loadTodos(T).map((t) => t.id)).toEqual(["Daily"]);
    weekDrag("drop", row("2026-11-04"), "Daily", T);
    expect(await flashed(/Repeating tasks stay on their own day/)).toBeTruthy();
    weekDrag("drop", row("2026-11-04"), "gone", T); // nothing to move
    expect(loadTodos("2026-11-04")).toHaveLength(1);
  });

  it("shows seven columns on a laptop: drop at a time, into To do, resize, tick and open", async () => {
    saveTodos([todo("Report", { start: 570, duration: 60 }), ...["A", "B", "C", "D", "E"].map((x) => todo(x))], T);
    await openCalendar();
    await screen.findByText("Nov 2 – Nov 8");
    const column = document.querySelector<HTMLElement>(`[data-day-column='2026-11-06']`)!;
    column.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    weekDrag("dragOver", column, "Report", T, { clientY: 64 * 14 });
    expect(within(column).getByText("2 PM")).toBeTruthy();
    weekDrag("dragOver", column, "Report", T, { clientY: 64 * 14, altKey: true });
    expect(within(column).getByText(/Copy ·/)).toBeTruthy();
    fireEvent.dragLeave(column);
    weekDrag("drop", column, "Report", T, { clientY: 64 * 14 });
    expect(loadTodos("2026-11-06")[0]).toMatchObject({ text: "Report", start: 840 });
    const strip = document.querySelector<HTMLElement>(`[data-todo-strip='2026-11-07']`)!;
    weekDrag("dragOver", strip, "Report", "2026-11-06");
    fireEvent.dragLeave(strip);
    weekDrag("drop", strip, "Report", "2026-11-06");
    expect(loadTodos("2026-11-07")[0].start).toBeUndefined();
    // Today's To do strip holds them all and scrolls inside its fixed height.
    const todayStrip = document.querySelector<HTMLElement>(`[data-todo-strip='${T}']`)!;
    expect(within(todayStrip).getAllByText(/^[A-E]$/)).toHaveLength(5);
    expect(todayStrip.className).toContain("overflow-y-auto");
    const chip = within(todayStrip).getByText("A");
    const setData = vi.fn();
    fireEvent(chip, createEvent.dragStart(chip, { dataTransfer: { setData } }));
    expect(setData).toHaveBeenCalledWith("text/todo-id", "A");

    saveTodos([todo("Block", { start: 600, duration: 60 })], "2026-11-05");
    fireEvent.click(screen.getByLabelText("Next week"));
    fireEvent.click(screen.getByLabelText("Previous week"));
    const block = await waitFor(() => document.querySelector<HTMLElement>("[data-block='Block']")!);
    fireEvent.click(within(block).getByLabelText("Mark “Block” done"));
    expect(loadTodos("2026-11-05")[0].completed).toBe(true);
    act(() => void within(block).getByTestId("resize-handle").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 0 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 32 })));
    expect(within(block).getByText("10 AM – 11:30 AM")).toBeTruthy();
    fireEvent(block, createEvent.dragStart(block, { dataTransfer: { setData: vi.fn() } }));
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(loadTodos("2026-11-05")[0].duration).toBe(90);
    fireEvent.click(within(document.querySelector<HTMLElement>(`[data-todo-strip='${T}']`)!).getByText("E")); // drawn afresh after the week changed
    expect(await heading("Today")).toBeTruthy();
  });

  it("marks deadlines in the To do strip, including ones planned on another day", async () => {
    saveTodos([todo("Tax filing", { due: "2026-11-05" }), todo("Visa", { due: "2026-11-06", start: 600 })], "2026-11-05");
    await openCalendar();
    await screen.findByText("Nov 2 – Nov 8");
    const strip = (d: string) => within(document.querySelector<HTMLElement>(`[data-todo-strip='${d}']`)!);
    expect(document.querySelector('[data-icon="due"]')).toBeTruthy();
    expect(strip("2026-11-05").getByTitle(/Tax filing · due Nov 5/)).toBeTruthy();
    fireEvent.click(strip("2026-11-06").getByText("Visa due"));
    expect(await heading("Nov 6")).toBeTruthy();
  });

  it("opens a day from a column's header, a block or a chip", async () => {
    saveTodos([todo("Block", { start: 600 }), todo("Chip")], "2026-11-04");
    await openCalendar();
    const header = (await screen.findAllByLabelText("Open Wed, Nov 4, 2026")).find((b) => b.className.includes("rounded-t"))!;
    fireEvent.click(header);
    expect(await heading("Nov 4")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Calendar"));
    fireEvent.click(await waitFor(() => document.querySelector<HTMLElement>("[data-block='Block']")!));
    expect(await heading("Nov 4")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Calendar"));
    fireEvent.click(within(await waitFor(() => document.querySelector<HTMLElement>("[data-todo-strip='2026-11-04']")!)).getByText("Chip"));
    expect(await heading("Nov 4")).toBeTruthy();
  });

  it("shows the month as a heatmap with each day's log score, and a table", async () => {
    saveTodos([todo("a", { completed: true }), todo("b", { completed: true }), todo("c")], "2026-11-03");
    saveTodos(Array.from({ length: 8 }, (_, i) => todo(`d${i}`, { completed: true })), T);
    updateDayLog("2026-11-03", { ticks: { bath: {}, brush: {} }, counts: { walk: 4000 } });
    await openCalendar();
    fireEvent.click(await screen.findByRole("button", { name: "month" }));
    expect(await screen.findByText("November 2026")).toBeTruthy();
    expect(screen.getByText("10", { selector: "div" })).toBeTruthy(); // finished this month
    expect(screen.getByText("of 30")).toBeTruthy();
    expect(screen.getByText("Nov 8", { selector: "div" })).toBeTruthy(); // best day
    const third = screen.getByLabelText("Nov 3: 2 of 3 tasks finished, log 3 of 7");
    expect(third.textContent).toContain("3/7");
    expect(third.className).toContain("bg-gold/25");
    expect(screen.getByLabelText("Nov 8: 8 of 8 tasks finished").className).toContain("bg-gold ");
    expect(screen.getByLabelText("Nov 20: nothing planned").className).toContain("opacity-60");
    expect(screen.getByText("View as table")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3); // header, Nov 3, Nov 8
    fireEvent.click(screen.getByLabelText("Next month"));
    expect(await screen.findByText("December 2026")).toBeTruthy();
    expect(screen.getByText("nothing finished yet")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Previous month"));
    fireEvent.click(await screen.findByLabelText("Nov 3: 2 of 3 tasks finished, log 3 of 7"));
    expect(await heading("Nov 3")).toBeTruthy();
  });

  it("W and M open the week and month and, again, go back; arrows step by the view", async () => {
    open();
    await heading("Today");
    fireEvent.keyDown(window, { key: "w" });
    expect(await screen.findByText("Nov 2 – Nov 8")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByText("Nov 9 – Nov 15")).toBeTruthy();
    fireEvent.keyDown(window, { key: "m" });
    expect(await screen.findByText("November 2026")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByText("December 2026")).toBeTruthy();
    fireEvent.keyDown(window, { key: "m" });
    expect(await screen.findByLabelText("Add a task")).toBeTruthy();
    fireEvent.keyDown(window, { key: "t" });
    fireEvent.keyDown(window, { key: "w" });
    fireEvent.keyDown(window, { key: "w" });
    expect(await heading("Today")).toBeTruthy();
  });
});

describe("plans", () => {
  const openPlans = async () => {
    open();
    fireEvent.click(within(await screen.findByRole("navigation", { name: "Planner tabs" })).getByText("Plans"));
  };

  it("on a Sunday, puts the weekly review on top; finishing it clears the tab's dot", async () => {
    await openPlans();
    const card = within(await screen.findByRole("region", { name: "Weekly review" }));
    expect(card.getByText("Weekly review is ready")).toBeTruthy();
    expect(card.getByText(/Look back on Nov 2 – Nov 8/)).toBeTruthy();
    fireEvent.click(card.getByText("Start review"));
    expect(screen.getByText("Weekly review")).toBeTruthy();
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Arrange it in the week view →"));
    expect(await screen.findByText("Nov 2 – Nov 8")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Plans"));
    fireEvent.click(screen.getByText("Next")); // back on the review, from its first step
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Finish review"));
    expect(loadDayLog(T).reviewedAt).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Back to Plans"));
    await waitFor(() => expect(screen.queryByLabelText("Weekly review is ready")).toBeNull());
    expect(screen.queryByRole("region", { name: "Weekly review" })).toBeNull();
    fireEvent.click(screen.getByText("Weekly review →")); // any day, from the link
    fireEvent.click(screen.getByText("‹ Plans"));
    expect(screen.getByRole("group", { name: "Plans view" })).toBeTruthy();
  });

  it("switches between goals and lists, and a goal's next step opens its day", async () => {
    addGoal("Run");
    saveTodos([todo("Shoes", { goalId: loadGoals()[0].id })], "2026-11-10");
    addList("Wishlist", "🎧");
    await openPlans();
    fireEvent.click(await screen.findByRole("button", { name: /^Next: Shoes/ }));
    expect(await heading("Nov 10")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Plans"));
    fireEvent.click(screen.getByRole("button", { name: "lists" }));
    expect(await screen.findByRole("list", { name: "All lists" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "events" }));
    expect(await screen.findByLabelText("Event name")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "goals" }));
    expect(screen.getByRole("button", { name: "New goal" })).toBeTruthy();
  });

  it("opens on All, with goals, lists and Coming up stacked, and tapping the tab again goes back to All", async () => {
    addGoal("Run");
    addList("Wishlist", "🎧");
    await openPlans();
    expect(screen.getByRole("button", { name: "all" }).getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByRole("heading", { name: "Run" })).toBeTruthy();
    expect(await screen.findByRole("list", { name: "All lists" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Coming up" })).toBeTruthy();
    expect(screen.getByLabelText("Event name")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "lists" }));
    expect(screen.queryByRole("region", { name: "Goals" })).toBeNull();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Plans"));
    expect(screen.getByRole("button", { name: "all" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("on a laptop, shows one section at a time with its count, the review banner on top, and a link to the next event", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    try {
      addGoal("Run");
      addList("Wishlist", "🎧");
      saveEvent({ name: "Goa", date: "2026-11-20" });
      await openPlans();
      const tab = (name: RegExp) => within(screen.getByRole("group", { name: "Plans view" })).getByRole("button", { name });
      expect(await screen.findByRole("heading", { name: "Run" })).toBeTruthy();
      expect(tab(/goals 1/i).getAttribute("aria-pressed")).toBe("true"); // "All" is Goals here
      expect(screen.getByRole("region", { name: "Weekly review" })).toBeTruthy(); // a Sunday
      expect(screen.queryByRole("list", { name: "All lists" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /^Next event: Goa/ }));
      expect(tab(/events 1/i).getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByRole("heading", { name: "Goa" })).toBeTruthy();
      fireEvent.click(tab(/lists 1/i));
      expect(await screen.findByRole("list", { name: "All lists" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "New list" }));
      fireEvent.change(screen.getByLabelText("List name"), { target: { value: "Gifts" } });
      fireEvent.click(screen.getByText("Create"));
      expect(tab(/lists 2/i)).toBeTruthy();
      expect(screen.getByRole("heading", { name: /Gifts/ })).toBeTruthy();
    } finally {
      vi.stubGlobal("matchMedia", undefined);
    }
  });

  it("keeps an archived goal out of the heads-up and the add box, and Search opens it under Archived", async () => {
    addGoal("Old aim");
    addGoal("Shelved");
    addGoal("Live");
    const [old, shelved] = loadGoals();
    setGoalArchived(old.id, true);
    setGoalArchived(shelved.id, true);
    saveTodos([todo("Linked", { goalId: old.id })], T);
    open();
    await heading("Today");
    expect(await screen.findByLabelText("Goal with no next step: Live")).toBeTruthy();
    expect(screen.queryByLabelText("Goal with no next step: Shelved")).toBeNull();
    fireEvent.change(screen.getByLabelText("Add a task"), { target: { value: "Step" } });
    const picker = () => [...(screen.getByLabelText("Add to") as HTMLSelectElement).options].map((o) => o.textContent);
    await waitFor(() => expect(picker()).toContain("Goal · Live"));
    expect(picker().some((o) => /Old aim|Shelved/.test(o!))).toBe(false);
    // Task details keep the task's own (archived) goal, but offer no other archived one.
    fireEvent.click(screen.getAllByLabelText("Open “Linked”")[0]);
    const goals = [...(within(screen.getByRole("dialog", { name: "Task details" })).getByLabelText("Goal") as HTMLSelectElement).options].map((o) => o.textContent);
    expect(goals).toContain("Old aim");
    expect(goals).toContain("Live");
    expect(goals).not.toContain("Shelved");
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByLabelText("Search the planner"));
    fireEvent.change(screen.getByLabelText("Search the whole planner"), { target: { value: "old aim" } });
    expect(screen.getByText("Archived")).toBeTruthy();
    fireEvent.click(screen.getByText("Old aim").closest("button")!);
    expect(await screen.findByText("Archived · 2")).toBeTruthy();
    expect(screen.getByLabelText("Unarchive “Old aim”")).toBeTruthy();
  });
});

describe("links into the planner", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("opens a linked day, ignores a bad one, and clears the address", async () => {
    window.history.replaceState(null, "", "/todos?date=2026-11-20");
    const first = open();
    expect(await heading("Nov 20")).toBeTruthy();
    expect(window.location.search).toBe("");
    first.unmount();
    window.history.replaceState(null, "", "/todos?date=2026-13-45");
    open();
    expect(await heading("Today")).toBeTruthy();
  });

  it("opens a linked list item in Plans", async () => {
    const list = addList("Gifts", "🎁");
    const item = addItem(list.id, "Scarf");
    window.history.replaceState(null, "", `/todos?list=${list.id}&item=${item.id}`);
    open();
    expect(await screen.findByRole("heading", { name: /Gifts/ })).toBeTruthy();
    expect(screen.getByLabelText("Item text")).toBeTruthy(); // the item is open
    expect(window.location.search).toBe("");
  });

  const share = (text: string) => window.history.replaceState(null, "", `/todos?${new URLSearchParams({ shared_text: text, shared_url: "" })}`);
  const sheet = () => within(screen.getByRole("dialog", { name: "Where should this go?" }));

  it("asks where a share goes and sends it to the list picked", async () => {
    const list = addList("Watch later", "🎬");
    const q = new URLSearchParams({ shared_title: "Funny reel", shared_text: "Funny reel https://instagram.com/reel/abc", shared_url: "" });
    window.history.replaceState(null, "", `/todos?${q}`);
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("Funny reel https://instagram.com/reel/abc"));
    expect(window.location.search).toBe("");
    expect(sheet().getByTestId("shared-text").textContent).toBe("Funny reel https://instagram.com/reel/abc");
    fireEvent.click(await sheet().findByRole("button", { name: /Watch later/ }));
    expect(screen.queryByRole("dialog", { name: "Where should this go?" })).toBeNull();
    expect(document.activeElement).toBe(input);
    expect((screen.getByLabelText("Add to") as HTMLSelectElement).value).toBe(`list:${list.id}`);
    fireEvent.submit(input);
    expect(loadItems(list.id)[0]).toMatchObject({ text: "Funny reel", link: "https://instagram.com/reel/abc" });
  });

  it("offers to read a shared web link aloud in Books, and not for shared text without one", async () => {
    share("Long read https://example.com/story");
    const { unmount } = open();
    const books = await sheet().findByRole("link", { name: "Read aloud in Books" });
    expect(books.getAttribute("href")).toBe(`/books?article=${encodeURIComponent("https://example.com/story")}`);
    unmount();
    share("Just a thought");
    open();
    await sheet().findByRole("button", { name: "Tomorrow" });
    expect(sheet().queryByRole("link", { name: "Read aloud in Books" })).toBeNull();
  });

  it("hands shared text to Books whole, with its line breaks and not in the address", async () => {
    const text = `First paragraph.\n\n${"A long second one. ".repeat(60)}`.trim();
    window.history.replaceState(null, "", `/todos?${new URLSearchParams({ shared_title: "My notes", shared_text: text })}`);
    open();
    const books = await sheet().findByRole("link", { name: "Read this text aloud in Books" });
    expect(books.getAttribute("href")).toBe("/books");
    books.addEventListener("click", (e) => e.preventDefault()); // jsdom can't navigate
    fireEvent.click(books);
    expect(JSON.parse(sessionStorage.getItem(SHARED_TEXT_KEY)!)).toEqual({ title: "My notes", text });
    sessionStorage.clear();
  });

  it("sends a share to tomorrow, then the box goes back to the day shown", async () => {
    share("Read article https://example.com/a");
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.click(await sheet().findByRole("button", { name: "Tomorrow" }));
    expect(input.placeholder).toMatch(/^Add a task to Tomorrow/);
    expect((screen.getByLabelText("Add to") as HTMLSelectElement).value).toBe("day:2026-11-09");
    fireEvent.submit(input);
    await waitFor(() => expect(loadTodos("2026-11-09")[0]).toMatchObject({ text: "Read article https://example.com/a" }));
    expect(loadTodos(T)).toEqual([]);
    expect((screen.getByLabelText("Add to") as HTMLSelectElement).value).toBe("day");
  });

  it("sends a share to a picked day, the day shown, or a goal", async () => {
    addGoal("Learn Spanish");
    const goal = loadGoals()[0];
    share("Spanish video");
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.change(await sheet().findByLabelText("Pick a day"), { target: { value: "2026-11-20" } });
    fireEvent.submit(input);
    await waitFor(() => expect(loadTodos("2026-11-20")[0]).toMatchObject({ text: "Spanish video" }));

    cleanup();
    share("Spanish video");
    open();
    await screen.findByLabelText("Add a task");
    fireEvent.change(await sheet().findByLabelText("Pick a day"), { target: { value: T } }); // the day shown: no extra option
    expect((screen.getByLabelText("Add to") as HTMLSelectElement).value).toBe("day");

    cleanup();
    share("Spanish video");
    open();
    const box = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.click(await sheet().findByRole("button", { name: /Learn Spanish/ }));
    fireEvent.submit(box);
    expect(loadTodos(T)[0]).toMatchObject({ text: "Spanish video", goalId: goal.id });
  });

  it("closing the sheet or picking the day shown leaves the share in the box for the day", async () => {
    share("Call Ravi");
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.click((await sheet().findAllByRole("button", { name: "Close" }))[1]);
    expect(screen.queryByRole("dialog", { name: "Where should this go?" })).toBeNull();
    expect(input.value).toBe("Call Ravi");

    cleanup();
    share("Call Ravi");
    open();
    const box = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    fireEvent.click(await sheet().findByRole("button", { name: "Today" }));
    fireEvent.submit(box);
    expect(loadTodos(T)[0]).toMatchObject({ text: "Call Ravi" });
  });

  it("ignores an empty share", async () => {
    window.history.replaceState(null, "", "/todos?shared_text=%20&shared_url=");
    open();
    const input = (await screen.findByLabelText("Add a task")) as HTMLInputElement;
    expect(input.value).toBe("");
    expect(screen.queryByRole("dialog", { name: "Where should this go?" })).toBeNull();
    expect(window.location.search).toBe("");
  });
});

describe("settings", () => {
  const bar = () => within(screen.getByRole("navigation", { name: "Planner tabs" }));
  const openMore = async (item?: string) => {
    open();
    await heading("Today");
    fireEvent.click(screen.getByLabelText("Settings"));
    if (item) fireEvent.click(menuItem(item));
  };
  const back = () => fireEvent.click(screen.getByText("‹ Settings"));
  const menuItem = (name: string) => within(screen.getByRole("navigation", { name: "Settings screens" })).getByRole("button", { name: new RegExp(`^${name}`) });

  it("lists each screen under Your day and Your data, opens it, and goes back by the link or a tab", async () => {
    await openMore();
    expect(menuItem("Reminders").textContent).toContain("Off");
    const menu = within(screen.getByRole("navigation", { name: "Settings screens" }));
    expect(menu.getByText("Your day")).toBeTruthy();
    expect(menu.getByText("Your data")).toBeTruthy();
    expect(menu.queryByRole("button", { name: /^Stats/ })).toBeNull(); // Stats is a tab now
    for (const name of ["Habits & day log", "Tags", "Day templates", "Reminders", "Sync", "Backup", "Bin", "Appearance"]) {
      fireEvent.click(menuItem(name));
      expect(screen.getByRole("heading", { name })).toBeTruthy();
      back();
    }
    fireEvent.click(menuItem("Tags"));
    fireEvent.click(bar().getByText("Today"));
    expect(screen.queryByRole("navigation", { name: "Settings screens" })).toBeNull();
    expect(screen.getByLabelText("Add a task")).toBeTruthy();
  });

  it("shows the Google sign-in and the iCal address on the Google Calendar screen", async () => {
    await openMore("Google Calendar");
    expect(screen.getByRole("heading", { name: "Google Calendar" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Connect Google" })).toBeTruthy();
    expect(await screen.findByLabelText("Client ID")).toBeTruthy();
    expect(await screen.findByLabelText("Secret address in iCal format")).toBeTruthy();
  });

  it("opens from the gear on every tab, adds a #settings history entry, and closes with Back, ‹, the gear and Esc", async () => {
    open();
    await heading("Today");
    const menu = () => screen.queryByRole("navigation", { name: "Settings screens" });
    for (const [tab, hash] of [["Calendar", "#calendar"], ["Plans", "#plans"], ["Stats", "#stats"], ["Today", ""]]) {
      fireEvent.click(bar().getByText(tab));
      expect(window.location.hash).toBe(hash);
      fireEvent.click(screen.getByLabelText("Settings"));
      expect(menu()).toBeTruthy();
      expect(window.location.hash).toBe("#settings");
      expect(screen.getByLabelText("Settings").getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(screen.getByLabelText("Settings"));
      await waitFor(() => expect(window.location.hash).toBe(hash));
      expect(menu()).toBeNull();
    }
    // The phone's Back gesture.
    fireEvent.click(screen.getByLabelText("Settings"));
    window.history.back();
    await waitFor(() => expect(menu()).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe(""));
    // The ‹ Back button on the menu.
    fireEvent.click(screen.getByLabelText("Settings"));
    fireEvent.click(screen.getByText("‹ Back"));
    await waitFor(() => expect(menu()).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe(""));
    // Esc, on the laptop; the day keys don't move the day meanwhile.
    fireEvent.click(screen.getByLabelText("Settings"));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(menu()).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(menu()).toBeNull());
    await waitFor(() => expect(window.location.hash).toBe(""));
    expect(await heading("Today")).toBeTruthy();
  });

  it("opens Today, not Settings, on a reload with #settings in the address", async () => {
    window.history.replaceState(null, "", "#settings");
    open();
    await heading("Today");
    expect(screen.queryByRole("navigation", { name: "Settings screens" })).toBeNull();
    expect(window.location.hash).toBe("");
  });

  it("has Log out at the bottom of the menu", async () => {
    await openMore();
    const called = vi.fn();
    vi.stubGlobal("fetch", async (url: string) => {
      called(url);
      return new Response("{}");
    });
    const loc = window.location;
    Object.defineProperty(window, "location", { value: { href: "", hash: "#settings", search: "", pathname: "/todos" }, configurable: true, writable: true });
    fireEvent.click(screen.getByText("Log out"));
    await waitFor(() => expect(called).toHaveBeenCalledWith("/api/auth/logout"));
    Object.defineProperty(window, "location", { value: loc, configurable: true, writable: true });
  });

  it("chooses System, Light or Dark, sets data-theme on the wrapper and keeps it per device", async () => {
    const wrap = document.createElement("div");
    wrap.className = "bf";
    document.body.append(wrap);
    open();
    await heading("Today");
    fireEvent.click(screen.getByLabelText("Settings"));
    const theme = () => within(screen.getByRole("group", { name: "Theme" }));
    expect(theme().getByText("System").closest("button")!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(theme().getByText("Dark"));
    expect(wrap.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem("reel-radar-planner-theme")).toBe("dark");
    expect(theme().getByText("Dark").closest("button")!.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(theme().getByText("Light"));
    expect(wrap.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("reel-radar-planner-theme")).toBe("light");
    fireEvent.click(theme().getByText("System"));
    expect(wrap.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem("reel-radar-planner-theme")).toBeNull();
    // A saved choice is read after the first render, on every tab.
    localStorage.setItem("reel-radar-planner-theme", "dark");
    cleanup();
    open();
    await waitFor(() => expect(wrap.getAttribute("data-theme")).toBe("dark"));
    wrap.remove();
  });

  it("renders the first frame as System whatever is saved, so hydration matches", () => {
    localStorage.setItem("reel-radar-planner-theme", "dark");
    const html = renderToString(<PlannerPage />);
    expect(html).not.toContain("data-theme");
  });

  it("shows stats as a tab, with the review and today a tap away", async () => {
    open();
    await heading("Today");
    fireEvent.click(bar().getByText("Stats"));
    expect(screen.getByRole("heading", { name: "Stats" })).toBeTruthy();
    expect(await screen.findByText("Habits", { selector: "h3" })).toBeTruthy();
    const tasks = () => fireEvent.click(within(screen.getByRole("group", { name: "Section" })).getByText("Tasks"));
    tasks();
    fireEvent.click(screen.getByText("Plan your day"));
    expect(await screen.findByLabelText("Add a task")).toBeTruthy();
    saveTodos([todo("Taxes", { carriedFrom: "2026-11-04", postponed: 2 })], T);
    fireEvent.click(bar().getByText("Stats"));
    await screen.findByRole("group", { name: "Section" });
    tasks();
    fireEvent.click(await screen.findByText(/in the weekly review/));
    expect(await screen.findByRole("list", { name: "Steps" })).toBeTruthy();
  });

  it("adds, renames, reorders and removes day log items, and Today follows", async () => {
    await openMore("Habits & day log");
    fireEvent.change(screen.getByLabelText("Rename Med 1"), { target: { value: "Metformin" } });
    fireEvent.blur(screen.getByLabelText("Rename Med 1"));
    fireEvent.change(await screen.findByLabelText("New log item"), { target: { value: "Pushups" } });
    fireEvent.change(screen.getByLabelText("Kind of item"), { target: { value: "number" } });
    fireEvent.submit(screen.getByLabelText("New log item"));
    expect(await screen.findByLabelText("Rename Pushups")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("New log item"), { target: { value: "Reading" } });
    fireEvent.change(screen.getByLabelText("Kind of item"), { target: { value: "min" } });
    fireEvent.submit(screen.getByLabelText("New log item"));
    expect(await screen.findByLabelText("Rename Reading")).toBeTruthy();
    expect(allLogItems().find((i) => i.label === "Reading")).toMatchObject({ kind: "number", unit: "min" });
    expect((screen.getByLabelText("New log item") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Move Bath up") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Move Reading down") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Move Brush up"));
    fireEvent.click(await screen.findByLabelText("Move Bath down"));
    fireEvent.click(screen.getByLabelText("Move Bath down"));
    fireEvent.click(screen.getByLabelText("Remove Yoga"));
    await waitFor(() => expect(screen.queryByLabelText("Rename Yoga")).toBeNull());
    // Refused names keep the old one.
    fireEvent.change(screen.getByLabelText("New log item"), { target: { value: "bath" } });
    fireEvent.submit(screen.getByLabelText("New log item"));
    expect(await flashed("There's already a bath item")).toBeTruthy();
    const walk = screen.getByLabelText("Rename Walk") as HTMLInputElement;
    fireEvent.change(walk, { target: { value: "" } });
    fireEvent.keyDown(walk, { key: "Enter" });
    fireEvent.blur(walk);
    expect(await flashed("Give the item a name")).toBeTruthy();
    expect(walk.value).toBe("Walk");

    fireEvent.click(bar().getByText("Today"));
    const names = within(await screen.findByRole("group", { name: "Log items" })).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent);
    const joined = names.join("|");
    expect(joined.indexOf("Brush")).toBeLessThan(joined.indexOf("Stools"));
    expect(joined).toContain("Metformin");
    expect(joined).not.toContain("Yoga");
  });

  it("gives a habit a reminder time, shown on Today, and reminds at it", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    localStorage.setItem("reel-radar-reminder-lead", "5");
    await openMore("Habits & day log");
    const yoga = () => allLogItems().find((i) => i.id === "yoga")!;
    fireEvent.click(await screen.findByLabelText("Target for Yoga"));
    fireEvent.change(screen.getByLabelText("Reminder time for Yoga"), { target: { value: "19:00" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText(/reminds at 7 PM/)).toBeTruthy();
    expect(yoga().remindAt).toBe(1140);
    expect(screen.queryByText(/Reminders are off on this device/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Target for Yoga"));
    fireEvent.click(screen.getByLabelText("No reminder for Yoga"));
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(yoga().remindAt).toBeUndefined());
    fireEvent.change(screen.getByLabelText("Reminder time for Water"), { target: { value: "18:00" } });
    expect(await screen.findByLabelText("No reminder for Water")).toBeTruthy();
    cleanup();
    setLogRemind("yoga", 580); // it is 9:40 now
    open();
    await waitFor(() => expect(FakeNotification.sent.map((n) => n.title)).toContain("Yoga"));
    expect(within(await screen.findByRole("group", { name: "Log items" })).getByText("9:40 AM")).toBeTruthy();
  });

  it("sets habit targets and the water goal", async () => {
    await openMore("Habits & day log");
    const target = (name: string) => allLogItems().find((i) => i.label === name)!.target;
    // Times a week for a tick, refusing more than seven.
    fireEvent.click(await screen.findByLabelText("Target for Yoga"));
    fireEvent.change(screen.getByLabelText("Kind of target for Yoga"), { target: { value: "week" } });
    fireEvent.change(screen.getByLabelText("Times a week for Yoga"), { target: { value: "9" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await flashed(/1 to 7/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Times a week for Yoga"), { target: { value: "4" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Target: 4× a week")).toBeTruthy();
    expect(target("Yoga")).toEqual({ kind: "week", n: 4 });
    // Chosen days for a tick.
    fireEvent.click(screen.getByLabelText("Target for Bath"));
    fireEvent.change(screen.getByLabelText("Kind of target for Bath"), { target: { value: "daily" } });
    const days = within(screen.getByRole("group", { name: "Days for Bath" }));
    expect(days.getByText("every day")).toBeTruthy();
    fireEvent.click(days.getByText("Wed"));
    fireEvent.click(days.getByText("Mon"));
    fireEvent.click(days.getByText("Fri"));
    fireEvent.click(days.getByText("Fri"));
    expect(days.getByText("Mon Wed")).toBeTruthy();
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Target: Mon Wed")).toBeTruthy();
    // An amount for a number, with its unit.
    fireEvent.click(screen.getByLabelText("Target for Walk"));
    fireEvent.change(screen.getByLabelText("Kind of target for Walk"), { target: { value: "daily" } });
    expect(within(screen.getByRole("group", { name: "Target for Walk" })).getByText("steps")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Amount for Walk"), { target: { value: "8000" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Target: 8,000 steps a day")).toBeTruthy();
    // Taking a target away, and Cancel.
    fireEvent.click(screen.getByText("Target: 4× a week"));
    expect((screen.getByLabelText("Times a week for Yoga") as HTMLInputElement).value).toBe("4");
    fireEvent.change(screen.getByLabelText("Kind of target for Yoga"), { target: { value: "none" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(target("Yoga")).toBeUndefined());
    fireEvent.click(screen.getByText("Target: Mon Wed"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText("Target: Mon Wed")).toBeTruthy();

    // Switching how an item is tracked: Yoga from a tick to minutes with a daily target, Walk's unit, and back.
    const item = (name: string) => allLogItems().find((i) => i.label === name)!;
    fireEvent.click(screen.getByLabelText("Target for Yoga"));
    expect(screen.queryByLabelText("Unit for Yoga")).toBeNull();
    fireEvent.change(screen.getByLabelText("Kind of target for Yoga"), { target: { value: "week" } });
    fireEvent.change(screen.getByLabelText("How to track Yoga"), { target: { value: "min" } });
    expect((screen.getByLabelText("Kind of target for Yoga") as HTMLSelectElement).value).toBe("none"); // no "times a week" for a number
    fireEvent.change(screen.getByLabelText("Kind of target for Yoga"), { target: { value: "daily" } });
    expect(within(screen.getByRole("group", { name: "Target for Yoga" })).getByText("min")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Amount for Yoga"), { target: { value: "20" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Target: 20 min a day")).toBeTruthy();
    expect(item("Yoga")).toMatchObject({ kind: "number", unit: "min", target: { kind: "daily", n: 20 } });
    fireEvent.click(screen.getByText("Target: 8,000 steps a day"));
    fireEvent.change(screen.getByLabelText("Unit for Walk"), { target: { value: "km" } });
    fireEvent.change(screen.getByLabelText("Amount for Walk"), { target: { value: "5" } });
    fireEvent.click(screen.getByText("Save"));
    expect(await screen.findByText("Target: 5 km a day")).toBeTruthy();
    fireEvent.click(screen.getByText("Target: 20 min a day"));
    fireEvent.change(screen.getByLabelText("How to track Yoga"), { target: { value: "tick" } });
    expect((screen.getByLabelText("Kind of target for Yoga") as HTMLSelectElement).value).toBe("daily"); // a daily target fits both
    fireEvent.change(screen.getByLabelText("How to track Yoga"), { target: { value: "number" } });
    fireEvent.change(screen.getByLabelText("Kind of target for Yoga"), { target: { value: "atMost" } });
    fireEvent.change(screen.getByLabelText("How to track Yoga"), { target: { value: "tick" } });
    expect((screen.getByLabelText("Kind of target for Yoga") as HTMLSelectElement).value).toBe("none");
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(item("Yoga").kind).toBe("tick"));
    expect(item("Yoga").target).toBeUndefined();

    // The water goal, in litres.
    const goal = screen.getByLabelText("Water goal in litres") as HTMLInputElement;
    expect(goal.value).toBe("2.5");
    fireEvent.change(goal, { target: { value: "3" } });
    fireEvent.keyDown(goal, { key: "Enter" });
    fireEvent.blur(goal);
    expect(waterGoal()).toBe(3000);
    fireEvent.change(goal, { target: { value: "20" } });
    fireEvent.blur(goal);
    expect(await flashed(/0.25 to 10 L/)).toBeTruthy();
    expect(goal.value).toBe("3");
    fireEvent.change(goal, { target: { value: "" } });
    fireEvent.blur(goal);
    expect(await flashed("Give the goal in litres")).toBeTruthy();
    fireEvent.blur(goal); // unchanged: nothing to save
    expect(waterGoal()).toBe(3000);
  });

  it("adds, renames and removes tags, refusing a duplicate", async () => {
    await openMore("Tags");
    fireEvent.change(screen.getByLabelText("New tag"), { target: { value: "Deep work" } });
    fireEvent.submit(screen.getByLabelText("New tag"));
    expect(await screen.findByLabelText("Rename Deep work")).toBeTruthy();
    expect((screen.getByLabelText("New tag") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("New tag"), { target: { value: "home" } });
    fireEvent.submit(screen.getByLabelText("New tag"));
    expect(await flashed("There's already a home tag")).toBeTruthy();
    const work = screen.getByLabelText("Rename Work") as HTMLInputElement;
    fireEvent.change(work, { target: { value: "Job" } });
    fireEvent.keyDown(work, { key: "Enter" });
    fireEvent.blur(work);
    expect(await screen.findByLabelText("Rename Job")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Rename Job"), { target: { value: "Home" } });
    fireEvent.blur(screen.getByLabelText("Rename Job"));
    expect(await flashed("There's already a Home tag")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Remove Job"));
    await waitFor(() => expect(screen.queryByLabelText("Rename Job")).toBeNull());
  });

  it("saves the open day as a template and applies one", async () => {
    saveTodos([todo("Standup", { start: 600, duration: 15 })], T);
    await openMore("Day templates");
    expect(screen.getByText(/the day open on Today: /)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Template name"), { target: { value: "Workday" } });
    fireEvent.submit(screen.getByLabelText("Template name"));
    expect(await flashed("Saved “Workday” with 1 task")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Apply “Workday”"));
    expect(await flashed("Everything in “Workday” is already on this day")).toBeTruthy();
  });

  it("turns reminders on and off, and they fire on any tab", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    await openMore("Reminders");
    const group = within(screen.getByRole("group", { name: "Reminders" }));
    fireEvent.click(group.getByText("5 min before"));
    fireEvent.change(screen.getByLabelText("Plan the day at"), { target: { value: "07:00" } });
    fireEvent.change(screen.getByLabelText("Sort out what's left at"), { target: { value: "06:00" } }); // before the morning: ignored
    expect(loadChecks()).toEqual({ morning: 420, night: 1290 });
    fireEvent.click(within(screen.getByRole("group", { name: "The planner asks" })).getByText("Off"));
    expect(loadChecks()).toBeNull();
    fireEvent.click(within(screen.getByRole("group", { name: "The planner asks" })).getByText("On"));
    expect(loadChecks()).toEqual({ morning: 510, night: 1290 });
    expect(await flashed("Reminders on while this page is open")).toBeTruthy();
    expect(group.getByText("5 min before").getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("reel-radar-reminder-lead")).toBe("5");
    fireEvent.click(group.getByText("Off"));
    expect(localStorage.getItem("reel-radar-reminder-lead")).toBeNull();
    expect(group.getByText("Off").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps reminding while another tab is open", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    localStorage.setItem("reel-radar-reminder-lead", "5");
    saveTodos([todo("Meeting", { start: 583, duration: 30 })], T);
    await openMore();
    await waitFor(() => expect(FakeNotification.sent.map((n) => n.title)).toEqual(["Meeting"]));
  });

  it("exports and imports a backup", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await openMore("Backup");
    fireEvent.click(screen.getByText("Export"));
    expect(await flashed("Backup saved")).toBeTruthy();
    expect(click).toHaveBeenCalled();
    const input = screen.getByLabelText("Backup file to import");
    const file = (body: unknown) => new File([JSON.stringify(body)], "b.json");
    fireEvent.change(input, {
      target: {
        files: [
          file({
            app: "planner",
            version: 3,
            days: { [T]: [todo("x"), todo("y")], [Y]: [todo("z")] },
            daily: [{ id: "d", text: "D", startDate: T }],
            log: { [T]: { weight: 71 } },
            lists: { lists: [{ id: "l", name: "Gifts", createdAt: 1 }], items: [{ id: "i", listId: "l", text: "Scarf", done: false, createdAt: 1 }] },
          }),
        ],
      },
    });
    expect(await flashed("Imported 3 todos across 2 days + 1 daily task + 1 day log + 1 list item")).toBeTruthy();
    expect(loadDayLog(T).weight).toBe(71);
    fireEvent.change(input, { target: { files: [file({ app: "planner", version: 2, days: { [T]: [todo("w")] }, daily: [] })] } });
    expect(await flashed("Imported 1 todo across 1 day")).toBeTruthy();
    fireEvent.change(input, { target: { files: [file({ nope: true })] } });
    expect(await flashed("Not a planner backup file.")).toBeTruthy();
    fireEvent.change(input, { target: { files: [] } });
  });

  it("warns when an export couldn't pull from the server", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await openMore("Backup");
    routeFetch({ "/api/sync": () => new Response("{}", { status: 500 }) });
    fireEvent.click(screen.getByText("Export"));
    expect(await flashed("Couldn't reach the server, so the backup only has this device's copy")).toBeTruthy();
  });

  it("keeps deleted tasks in the bin and restores them to their day", async () => {
    saveTodos([todo("Report"), todo("Old", { completed: true })], T);
    const ago = (ms: number) => ({ deletedAt: Date.now() - ms, updatedAt: 1 });
    const H = 60 * 60 * 1000;
    localStorage.setItem(
      "reel-radar-planner-bin",
      JSON.stringify({ items: [{ todo: todo("Lunch", { completed: true }), date: Y, ...ago(3 * H) }, { todo: todo("Gym"), date: "2026-11-05", ...ago(50 * H) }] })
    );
    open();
    fireEvent.click(await tasks().findByLabelText("Open “Report”"));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Task details" })).getByText("Delete"));
    await flashed("Deleted “Report”");
    fireEvent.click(screen.getByLabelText("Settings"));
    fireEvent.click(menuItem("Bin"));
    const bin = () => within(screen.getByRole("list", { name: "Deleted tasks" }));
    expect((await screen.findByRole("list", { name: "Deleted tasks" })).textContent).toContain("deleted just now · gone in 7d");
    expect(bin().getByText("Lunch").className).toContain("line-through");
    expect(bin().getAllByRole("listitem").map((li) => li.textContent?.replace("Restore", ""))).toEqual([
      "ReportSun, Nov 8, 2026 · deleted just now · gone in 7d",
      "LunchSat, Nov 7, 2026 · deleted 3h ago · gone in 7d",
      "GymThu, Nov 5, 2026 · deleted 2d ago · gone in 5d",
    ]);
    fireEvent.click(bin().getByLabelText("Restore Report"));
    expect(await flashed("Restored “Report” to Sun, Nov 8, 2026")).toBeTruthy();
    expect(loadTodos(T).map((t) => t.id).sort()).toEqual(["Old", "Report"]);
    expect(bin().queryByText("Report")).toBeNull();
    fireEvent.click(bin().getByLabelText("Restore Lunch"));
    // One restore at a time: the others wait until it's done.
    expect((bin().getByLabelText("Restore Gym") as HTMLButtonElement).disabled).toBe(true);
    await flashed(/Restored “Lunch”/);
    fireEvent.click(bin().getByLabelText("Restore Gym"));
    expect(await screen.findByText("The bin is empty.")).toBeTruthy();
    expect(loadTodos("2026-11-05").map((t) => t.id)).toEqual(["Gym"]);
  });

  it("syncs now and shows how it went", async () => {
    await openMore("Sync");
    fireEvent.click(screen.getByText("Sync now"));
    expect(await screen.findByText("Synced", { selector: "[role=status]" })).toBeTruthy();
    vi.spyOn(console, "error").mockImplementation(() => {});
    routeFetch({ "/api/sync": () => new Response("{}", { status: 500 }) });
    await waitFor(() => expect((screen.getByText("Sync now") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByText("Sync now"));
    expect(await screen.findByText(/Couldn't reach the server\. Changes stay/, { selector: "[role=status]" })).toBeTruthy();
  });
});

describe("search", () => {
  it("opens over any tab and takes you to what it finds", async () => {
    saveTodos([todo("Dentist")], "2026-11-12");
    const list = addList("Gifts");
    addItem(list.id, "Dentist voucher");
    addGoal("See the dentist");
    open();
    await heading("Today");
    const find = () => {
      fireEvent.click(screen.getByLabelText("Search the planner"));
      fireEvent.change(screen.getByLabelText("Search the whole planner"), { target: { value: "dentist" } });
    };
    find();
    expect(screen.queryByLabelText("Previous day")).toBeNull();
    // Keys typed elsewhere don't change the day under it.
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.click(screen.getByText("Dentist").closest("button")!);
    expect(await heading("Nov 12")).toBeTruthy();
    find();
    fireEvent.click(screen.getByText("Dentist voucher").closest("button")!);
    expect(await screen.findByDisplayValue("Dentist voucher")).toBeTruthy();
    find();
    fireEvent.click(screen.getByText("See the dentist").closest("button")!);
    expect(await screen.findByRole("listitem", { name: "See the dentist" })).toBeTruthy();
    // The search button closes it again, and so does any tab.
    fireEvent.click(screen.getByLabelText("Search the planner"));
    fireEvent.click(screen.getByLabelText("Search the planner"));
    expect(screen.queryByLabelText("Search the whole planner")).toBeNull();
    fireEvent.click(screen.getByLabelText("Search the planner"));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Today"));
    expect(await screen.findByLabelText("Add a task")).toBeTruthy();
  });

  it("searches every day from a filter with no matches", async () => {
    saveTodos([todo("Laundry")], T);
    saveTodos([todo("Dentist")], "2026-11-12");
    open();
    await showTools();
    fireEvent.change(screen.getByLabelText("Filter this day"), { target: { value: "dentist" } });
    fireEvent.click(screen.getByRole("button", { name: "Search every day →" }));
    expect((screen.getByLabelText("Search the whole planner") as HTMLInputElement).value).toBe("dentist");
    expect(screen.getByText("Dentist")).toBeTruthy();
    fireEvent.click(screen.getByText("Close"));
    expect(await screen.findByLabelText("Add a task")).toBeTruthy();
  });
});

describe("checklist extras", () => {
  it("clears finished tasks after a second tap", async () => {
    saveTodos([todo("Gym", { completed: true, doneAt: 1 }), todo("Read", { completed: true, doneAt: 2 }), todo("Taxes")], T);
    open();
    await showTools();
    fireEvent.click(screen.getByText("Clear completed"));
    expect(loadTodos(T)).toHaveLength(3);
    fireEvent.click(screen.getByText("Clear 2 done? Tap again"));
    expect(await flashed("Cleared 2 done tasks")).toBeTruthy();
    expect(loadTodos(T).map((t) => t.text)).toEqual(["Taxes"]);
    expect(screen.queryByText("Clear completed")).toBeNull();
  });

  it("forgets a first tap on Clear completed when focus moves away", async () => {
    saveTodos([todo("Gym", { completed: true })], T);
    open();
    await showTools();
    fireEvent.click(screen.getByText("Clear completed"));
    fireEvent.blur(screen.getByText("Clear 1 done? Tap again"));
    expect(screen.getByText("Clear completed")).toBeTruthy();
  });

  it("draws each day's load as a thin bar in tag colours, longer for a fuller day", async () => {
    saveTodos([todo("A", { tag: "work" }), todo("B", { tag: "work" }), todo("C", { tag: "home" }), todo("D")], "2026-11-06");
    saveTodos([todo("E", { tag: "home" })], "2026-11-10");
    open();
    const strip = within(await screen.findByRole("group", { name: "Days around this one" }));
    const bar = (label: RegExp) => within(strip.getByLabelText(label)).getByTestId("load-bar").firstElementChild as HTMLElement;
    const segs = (label: RegExp) => [...bar(label).children].map((c) => (c as HTMLElement).style.width);
    expect(segs(/Nov 6/)).toEqual(["50%", "25%", "25%"]); // work, home, no tag
    expect(bar(/Nov 6/).style.width).toBe("50%"); // four of eight
    expect(bar(/Nov 10/).style.width).toBe("25%"); // one task, at least a quarter
    expect(segs(/Nov 10/)).toEqual(["100%"]);
    expect(within(strip.getByLabelText(/Nov 9/)).queryByTestId("load-bar")).toBeNull(); // nothing planned
  });

  it("shows the days around this one, with how much got done, and opens one", async () => {
    saveTodos([todo("A", { completed: true }), todo("B")], "2026-11-06");
    saveTodos([todo("C", { completed: true })], "2026-11-10");
    open();
    const strip = within(await screen.findByRole("group", { name: "Days around this one" }));
    expect(strip.getAllByRole("button")).toHaveLength(7);
    expect(strip.getByLabelText(/Nov 8.*nothing planned/).getAttribute("aria-current")).toBe("date");
    expect(strip.getByLabelText(/Nov 6.*1 of 2 done/)).toBeTruthy();
    fireEvent.click(strip.getByLabelText(/Nov 10.*1 of 1 done/));
    expect(await heading("Nov 10")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Days around this one" })).getByLabelText(/Nov 8/).textContent).toContain("8");
  });

  it("has the app switcher in the header", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Switch app" }));
    expect(screen.getByRole("link", { name: /All apps/ }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: /Money/ })).toBeTruthy();
  });

  it("renders on the server without reading the browser", () => {
    const html = renderToString(<PlannerPage />);
    expect(html).toContain("Today");
    expect(html).not.toContain("Nov 8"); // the day comes from the browser's clock, after mount
  });
});

describe("push reminders", () => {
  const fakeWorker = () => {
    const subscribe = vi.fn(async () => ({ endpoint: "https://fcm.googleapis.com/x", toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x" }) }));
    const reg = { pushManager: { getSubscription: vi.fn(async () => null), subscribe }, showNotification: vi.fn(async (_title: string) => {}) };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: vi.fn(async () => reg), ready: Promise.resolve(reg), getRegistration: vi.fn(async () => reg) } });
    vi.stubGlobal("PushManager", class {});
    return reg;
  };
  beforeEach(() => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
  });
  afterEach(() => {
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  });

  it("subscribes the device when reminders go on, so they arrive with the app closed", async () => {
    fakeWorker();
    const fetch = routeFetch({ "/api/push": { publicKey: "AQAB" } });
    open();
    await showTools();
    fireEvent.change(screen.getByLabelText("Reminders"), { target: { value: "10" } });
    expect(await flashed("Reminders on, even with the app closed")).toBeTruthy();
    const post = requests(fetch, "/api/push").find((r) => r.init?.method === "POST")!;
    expect(JSON.parse(post.init!.body as string)).toMatchObject({ lead: 10, timeZone: expect.any(String) });
  });

  it("falls back to the open page when the server has no push set up", async () => {
    fakeWorker();
    routeFetch({ "/api/push": () => jsonResponse({}, { status: 503 }) });
    open();
    await showTools();
    fireEvent.change(screen.getByLabelText("Reminders"), { target: { value: "5" } });
    expect(await flashed("Reminders on while this page is open")).toBeTruthy();
  });

  it("refreshes the subscription on open when reminders were already on, and shows page reminders through the worker", async () => {
    const reg = fakeWorker();
    const fetch = routeFetch({ "/api/push": { publicKey: "AQAB" } });
    localStorage.setItem("reel-radar-reminder-lead", "5");
    saveTodos([todo("Meeting", { start: 583, duration: 30 })], T);
    open();
    await waitFor(() => expect(requests(fetch, "/api/push").some((r) => r.init?.method === "POST")).toBe(true));
    await waitFor(() => expect(reg.showNotification).toHaveBeenCalled());
    expect(reg.showNotification.mock.calls[0][0]).toBe("Meeting");
    expect(FakeNotification.sent).toEqual([]);
  });

  it("unsubscribes when reminders go off", async () => {
    const reg = fakeWorker();
    const unsubscribe = vi.fn(async () => true);
    reg.pushManager.getSubscription.mockResolvedValue({ endpoint: "https://fcm.googleapis.com/x", unsubscribe } as never);
    const fetch = routeFetch({ "/api/push": { publicKey: "AQAB" } });
    localStorage.setItem("reel-radar-reminder-lead", "5");
    open();
    await showTools();
    fireEvent.change(screen.getByLabelText("Reminders"), { target: { value: "" } });
    await waitFor(() => expect(requests(fetch, "/api/push").some((r) => r.init?.method === "DELETE")).toBe(true));
    expect(unsubscribe).toHaveBeenCalled();
  });
});

describe("Google Calendar events as tasks", () => {
  const event = (id: string, title: string, day: string, h: number, mins: number) => {
    const start = new Date(`${day}T${String(h).padStart(2, "0")}:00:00`).getTime();
    return { title, allDay: false, start, end: start + mins * 60000, id };
  };
  const serve = (events: object[]) => {
    clearCalendarCache();
    fetchMock = routeFetch({ "/api/calendar": (url: URL) => (url.searchParams.get("date") ? { configured: true, events: events.filter((e) => (e as { id: string }).id.endsWith(url.searchParams.get("date")!)) } : { configured: true }) });
  };

  it("makes today's timed events tasks once the day has synced, and shows them as tasks instead of grey blocks", async () => {
    serve([event(`a|${T}`, "Design review", T, 14, 45), { title: "Holiday", allDay: true, id: `h|${T}` }]);
    open();
    // The grey block may show first, until the day has synced.
    expect(await screen.findByLabelText("Open “Design review”")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.calendarId === `a|${T}`)).toMatchObject({ start: 14 * 60, duration: 45 });
    await waitFor(() => expect(screen.queryAllByTestId("calendar-event")).toHaveLength(0));
    expect(screen.getByLabelText("All-day events").textContent).toContain("Holiday");
    // Nothing was sent to the calendar: only reads of the day.
    expect(requests(fetchMock, "/api/calendar").every((r) => !r.init?.method || r.init.method === "GET")).toBe(true);
  });

  it("doesn't bring a deleted one back, and shows it as a grey block again", async () => {
    saveTodos([], T);
    updateDayLog(T, { calImported: [`a|${T}`] });
    serve([event(`a|${T}`, "Design review", T, 14, 45)]);
    open();
    await waitFor(() => expect(screen.getAllByTestId("calendar-event")).toHaveLength(1));
    expect(loadTodos(T)).toEqual([]);
  });

  it("leaves a past day's events as grey blocks", async () => {
    serve([event(`p|${Y}`, "Old meeting", Y, 10, 30)]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Previous day" }));
    await waitFor(() => expect(screen.getAllByTestId("calendar-event")).toHaveLength(1));
    expect(loadTodos(Y)).toEqual([]);
  });
});

describe("moving around", () => {
  const bar = () => within(screen.getByRole("navigation", { name: "Planner tabs" }));
  const tab = (name: string) => fireEvent.click(bar().getByText(name));
  const ready = async () => {
    open();
    await heading("Today");
  };
  const back = async (hash: string) => {
    act(() => window.history.back());
    await waitFor(() => expect(window.location.hash).toBe(hash));
  };

  it("gives each tab and Plans section its own address, so Back goes to the screen before", async () => {
    await ready();
    tab("Calendar");
    expect(window.location.hash).toBe("#calendar");
    fireEvent.click(screen.getByText(/^month$/i));
    expect(window.location.hash).toBe("#calendar/month"); // in place: a switch, not a screen
    tab("Plans");
    fireEvent.click(within(screen.getByRole("group", { name: "Plans view" })).getByText(/^goals$/i));
    expect(window.location.hash).toBe("#plans/goals");
    fireEvent.click(screen.getByLabelText("Search the planner"));
    expect(window.location.hash).toBe("#search");
    await back("#plans/goals");
    expect(screen.queryByLabelText("Search the whole planner")).toBeNull();
    expect(within(screen.getByRole("group", { name: "Plans view" })).getByText(/^goals$/i).getAttribute("aria-pressed")).toBe("true");
    await back("#calendar/month");
    expect(screen.getByText(/^month$/i).getAttribute("aria-pressed")).toBe("true");
    await back("");
    expect(screen.getByLabelText("Add a task")).toBeTruthy();
  });

  it("opens a day from Calendar with a link back to it, and keeps the Calendar's own week", async () => {
    await ready();
    tab("Calendar");
    fireEvent.click(screen.getByLabelText("Next week"));
    expect(await screen.findByText("Nov 9 – Nov 15")).toBeTruthy();
    fireEvent.click(document.querySelector<HTMLElement>("[data-day='2026-11-11'] [aria-label^='Open ']")!);
    expect(await heading("Nov 11")).toBeTruthy();
    expect(window.location.hash).toBe("");
    fireEvent.click(screen.getByText("‹ Calendar"));
    await waitFor(() => expect(window.location.hash).toBe("#calendar"));
    expect(await screen.findByText("Nov 9 – Nov 15")).toBeTruthy();
    // Paging the calendar doesn't move the day Today shows.
    fireEvent.click(screen.getByLabelText("Next week"));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(await screen.findByText("Nov 23 – Nov 29")).toBeTruthy();
    tab("Today");
    expect(await heading("Nov 11")).toBeTruthy();
    expect(screen.queryByText("‹ Calendar")).toBeNull(); // reached by the tab, not from a day in Calendar
    // From another tab, Calendar opens on the day Today shows.
    tab("Calendar");
    expect(await screen.findByText("Nov 9 – Nov 15")).toBeTruthy();
  });

  it("opens on the tab in the address after a reload", async () => {
    window.history.replaceState(null, "", "/todos#plans/goals");
    open();
    expect(await screen.findByRole("group", { name: "Plans view" })).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Plans view" })).getByText(/^goals$/i).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    window.history.replaceState(null, "", "/todos#calendar/month");
    open();
    expect((await screen.findByText(/^month$/i)).getAttribute("aria-pressed")).toBe("true");
    cleanup();
    window.history.replaceState(null, "", "/todos#stats");
    open();
    expect(await screen.findByRole("group", { name: "Section" })).toBeTruthy();
    cleanup();
    window.history.replaceState(null, "", "/todos#search");
    open();
    expect(await screen.findByLabelText("Add a task")).toBeTruthy();
    expect(window.location.hash).toBe("");
  });

  it("takes a tab back to its start when it's tapped again", async () => {
    await ready();
    fireEvent.click(screen.getByLabelText("Next day"));
    fireEvent.click(screen.getByLabelText("Next day"));
    expect(await heading("Nov 10")).toBeTruthy();
    tab("Today");
    expect(await heading("Today")).toBeTruthy();
    tab("Calendar");
    fireEvent.click(screen.getByLabelText("Next week"));
    expect(await screen.findByText("Nov 9 – Nov 15")).toBeTruthy();
    tab("Calendar");
    expect(await screen.findByText("Nov 2 – Nov 8")).toBeTruthy();
    expect(window.location.hash).toBe("#calendar");
  });

  it("moves a day with a sideways swipe across the date, but not with a mouse drag or a scroll", async () => {
    await ready();
    const swipe = (dx: number, dy = 0, pointerType?: string) => {
      const el = screen.getByTestId("day-swipe");
      const ev = (type: string, x: number, y: number) => Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), pointerType ? { pointerType } : {});
      act(() => {
        el.dispatchEvent(ev("pointerdown", 200, 100));
        el.dispatchEvent(ev("pointerup", 200 + dx, 100 + dy));
      });
    };
    swipe(-90);
    expect(await heading("Tomorrow")).toBeTruthy();
    swipe(90);
    swipe(90);
    expect(await heading("Yesterday")).toBeTruthy();
    swipe(-90, 0, "mouse");
    swipe(-40);
    swipe(-90, 80);
    expect(await heading("Yesterday")).toBeTruthy();
  });

  it("starts a new screen at the top and puts the scroll back after Back", async () => {
    await ready();
    const page = document.documentElement;
    page.scrollTop = 600;
    tab("Stats");
    await waitFor(() => expect(page.scrollTop).toBe(0));
    page.scrollTop = 200;
    await back("");
    await waitFor(() => expect(page.scrollTop).toBe(600));
  });

  it("shows an icon and a label for each tab on the phone's bar", async () => {
    await ready();
    for (const [name, icon] of [["Today", "sun"], ["Calendar", "calendar"], ["Plans", "checklist"], ["Stats", "chart"]]) {
      expect(bar().getByRole("button", { name: new RegExp(`^${name}`) }).querySelector(`[data-icon="${icon}"]`)).toBeTruthy();
    }
  });
});
