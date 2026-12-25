// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createEvent, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { addGoal, loadGoals } from "@/lib/todos/plannerSettings";
import { getFocusSession, loadTodos, saveTodos, updateDayLog } from "@/lib/todos/todos";
import { addList, archiveList, loadItems, loadLists } from "@/lib/todos/lists";
import { T, todo, at, open, tasks, line, heading, showHours, showTools, flashed, add, FakeNotification, resetNotifications, dragTo, box } from "@/test/planner";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("task details", () => {
  const details = () => within(screen.getByRole("dialog", { name: "Task details" }));
  const openTask = async (text: string) => {
    fireEvent.click(await screen.findByLabelText(`Open “${text}”`));
    return details();
  };
  const saved = (id = "Report") => loadTodos(T).find((t) => t.id === id)!;

  it("edits the title and note, and an emptied title deletes the task with undo", async () => {
    saveTodos([todo("Report", { note: "Draft" })], T);
    open();
    const d = await openTask("Report");
    expect((d.getByLabelText("Note") as HTMLTextAreaElement).value).toBe("Draft");
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "Quarterly report" } });
    fireEvent.keyDown(d.getByLabelText("Title"), { key: "Enter" });
    fireEvent.blur(d.getByLabelText("Title"));
    expect(saved().text).toBe("Quarterly report");
    fireEvent.change(d.getByLabelText("Note"), { target: { value: "Numbers first" } });
    fireEvent.blur(d.getByLabelText("Note"));
    expect(saved().note).toBe("Numbers first");
    fireEvent.change(d.getByLabelText("Title"), { target: { value: "  " } });
    fireEvent.blur(d.getByLabelText("Title"));
    expect(loadTodos(T)).toEqual([]);
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    expect(await flashed("Deleted “Quarterly report”")).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(loadTodos(T).map((t) => t.text)).toEqual(["Quarterly report"]));
  });

  it("keeps a checklist, sets the time, length, priority and tag", async () => {
    saveTodos([todo("Report")], T);
    open();
    const d = await openTask("Report");
    fireEvent.change(d.getByLabelText("New checklist item"), { target: { value: "Pull numbers" } });
    fireEvent.submit(d.getByLabelText("New checklist item"));
    fireEvent.submit(d.getByLabelText("New checklist item")); // empty: nothing added
    expect(saved().subtasks).toMatchObject([{ text: "Pull numbers", done: false }]);
    fireEvent.click(d.getByLabelText("Tick “Pull numbers”"));
    expect(saved().subtasks![0].done).toBe(true);
    fireEvent.click(d.getByLabelText("Untick “Pull numbers”"));
    fireEvent.click(d.getByLabelText("Remove “Pull numbers”"));
    expect(saved().subtasks ?? []).toEqual([]);

    expect((d.getByLabelText("Length") as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(d.getByRole("button", { name: "Starts: not set" }));
    fireEvent.click(screen.getByLabelText("2 o'clock"));
    fireEvent.click(screen.getByLabelText("30 minutes"));
    fireEvent.click(within(screen.getAllByRole("dialog")[1]).getByText("PM"));
    fireEvent.click(within(screen.getAllByRole("dialog")[1]).getByText("Done"));
    expect(saved()).toMatchObject({ start: 870, duration: 60 });
    fireEvent.change(d.getByLabelText("Length"), { target: { value: "90" } });
    expect(saved().duration).toBe(90);
    fireEvent.click(d.getByRole("button", { name: /^Starts:/ }));
    fireEvent.click(within(screen.getAllByRole("dialog")[1]).getByText("Clear"));
    expect(saved().start).toBeUndefined();

    fireEvent.click(within(d.getByRole("group", { name: "Priority" })).getByText("High"));
    expect(saved().priority).toBe("high");
    expect(within(d.getByRole("group", { name: "Priority" })).getByText("High").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(d.getByRole("group", { name: "Priority" })).getByText("None"));
    expect(saved().priority).toBeUndefined();
    fireEvent.click(within(d.getByRole("group", { name: "Tag" })).getByText("Work"));
    expect(saved().tag).toBe("work");
    fireEvent.click(within(d.getByRole("group", { name: "Tag" })).getByText("None"));
    expect(saved().tag).toBeUndefined();
  });

  it("shows a removed tag the task still has", async () => {
    localStorage.setItem("reel-radar-planner-settings", JSON.stringify({ tags: [{ value: { id: "home", label: "Home", color: "#d95926", removed: true }, updatedAt: 1 }], templates: [], goals: [] }));
    saveTodos([todo("Report", { tag: "home" })], T);
    open();
    const d = await openTask("Report");
    expect(within(d.getByRole("group", { name: "Tag" })).getByText("Home").getAttribute("aria-pressed")).toBe("true");
  });

  it("suggests a realistic length from how long blocks with that tag took", async () => {
    const past = [1, 2, 3].map((n) => todo(`Old ${n}`, { start: 600, duration: 60, tag: "work", completed: true, spent: 90 }));
    saveTodos(past, "2026-11-02");
    saveTodos([todo("Report", { start: 900, duration: 60, tag: "work" })], T);
    open();
    const d = await openTask("Report");
    expect(d.getByText(/usually run over: about 1h 30m/)).toBeTruthy();
    fireEvent.click(d.getByText("Use 1h 30m"));
    expect(saved().duration).toBe(90);
  });

  it("makes a task repeat, changes how, and stops it", async () => {
    saveTodos([todo("Stretch")], T);
    open();
    let d = await openTask("Stretch");
    fireEvent.click(d.getByText("Make it repeat"));
    expect(await flashed("Repeats every day from now on")).toBeTruthy();
    expect(saved("Stretch").dailyId).toBeTruthy();
    d = details();
    expect(d.queryByLabelText("Deadline")).toBeNull(); // a repeat has no deadline
    fireEvent.change(d.getByLabelText("How it repeats"), { target: { value: "timesPerWeek" } });
    expect(await screen.findByText("0 of 3 this week")).toBeTruthy();
    fireEvent.click(details().getByText("Stop repeating"));
    expect(await flashed("No longer repeats")).toBeTruthy();
    expect(saved("Stretch").dailyId).toBeUndefined();
  });

  it("sets and clears a deadline and a goal, and warns when planned after the deadline", async () => {
    addGoal("Q4 launch");
    saveTodos([todo("Report")], T);
    open();
    const d = await openTask("Report");
    fireEvent.change(d.getByLabelText("Deadline"), { target: { value: "2026-11-06" } });
    expect(saved().due).toBe("2026-11-06");
    expect(d.getByText("Planned after its deadline.")).toBeTruthy();
    fireEvent.click(d.getByText("Clear"));
    expect(saved().due).toBeUndefined();
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: loadGoals()[0].id } });
    expect(saved().goalId).toBe(loadGoals()[0].id);
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: "" } });
    expect(saved().goalId).toBeUndefined();
  });

  it("moves or copies a task to another day, and says when a move passes its deadline", async () => {
    saveTodos([todo("Report", { due: "2026-11-09", start: 600 }), todo("Daily", { dailyId: "d1" })], T);
    open();
    let d = await openTask("Report");
    expect((d.getByLabelText("Day to move or copy to") as HTMLInputElement).value).toBe("2026-11-09");
    fireEvent.click(d.getByText("Copy"));
    expect(await flashed("Copied to Tomorrow")).toBeTruthy();
    expect(loadTodos("2026-11-09")[0]).toMatchObject({ text: "Report", start: 600 });
    fireEvent.change(d.getByLabelText("Day to move or copy to"), { target: { value: "2026-11-12" } });
    fireEvent.click(d.getByText("Move"));
    expect(await flashed(/Moved to .*Nov 12.*, past its Nov 9 deadline/)).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    expect(loadTodos("2026-11-12")[0]).toMatchObject({ text: "Report", start: 600 });
    d = await openTask("Daily");
    fireEvent.click(d.getByText("Move"));
    expect(await flashed("Repeating tasks stay on their own day. Copy it instead.")).toBeTruthy();
  });

  it("starts focus, deletes with undo, and closes with ✕, Escape or a tap outside", async () => {
    saveTodos([todo("Report"), todo("Other")], T);
    open();
    let d = await openTask("Report");
    fireEvent.click(d.getByLabelText("Close"));
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    await openTask("Report");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    await openTask("Report");
    fireEvent.click(screen.getByLabelText("Close details"));
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    d = await openTask("Other");
    fireEvent.click(d.getByText("Delete"));
    expect(await flashed("Deleted “Other”")).toBeTruthy();
    expect(loadTodos(T).map((t) => t.id)).toEqual(["Report"]);
    d = await openTask("Report");
    fireEvent.click(d.getByText("▶ Start focus"));
    expect(getFocusSession()).toMatchObject({ todoId: "Report" });
    expect(screen.getByRole("dialog", { name: "Focus" })).toBeTruthy();
  });

  it("asks to drop or break down a task postponed three times", async () => {
    saveTodos([todo("Bike brakes", { postponed: 3 })], T);
    open();
    const d = await openTask("Bike brakes");
    expect(d.getByText(/Postponed 3 times/)).toBeTruthy();
    fireEvent.click(d.getByText("Drop it"));
    expect(loadTodos(T)).toEqual([]);
  });
});

describe("attachments on a task", () => {
  const details = () => within(screen.getByRole("dialog", { name: "Task details" }));
  const choose = (testId: string, file: File) => act(async () => fireEvent.change(screen.getByTestId(testId), { target: { files: [file] } }));
  const media = () => loadTodos(T)[0].media ?? [];

  it("adds photos and files, shows them, and deletes one for good", async () => {
    const fetch = routeFetch({ "/api/media/*": (_u, init) => (init?.method ? { ok: true } : new Response("# Plan\n- pack")) });
    saveTodos([todo("Trip")], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Open “Trip”"));
    await choose("task-photo-input", new File([new Uint8Array(20)], "shot.jpg", { type: "image/jpeg" }));
    await choose("task-file-input", new File(["# Plan"], "plan.md", { type: "" }));
    await choose("task-file-input", new File([new Uint8Array(30)], "ticket.pdf", { type: "application/pdf" }));
    expect(media().map((m) => [m.kind, m.mime, m.name])).toEqual([
      ["image", "image/jpeg", undefined],
      ["file", "text/markdown", "plan.md"],
      ["file", "application/pdf", "ticket.pdf"],
    ]);
    expect(details().getByText("Attachments · 3/6")).toBeTruthy();
    expect(tasks().getByLabelText("3 attachments").textContent).toBe("3");

    const pdf = details().getByLabelText("Open ticket.pdf");
    expect(pdf.getAttribute("href")).toBe(`/api/media/${media()[2].id}`);
    expect(pdf.getAttribute("target")).toBe("_blank");
    fireEvent.click(details().getByLabelText("Open plan.md"));
    expect(details().getByLabelText("Text of plan.md").textContent).toBe("Loading…");
    await waitFor(() => expect(details().getByLabelText("Text of plan.md").textContent).toBe("# Plan\n- pack"));
    fireEvent.click(details().getByLabelText("Open plan.md"));
    expect(details().queryByLabelText("Text of plan.md")).toBeNull();

    const gone = media()[1].id;
    fireEvent.click(details().getAllByLabelText("Remove file")[0]);
    expect(media().map((m) => m.name)).toEqual([undefined, "ticket.pdf"]);
    await waitFor(() => expect(fetch.mock.calls.some(([u, init]) => String(u).endsWith(gone) && init?.method === "DELETE")).toBe(true));
  });

  it("says what went wrong, and stops at six", async () => {
    routeFetch({ "/api/media/*": () => new Response("{}", { status: 500 }) });
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `photo-000${i}`, kind: "image" as const, mime: "image/jpeg", size: 10 }));
    saveTodos([todo("Trip"), todo("Full", { media: six })], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Open “Trip”"));
    await choose("task-photo-input", new File(["x"], "doc.pdf", { type: "application/pdf" }));
    expect(details().getByRole("alert").textContent).toMatch(/isn't supported/);
    await choose("task-file-input", new File(["x"], "a.zip", { type: "application/zip" }));
    expect(details().getByRole("alert").textContent).toMatch(/isn't supported/);
    await choose("task-file-input", new File(["x"], "a.txt", { type: "text/plain" }));
    expect(details().getByRole("alert").textContent).toBe("Upload failed (500).");
    fireEvent.change(screen.getByTestId("task-file-input"), { target: { files: [] } });
    fireEvent.click(details().getByLabelText("Close"));
    fireEvent.click(tasks().getByLabelText("Open “Full”"));
    expect(details().getByText(/That's the most a task can hold/)).toBeTruthy();
    expect((details().getByText("📎 File") as HTMLButtonElement).disabled).toBe(true);
  });

  it("records a voice note onto the task, and drops an upload whose task went meanwhile", async () => {
    let finish: (r: Response) => void = () => {};
    const fetch = routeFetch({ "/api/media/*": (_u, init) => (init?.method === "PUT" ? new Promise<Response>((r) => (finish = r)) : { ok: true }) });
    const stream = { getTracks: () => [{ stop: vi.fn() }] };
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      stream = stream;
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob([new Uint8Array(8)], { type: "audio/webm" }) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => stream }, configurable: true });
    saveTodos([todo("Idea")], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Open “Idea”"));
    await act(async () => fireEvent.click(details().getByLabelText("Record a voice note")));
    await act(async () => fireEvent.click(details().getByLabelText("Stop recording")));
    expect(details().getByText("Saving voice note…")).toBeTruthy();
    await act(async () => finish(new Response("{}")));
    expect(media()[0]).toMatchObject({ kind: "voice", mime: "audio/webm" });

    await choose("task-file-input", new File(["x"], "a.csv", { type: "text/csv" }));
    saveTodos([], T); // deleted on another device while uploading
    await act(async () => finish(new Response("{}")));
    await waitFor(() => expect(fetch.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true));
  });
});

describe("adding a task to a list", () => {
  const details = () => within(screen.getByRole("dialog", { name: "Task details" }));

  it("copies the task into a chosen list and keeps it on the day", async () => {
    const wish = addList("Wishlist", "🎁");
    const old = addList("Old");
    archiveList(old.id, true);
    saveTodos([todo("Buy shoes", { note: "Size 9", subtasks: [{ id: "s", text: "Check sale", done: false }] })], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Open “Buy shoes”"));
    const pick = details().getByLabelText("List to add it to");
    expect(within(pick).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a list…", "🎁 Wishlist"]);
    expect((details().getByText("Add to list") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(pick, { target: { value: wish.id } });
    fireEvent.click(details().getByText("Add to list"));
    expect(loadItems(wish.id)).toMatchObject([{ text: "Buy shoes", note: "Size 9\n- Check sale" }]);
    expect(loadTodos(T).map((t) => t.text)).toEqual(["Buy shoes"]);
    expect(await flashed("Added “Buy shoes” to Wishlist")).toBeTruthy();
    expect((pick as HTMLSelectElement).value).toBe("");
  });

  it("starts a list when there are none yet", async () => {
    saveTodos([todo("Read Dune")], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Open “Read Dune”"));
    fireEvent.change(details().getByLabelText("List to add it to"), { target: { value: "new" } });
    fireEvent.click(details().getByText("Add to list"));
    expect(loadLists().map((l) => l.name)).toEqual(["Things to remember"]);
    expect(loadItems(loadLists()[0].id).map((i) => i.text)).toEqual(["Read Dune"]);
  });
});

describe("full-screen focus", () => {
  it("fills the screen, keeps it on, ticks the checklist, and minimises into the card", async () => {
    const request = vi.fn(async () => ({ release: vi.fn(async () => {}) }));
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    saveTodos([todo("Report", { start: 570, duration: 90, tag: "work", subtasks: [{ id: "s1", text: "Pull numbers", done: false }] })], T);
    open();
    fireEvent.click(within(await screen.findByRole("region", { name: "Under way" })).getByText("Focus"));
    const screenFocus = within(screen.getByRole("dialog", { name: "Focus" }));
    expect(screenFocus.getByTestId("focus-big-clock").textContent).toBe("1:30:00");
    expect(request).toHaveBeenCalledWith("screen");
    fireEvent.click(screenFocus.getByText("Pull numbers"));
    expect(loadTodos(T)[0].subtasks![0].done).toBe(true);
    fireEvent.click(screenFocus.getByLabelText("Minimise focus"));
    expect(screen.queryByRole("dialog", { name: "Focus" })).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "Focusing" })).getByText("Open focus"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Focus" })).toBeNull();
    fireEvent.click(within(screen.getByRole("region", { name: "Focusing" })).getByText("Open focus"));
    at(10, 0);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Focus" })).getByText("Finish"));
    expect(await flashed("Recorded 20m on “Report”")).toBeTruthy();
    expect(loadTodos(T)[0]).toMatchObject({ completed: true, spent: 20 });
    expect(screen.queryByRole("dialog", { name: "Focus" })).toBeNull();
    delete (navigator as { wakeLock?: unknown }).wakeLock;
  });

  it("stops without finishing", async () => {
    saveTodos([todo("Report")], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Focus on “Report”"));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Focus" })).getByText("Stop"));
    expect(await flashed("Under a minute, so nothing was recorded")).toBeTruthy();
    expect(loadTodos(T)[0].completed).toBe(false);
  });
});

describe("help me start", () => {
  const window_ = () => within(screen.getByRole("dialog", { name: "Help me start" }));
  const focusOpen = () => within(screen.getByRole("dialog", { name: "Focus" }));

  it("offers ten minutes on one small step of a task that keeps moving, then asks to stop or keep going", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    saveTodos([todo("Tax", { postponed: 3 }), todo("Laundry", { postponed: 2 })], T);
    open();
    fireEvent.click(await tasks().findByLabelText("Help me start “Tax”"));
    expect(tasks().queryByLabelText("Help me start “Laundry”")).toBeNull();
    expect(window_().getByText(/Moved 3 times. Just 10 minutes/)).toBeTruthy();
    fireEvent.click(window_().getByText("Open what I need"));
    expect((window_().getByLabelText("One small step") as HTMLInputElement).value).toBe("Open what I need");
    fireEvent.change(window_().getByLabelText("One small step"), { target: { value: "Find the form" } });
    fireEvent.click(window_().getByText("Start 10 minutes"));
    expect(screen.queryByRole("dialog", { name: "Help me start" })).toBeNull();
    expect(getFocusSession()).toMatchObject({ todoId: "Tax", minutes: 10, step: "Find the form" });
    expect(loadTodos(T).find((t) => t.id === "Tax")!.subtasks!.map((s) => s.text)).toEqual(["Find the form"]);
    expect(focusOpen().getByRole("heading").textContent).toBe("Find the form");
    expect(focusOpen().getByTestId("focus-big-clock").textContent).toBe("10:00");
    expect(focusOpen().queryByText("Keep going")).toBeNull();
    fireEvent.click(focusOpen().getByLabelText("Minimise focus"));
    expect(within(screen.getByRole("region", { name: "Focusing" })).getByText("Find the form")).toBeTruthy();

    at(9, 51);
    fireEvent.click(screen.getByText("Open focus"));
    expect(focusOpen().getByText(/past your 10 minutes/)).toBeTruthy();
    fireEvent.click(focusOpen().getByText("Keep going"));
    expect(getFocusSession()).not.toHaveProperty("minutes");
    expect(focusOpen().queryByText("Keep going")).toBeNull();
    fireEvent.click(focusOpen().getByText("Stop"));
    expect(await flashed("Recorded 11m on “Tax”")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.id === "Tax")).toMatchObject({ completed: false, spent: 11 });
  });

  it("opens from any task's details, starts from its next step without adding it again, and can be left", async () => {
    saveTodos([todo("Report", { subtasks: [{ id: "a", text: "Outline", done: true }, { id: "b", text: "Pull numbers", done: false }] })], T);
    open();
    const start = async () => {
      fireEvent.click(await tasks().findByLabelText("Open “Report”"));
      fireEvent.click(within(screen.getByRole("dialog", { name: "Task details" })).getByText("Help me start"));
      expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    };
    await start();
    fireEvent.click(window_().getByText("Not now"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await start();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(getFocusSession()).toBeNull();
    await start();
    expect((window_().getByLabelText("One small step") as HTMLInputElement).value).toBe("Pull numbers");
    fireEvent.click(window_().getByText("Start 10 minutes"));
    expect(loadTodos(T)[0].subtasks).toHaveLength(2);
    at(9, 50);
    fireEvent.click(focusOpen().getByText("Finish task"));
    expect(loadTodos(T)[0]).toMatchObject({ completed: true, spent: 10 });
  });

  it("is on the card and in the details of a task that keeps moving", async () => {
    saveTodos([todo("Tax", { start: 570, duration: 60, postponed: 3 })], T);
    open();
    const card = within(await screen.findByRole("region", { name: "Under way" }));
    fireEvent.click(card.getByText("Help me start"));
    fireEvent.click(window_().getByText("Not now"));
    fireEvent.click(card.getByLabelText("Open “Tax”"));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Task details" })).getByText("Help me start"));
    expect(window_().getByText("Start “Tax”")).toBeTruthy();
  });

  it("says once when the ten minutes are over", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    localStorage.setItem("reel-radar-focus", JSON.stringify({ todoId: "Tax", date: T, text: "Tax", startedAt: Date.now() - 11 * 60000, minutes: 10 }));
    saveTodos([todo("Tax")], T);
    open();
    await waitFor(() => expect(FakeNotification.sent).toEqual([{ title: "10 minutes done: Tax", body: "Stop here, or keep going." }]));
  });
});

describe("swiping and arranging rows", () => {
  // Earlier than the other tests' 9:40: a swipe's "ignore the next tap" moment can't reach them.
  beforeEach(() => {
    at(8, 0);
  });
  const rowOf = (text: string) => screen.getByLabelText(`Open “${text}”`).closest<HTMLElement>("[data-task]")!;
  const swipe = (text: string, dx: number, pointerType?: string) => {
    const down = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 200, clientY: 100 });
    if (pointerType) Object.defineProperty(down, "pointerType", { value: pointerType });
    act(() => void rowOf(text).querySelector("button[aria-label^='Open']")!.dispatchEvent(down));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientX: 200 + dx / 2, clientY: 102 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientX: 200 + dx, clientY: 104 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
  };

  it("swipes right to finish and left to move to tomorrow, each with undo", async () => {
    saveTodos([todo("Report", { start: 900 }), todo("Call")], T);
    open();
    await tasks().findByText("Call"); // Report is a block on the timeline: both kinds of row swipe
    swipe("Report", 140);
    expect(loadTodos(T).find((t) => t.id === "Report")!.completed).toBe(true);
    expect(await flashed("Done: Report")).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(loadTodos(T).find((t) => t.id === "Report")!.completed).toBe(false));
    // The tap at the end of a swipe opens nothing, but a tap a moment later does.
    fireEvent.click(rowOf("Report").querySelector("button[aria-label^='Open']")!);
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    at(8, 1);
    fireEvent.click(rowOf("Report").querySelector("button[aria-label^='Open']")!);
    expect(screen.getByRole("dialog", { name: "Task details" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close details"));

    swipe("Call", -140);
    expect(await flashed("Moved “Call” to tomorrow")).toBeTruthy();
    expect(loadTodos("2026-11-09")[0]).toMatchObject({ text: "Call", postponed: 1 });
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(loadTodos(T).find((t) => t.id === "Call")).toEqual(todo("Call")));
    expect(loadTodos("2026-11-09")).toEqual([]);
  });

  it("ignores a short swipe, an upward drag, a mouse, and swipes from the controls", async () => {
    saveTodos([todo("Report")], T);
    open();
    await tasks().findByText("Report");
    swipe("Report", 50);
    swipe("Report", 140, "mouse");
    act(() => void rowOf("Report").querySelector("button[aria-label^='Open']")!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 0, clientY: 0 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientX: 5, clientY: 80 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointercancel")));
    act(() => void tasks().getByLabelText("Mark “Report” done").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })));
    expect(loadTodos(T)[0].completed).toBe(false);
    expect(loadTodos("2026-11-09")).toEqual([]);
  });

  it("keeps a repeating task's copy on its day", async () => {
    saveTodos([todo("Daily", { dailyId: "d1" })], T);
    open();
    await tasks().findByText("Daily");
    swipe("Daily", -140);
    expect(await flashed("Repeating tasks stay on their own day")).toBeTruthy();
    // Swiping a finished task right does nothing.
    saveTodos([todo("Daily", { dailyId: "d1", completed: true })], T);
    fireEvent.click(screen.getByLabelText("Next day"));
    fireEvent.click(screen.getByLabelText("Previous day"));
    fireEvent.click(await line().findByRole("button", { name: "1 done" }));
    expect(line().getByLabelText("Mark “Daily” not done")).toBeTruthy();
  });

  it("reorders by dragging the handle, or with the arrow keys", async () => {
    vi.stubGlobal("scrollBy", vi.fn());
    saveTodos(["alpha", "beta", "gamma"].map((id, i) => todo(id, { createdAt: `2026-11-01T00:00:0${i}.000Z` })), T);
    open();
    await tasks().findByText("alpha");
    const names = () => tasks().getAllByRole("listitem").filter((li) => li.dataset.task).map((li) => li.dataset.task);
    expect(names()).toEqual(["alpha", "beta", "gamma"]);
    names().forEach((id, i) => {
      rowOf(id!).getBoundingClientRect = () => ({ top: i * 100, height: 100, bottom: i * 100 + 100 }) as DOMRect;
    });
    act(() => void tasks().getByLabelText("Drag to reorder gamma").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 250 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 30 })));
    expect(screen.getByTestId("drop-line")).toBeTruthy();
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(names()).toEqual(["gamma", "alpha", "beta"]);
    act(() => void tasks().getByLabelText("Drag to reorder alpha").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 150 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 900 })));
    expect(screen.getByTestId("drop-line")).toBeTruthy();
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(names()).toEqual(["gamma", "beta", "alpha"]);
    fireEvent.keyDown(tasks().getByLabelText("Drag to reorder alpha"), { key: "ArrowUp" });
    expect(names()).toEqual(["gamma", "alpha", "beta"]);
    fireEvent.keyDown(tasks().getByLabelText("Drag to reorder gamma"), { key: "ArrowDown" });
    expect(names()).toEqual(["alpha", "gamma", "beta"]);
    fireEvent.keyDown(tasks().getByLabelText("Drag to reorder alpha"), { key: "ArrowUp" }); // already first
    fireEvent.keyDown(tasks().getByLabelText("Drag to reorder beta"), { key: "ArrowDown" }); // already last
    fireEvent.keyDown(tasks().getByLabelText("Drag to reorder beta"), { key: "Enter" });
    expect(names()).toEqual(["alpha", "gamma", "beta"]);
  });
});

describe("keys on today", () => {
  it("F focuses on the current task, Space finishes it, L jumps to the check-in", async () => {
    saveTodos([todo("Report", { start: 570, duration: 90 }), todo("Call", { start: 720 })], T);
    open();
    await screen.findByRole("region", { name: "Under way" });
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: "f" });
    expect(screen.getByRole("dialog", { name: "Focus" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(document.body, { key: "f" }); // focusing already: reopens the screen
    expect(screen.getByRole("dialog", { name: "Focus" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(document.body, { key: " " }); // finishes the session too
    expect(await flashed("Under a minute, so nothing was recorded")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.id === "Report")!.completed).toBe(true);
    fireEvent.keyDown(document.body, { key: " " }); // the next one, between blocks
    expect(await flashed("Done: Call")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: " " }); // nothing left
    fireEvent.keyDown(document.body, { key: "l" });
    expect(document.activeElement).toBe(screen.getByRole("region", { name: "Check-in" }));
  });

  it("does nothing on another day, or from a button", async () => {
    saveTodos([todo("Report", { start: 570, duration: 90 })], T);
    open();
    await screen.findByRole("region", { name: "Under way" });
    fireEvent.keyDown(screen.getByLabelText("Next day"), { key: " " });
    expect(loadTodos(T)[0].completed).toBe(false);
    fireEvent.click(screen.getByLabelText("Next day"));
    await heading("Tomorrow");
    fireEvent.keyDown(document.body, { key: "f" });
    expect(screen.queryByRole("dialog", { name: "Focus" })).toBeNull();
  });
});

describe("the add box's options", () => {
  it("sets priority, tag, time, length, deadline and note, with the shorthand winning; priority, tag and length stay", async () => {
    open();
    fireEvent.click(await screen.findByText("More options"));
    fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "high" } });
    fireEvent.change(screen.getByLabelText("Tag"), { target: { value: "work" } });
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "14:00" } });
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Deadline"), { target: { value: "2026-11-12" } });
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Bring the slides" } });
    add("Review");
    expect(loadTodos(T)[0]).toMatchObject({ text: "Review", priority: "high", tag: "work", start: 840, duration: 30, due: "2026-11-12", note: "Bring the slides" });
    expect((screen.getByLabelText("Priority") as HTMLSelectElement).value).toBe("high");
    expect((screen.getByLabelText("Start time") as HTMLInputElement).value).toBe("");
    add("Gym 6pm !low #health");
    expect(loadTodos(T)[1]).toMatchObject({ text: "Gym", priority: "low", tag: "health", start: 1080, duration: 30 });
    expect(loadTodos(T)[1].due).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Tag"), { target: { value: "" } });
    add("Plain");
    expect(loadTodos(T)[2].priority).toBeUndefined();
  });

  it("makes a repeat, which has no deadline", async () => {
    open();
    fireEvent.click(await screen.findByText("More options"));
    fireEvent.change(screen.getByLabelText("Deadline"), { target: { value: "2026-11-12" } });
    fireEvent.click(screen.getByText("↻ Repeat"));
    expect((screen.getByLabelText("Deadline") as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("How it repeats"), { target: { value: "every" } });
    add("Water plants");
    const t = loadTodos(T).find((x) => x.text === "Water plants")!;
    expect(t.dailyId).toBeTruthy();
    expect(t.due).toBeUndefined();
    fireEvent.click(screen.getByText("↻ Repeat"));
    expect(screen.getByLabelText("How it repeats")).toBeTruthy();
    fireEvent.click(screen.getByText("↻ Repeat"));
    expect(screen.queryByLabelText("How it repeats")).toBeNull();
    fireEvent.click(screen.getByText("More options"));
    expect(screen.queryByLabelText("Start time")).toBeNull();
  });
});

describe("the day by the hour (phone)", () => {
  const show = async () => {
    await showHours();
    const grid = screen.getByTestId("timeline-grid");
    box(grid, { top: 0 });
    return grid;
  };

  it("shows blocks, the time now and the Done column, and opens or ticks a block", async () => {
    updateDayLog(T, { wake: "06:40", drinks: [{ at: 560, ml: 250 }], water: 250 });
    saveTodos([todo("Report", { start: 570, duration: 90, tag: "work", spent: 20 }), todo("Gym", { start: 420, duration: 45, completed: true, doneAt: new Date(2026, 10, 8, 7, 50).getTime() }), todo("Short", { start: 720, duration: 15 })], T);
    open();
    await show();
    const timeline = within(screen.getByRole("region", { name: "Hours" }));
    expect(timeline.getByLabelText("Now, 9:40 AM")).toBeTruthy();
    expect(timeline.getByText("9:30 AM – 11 AM · ⏱ 20m")).toBeTruthy();
    expect(timeline.getByText("Done")).toBeTruthy();
    // The Done lane holds what has no block: wake and water. Gym's block shows its own tick time instead.
    expect(timeline.getAllByTestId("day-mark").map((m) => m.textContent)).toEqual(["🌅06:40", "💧09:15"]);
    expect(timeline.getAllByTestId("day-mark").map((m) => m.title)).toEqual(["🌅 Woke 6:40 AM", "💧 250 ml · 9:15 AM"]);
    expect(within(timeline.getByText("Gym").closest("[data-block]") as HTMLElement).getByText("✓ 07:50")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Timeline" })).toBeNull(); // the other view
    fireEvent.click(timeline.getByLabelText("Mark “Report” done"));
    expect(loadTodos(T).find((t) => t.id === "Report")!.completed).toBe(true);
    fireEvent.click(timeline.getByText("Short"));
    expect(screen.getByRole("dialog", { name: "Task details" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close details"));
    fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
    expect(line().getByText("Short")).toBeTruthy();
  });

  it("puts ticked unscheduled tasks in the Done lane at their tick time, merging quick ticks, and shows the full text on a tap", async () => {
    const tick = (h: number, m: number, sec = 0) => new Date(2026, 10, 8, h, m, sec).getTime();
    saveTodos(
      [
        todo("Reply to Ana", { completed: true, doneAt: tick(8, 0) }),
        todo("Pay rent", { completed: true, doneAt: tick(9, 12, 0) }),
        todo("Book taxi", { completed: true, doneAt: tick(9, 12, 20) }),
        todo("Email Raj", { completed: true, doneAt: tick(9, 12, 40) }),
        todo("Plan", { start: 600, subtasks: [{ id: "s1", text: "Draft", done: true, doneAt: tick(9, 20) }] }),
      ],
      T
    );
    open();
    await show();
    const lane = () => within(screen.getByRole("region", { name: "Hours" }));
    const marks = () => lane().getAllByTestId("day-mark");
    expect(marks().map((m) => m.textContent)).toEqual(["✓08:00", "✓309:12", "✓09:20"]);
    // A tap on a single mark shows its full text, and another tap puts it away.
    fireEvent.click(marks()[0]);
    expect(lane().getByTestId("mark-popover").textContent).toBe("Reply to Ana · done 8 AM");
    fireEvent.click(marks()[0]);
    expect(lane().queryByTestId("mark-popover")).toBeNull();
    // The merged mark lists its tasks.
    fireEvent.click(marks()[1]);
    const pop = within(lane().getByTestId("mark-popover"));
    expect(pop.getByText("Ticked 09:12 · within 40 s")).toBeTruthy();
    for (const name of ["Pay rent", "Book taxi", "Email Raj"]) expect(pop.getByText(name)).toBeTruthy();
    // Tapping the grid puts it away.
    fireEvent.click(screen.getByTestId("timeline-grid"));
    expect(lane().queryByTestId("mark-popover")).toBeNull();
    // Marks never sit on top of each other: close ones are pushed down, keeping their real times.
    const top = (el: HTMLElement) => parseFloat(el.style.top);
    expect(top(marks()[2]) - top(marks()[1])).toBeGreaterThanOrEqual(22);
    expect(marks()[2].textContent).toBe("✓09:20");
  });

  it("adds a task in a tapped slot, and Escape leaves it", async () => {
    open();
    const grid = await show();
    fireEvent.click(grid, { clientY: 14.5 * 64 + 10 });
    const input = screen.getByLabelText("What's planned at 2:30 PM?");
    fireEvent.change(input, { target: { value: "Call the bank" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.blur(input); // Enter already added it
    expect(loadTodos(T)).toMatchObject([{ text: "Call the bank", start: 870, duration: 60 }]);
    fireEvent.click(grid, { clientY: 64 * 20 });
    fireEvent.keyDown(screen.getByLabelText("What's planned at 8 PM?"), { key: "Escape" });
    fireEvent.click(grid.querySelector("[data-slot]")!, { clientY: 64 * 3 });
    fireEvent.change(screen.getByLabelText("What's planned at 3 AM?"), { target: { value: "  " } });
    fireEvent.blur(screen.getByLabelText("What's planned at 3 AM?"));
    expect(loadTodos(T)).toHaveLength(1);
  });

  it("moves a block by dragging it, and changes its length by its bottom edge", async () => {
    saveTodos([todo("Report", { start: 570, duration: 60 })], T);
    open();
    const grid = await show();
    dragTo("dragOver", grid, "Report", { clientY: 64 * 13 });
    expect(within(grid).getByText("1 PM")).toBeTruthy();
    fireEvent.dragLeave(grid);
    dragTo("drop", grid, "Report", { clientY: 64 * 13 });
    expect(loadTodos(T)[0]).toMatchObject({ start: 780, duration: 60 });
    dragTo("drop", grid, "", { clientY: 64 * 2 }); // nothing being dragged
    dragTo("drop", grid, "gone", { clientY: 64 * 2 });
    expect(loadTodos(T)[0].start).toBe(780);
    const block = grid.querySelector<HTMLElement>("[data-block='Report']")!;
    const start = createEvent.dragStart(block, { dataTransfer: { setData: vi.fn() } });
    fireEvent(block, start);
    act(() => void within(block).getByTestId("resize-handle").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 100 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 132 })));
    expect(within(block).getByText(/2:30 PM · 1h 30m/)).toBeTruthy();
    fireEvent(block, createEvent.dragStart(block, { dataTransfer: { setData: vi.fn() } })); // no drag while resizing
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(loadTodos(T)[0]).toMatchObject({ start: 780, duration: 90 });
    fireEvent.click(block); // the click after resizing doesn't open it
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
  });
});

describe("the day by the hour (laptop)", () => {
  // A laptop is told by a media query. 55 px an hour, from 6 AM unless the wake time or a block is earlier.
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    vi.stubGlobal("matchMedia", undefined);
  });
  const grid = async () => {
    await showHours();
    const el = screen.getByTestId("timeline-grid");
    box(el, { top: 0 });
    return el;
  };
  const px = (h: number) => `${Math.round(h * 55)}px`;

  it("runs from 6 AM to midnight at 55 px an hour, and scrolls to now on today", async () => {
    open();
    const el = await grid();
    await waitFor(() => expect(el.style.height).toBe(px(18)));
    expect(within(el).getByText("6AM")).toBeTruthy();
    expect(within(el).queryByText("5AM")).toBeNull();
    // Now is 9:40: 3h40m below 6 AM, and the pane opens an hour above it.
    expect((within(el).getByLabelText("Now, 9:40 AM") as HTMLElement).style.top).toBe(`${(220 / 60) * 55}px`);
    expect(screen.getByRole("region", { name: "Hours" }).scrollTop).toBeCloseTo((220 / 60) * 55 - 55, 1);
  });

  it("starts at the hour of the wake time or the first block, whichever is earlier", async () => {
    updateDayLog(T, { wake: "05:40" });
    saveTodos([todo("Early", { start: 450, duration: 30 })], T);
    open();
    const el = await grid();
    await waitFor(() => expect(el.style.height).toBe(px(19))); // from 5 AM
    expect(within(el).getByText("5AM")).toBeTruthy();
    expect((el.querySelector("[data-block='Early']") as HTMLElement).style.top).toBe(`${(150 / 60) * 55 + 1}px`);
    // A block before the wake time pulls the start earlier still.
    saveTodos([todo("Early", { start: 450, duration: 30 }), todo("Dawn", { start: 240, duration: 30 })], T);
    fireEvent.click(screen.getByLabelText("Next day"));
    fireEvent.click(screen.getByLabelText("Previous day"));
    await waitFor(() => expect(screen.getByTestId("timeline-grid").style.height).toBe(px(20))); // from 4 AM
  });

  it("schedules a task dropped on it, shows the drop time, opens a block, and has an Any time row to drag", async () => {
    updateDayLog(T, { wake: "06:00" });
    saveTodos([todo("Report", { start: 570, duration: 90, tag: "work" }), todo("Dentist"), todo("Milk")], T);
    open();
    const el = await grid();
    await waitFor(() => expect(el.style.height).toBe(px(18)));
    dragTo("dragOver", el, "Dentist", { clientY: 4 * 55 });
    expect(within(el).getByText("10 AM")).toBeTruthy(); // 6 AM + 4 hours
    fireEvent.dragLeave(el);
    dragTo("drop", el, "Dentist", { clientY: 4 * 55 });
    expect(loadTodos(T).find((t) => t.id === "Dentist")).toMatchObject({ start: 600, duration: 60 });
    dragTo("drop", el, "", { clientY: 10 });
    fireEvent.click(el.querySelector("[data-block='Report']")!);
    expect(screen.getByRole("dialog", { name: "Task details" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Close details"));
    const row = tasks().getByText("Milk").closest("li")!;
    const setData = vi.fn();
    fireEvent(row, createEvent.dragStart(row, { dataTransfer: { setData } }));
    expect(setData).toHaveBeenCalledWith("text/todo-id", "Milk");
  });

  it("changes a block's length by its bottom edge at 55 px an hour, and adds a task in a tapped slot", async () => {
    updateDayLog(T, { wake: "06:00" });
    saveTodos([todo("Report", { start: 600, duration: 60 })], T);
    open();
    const el = await grid();
    await waitFor(() => expect(el.style.height).toBe(px(18)));
    const handle = within(el.querySelector<HTMLElement>("[data-block='Report']")!).getByTestId("resize-handle");
    act(() => void handle.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientY: 300 })));
    act(() => void window.dispatchEvent(new MouseEvent("pointermove", { clientY: 355 }))); // an hour of 55 px
    act(() => void window.dispatchEvent(new MouseEvent("pointerup")));
    expect(loadTodos(T)[0].duration).toBe(120);
    fireEvent.click(el, { clientY: 8.5 * 55 + 5 }); // 6 AM + 8.5 hours = 2:30 PM
    fireEvent.change(screen.getByLabelText("What's planned at 2:30 PM?"), { target: { value: "Tea" } });
    fireEvent.keyDown(screen.getByLabelText("What's planned at 2:30 PM?"), { key: "Enter" });
    expect(loadTodos(T).find((t) => t.text === "Tea")).toMatchObject({ start: 870 });
  });

  it("has the Done lane, with each tick at its time", async () => {
    updateDayLog(T, { wake: "06:40", drinks: [{ at: 405, ml: 250 }] });
    saveTodos([todo("Reply", { completed: true, doneAt: new Date(2026, 10, 8, 8, 5).getTime() })], T);
    open();
    await grid();
    const marks = within(screen.getByRole("region", { name: "Hours" })).getAllByTestId("day-mark");
    expect(marks.map((m) => m.textContent)).toEqual(["🌅06:40", "💧06:45", "✓08:05"]);
  });

  it("opens a task from the hours in the large window, since a block there can't grow", async () => {
    saveTodos([todo("Report", { start: 570, duration: 90 })], T);
    open();
    const el = await grid();
    fireEvent.click(el.querySelector("[data-block='Report']")!);
    const details = screen.getByRole("dialog", { name: "Task details" });
    expect(details.getAttribute("aria-modal")).toBe("true");
    fireEvent.click(within(details).getByLabelText("Close"));
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
    expect(screen.getByTestId("timeline-grid")).toBeTruthy();
  });
});

describe("day tools behind ⋯ (phone)", () => {
  it("keeps the view, templates, the reminders lead and filters behind ⋯, with Auto-plan beside it", async () => {
    saveTodos([todo("Write")], T);
    open();
    const more = await screen.findByRole("button", { name: "Day tools" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText("Reminders")).toBeNull();
    expect(screen.queryByRole("group", { name: "Show" })).toBeNull();
    fireEvent.click(screen.getByText("Auto-plan"));
    expect(screen.getByRole("region", { name: "Proposed schedule" })).toBeTruthy();
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("group", { name: "View" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Show" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Templates" }));
    expect(screen.getByLabelText("Template name")).toBeTruthy();
    expect((screen.getByLabelText("Reminders") as HTMLSelectElement).options.length).toBeGreaterThan(2); // the lead is there to change
    fireEvent.click(more);
    expect(screen.queryByLabelText("Reminders")).toBeNull();
    expect(screen.queryByLabelText("Template name")).toBeNull();
  });

  it("says when a filter hides tasks once ⋯ is closed, and shows all again", async () => {
    saveTodos([todo("Report", { tag: "work" }), todo("Laundry", { tag: "home" })], T);
    open();
    await showTools();
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    fireEvent.click(screen.getByRole("button", { name: "Day tools" }));
    expect(tasks().queryByText("Report")).toBeNull();
    fireEvent.click(screen.getByText("Filtered: show all 2 tasks"));
    expect(tasks().getByText("Report")).toBeTruthy();
  });
});

describe("day tools", () => {
  it("proposes times for unscheduled tasks, lets each be changed or left out, and applies the plan", async () => {
    updateDayLog(T, { wake: "07:00", sleep: "23:00" });
    saveTodos([todo("Write", { priority: "high", duration: 60 }), todo("Read", { duration: 30 }), todo("Calls", { duration: 45 }), todo("Daily", { dailyId: "d1" })], T);
    open();
    fireEvent.click(await screen.findByText("Auto-plan"));
    const plan = within(screen.getByRole("region", { name: "Proposed schedule" }));
    expect(plan.getByText(/Proposed between 7 AM and 11 PM, most important first/)).toBeTruthy();
    expect(plan.getByText(/Left out 1 repeating task/)).toBeTruthy();
    fireEvent.change(plan.getByLabelText("Start time for “Read”"), { target: { value: "16:00" } });
    fireEvent.change(plan.getByLabelText("Start time for “Read”"), { target: { value: "" } }); // ignored
    fireEvent.change(plan.getByLabelText("Length of “Read”"), { target: { value: "45" } });
    fireEvent.click(plan.getByLabelText("Leave “Calls” out"));
    fireEvent.click(plan.getByText("Apply"));
    expect(await flashed("Scheduled 2 tasks")).toBeTruthy();
    expect(loadTodos(T).find((t) => t.id === "Read")).toMatchObject({ start: 960, duration: 45 });
    expect(loadTodos(T).find((t) => t.id === "Write")!.start).toBeDefined();
    expect(loadTodos(T).find((t) => t.id === "Calls")!.start).toBeUndefined();
    fireEvent.click(screen.getByText("Auto-plan"));
    fireEvent.click(within(screen.getByRole("region", { name: "Proposed schedule" })).getByText("Cancel"));
    expect(screen.queryByRole("region", { name: "Proposed schedule" })).toBeNull();
  });

  it("says when there's no free time, and what didn't fit", async () => {
    updateDayLog(T, { wake: "22:00", sleep: "23:00" }); // an hour free, tonight
    saveTodos([todo("Big", { duration: 240 })], T);
    open();
    fireEvent.click(await screen.findByText("Auto-plan"));
    const plan = within(screen.getByRole("region", { name: "Proposed schedule" }));
    expect(plan.getByText(/No free time between/)).toBeTruthy();
    expect(plan.getByText("Didn't fit: Big")).toBeTruthy();
    expect((plan.getByText("Apply") as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves a day as a template, applies it to another day, and deletes it after a second tap", async () => {
    open();
    await showTools();
    fireEvent.click(screen.getByRole("button", { name: "Templates" }));
    const panel = () => within(screen.getByRole("region", { name: "Day templates" }));
    expect(panel().getByText(/Save a day's tasks and times as a layout/)).toBeTruthy();
    fireEvent.change(panel().getByLabelText("Template name"), { target: { value: "Workday" } });
    fireEvent.submit(panel().getByLabelText("Template name"));
    expect(await flashed("This day has no one-off tasks to save")).toBeTruthy();
    fireEvent.submit(panel().getByLabelText("Template name")); // still named: tries again
    saveTodos([todo("Standup", { start: 600, duration: 15 }), todo("Review")], T);
    fireEvent.submit(panel().getByLabelText("Template name"));
    expect(await flashed("Saved “Workday” with 2 tasks")).toBeTruthy();
    fireEvent.submit(panel().getByLabelText("Template name")); // emptied: nothing
    fireEvent.click(screen.getByLabelText("Next day"));
    await heading("Tomorrow");
    fireEvent.click(screen.getByRole("button", { name: "Templates" }));
    fireEvent.click(panel().getByLabelText("Apply “Workday”"));
    expect(await flashed("Added 2 tasks from “Workday”")).toBeTruthy();
    expect(loadTodos("2026-11-09").map((t) => t.text).sort()).toEqual(["Review", "Standup"]);
    fireEvent.click(panel().getByLabelText("Apply “Workday”"));
    expect(await flashed("Everything in “Workday” is already on this day")).toBeTruthy();
    fireEvent.click(panel().getByLabelText("Delete “Workday”"));
    fireEvent.click(panel().getByText("Delete it?"));
    expect(panel().queryByText("Workday")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Templates" }));
    expect(screen.queryByRole("region", { name: "Day templates" })).toBeNull();
  });

  it("turns reminders on, or explains why it can't, and off again", async () => {
    resetNotifications();
    open();
    await showTools();
    const select = screen.getByLabelText("Reminders");
    fireEvent.change(select, { target: { value: "5" } });
    expect(await flashed("This browser can't show notifications")).toBeTruthy();
    vi.stubGlobal("Notification", FakeNotification);
    FakeNotification.permission = "denied";
    fireEvent.change(select, { target: { value: "5" } });
    expect(await flashed("Notifications are blocked for this site")).toBeTruthy();
    FakeNotification.permission = "default";
    FakeNotification.requestPermission.mockResolvedValueOnce("granted");
    fireEvent.change(select, { target: { value: "10" } });
    expect(await flashed("Reminders on while this page is open")).toBeTruthy();
    expect(localStorage.getItem("reel-radar-reminder-lead")).toBe("10");
    expect((select as HTMLSelectElement).value).toBe("10");
    fireEvent.change(select, { target: { value: "" } });
    expect(localStorage.getItem("reel-radar-reminder-lead")).toBeNull();
  });

  it("reminds about a block coming up while the page is open, once", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    localStorage.setItem("reel-radar-reminder-lead", "5");
    saveTodos([todo("Meeting", { start: 583, duration: 30 })], T);
    open();
    await waitFor(() => expect(FakeNotification.sent.map((n) => n.title)).toEqual(["Meeting"]));
    fireEvent.click(screen.getByLabelText("Next day"));
    fireEvent.click(screen.getByLabelText("Previous day"));
    await line().findByText("Meeting");
    expect(FakeNotification.sent).toHaveLength(1);
  });

  it("says once when a focus session's planned time is up", async () => {
    resetNotifications();
    vi.stubGlobal("Notification", FakeNotification);
    saveTodos([todo("Sprint", { start: 570, duration: 15, spent: 20 })], T);
    open();
    fireEvent.click(within(await screen.findByRole("region", { name: "Under way" })).getByText("Focus"));
    await waitFor(() => expect(FakeNotification.sent).toEqual([{ title: "Time's up: Sprint", body: "Your planned time for this block is over." }]));
    expect(screen.getByTestId("focus-big-clock").textContent).toMatch(/^\+5:00$/);
  });
});

describe("filtering the list", () => {
  it("shows all, open or done tasks, by words and by tag, and offers to search every day", async () => {
    saveTodos([todo("Report", { tag: "work", note: "quarterly numbers" }), todo("Laundry", { tag: "home" }), todo("Gym", { completed: true })], T);
    open();
    await tasks().findByText("Report");
    await showTools();
    // What the tray and the timeline show together.
    const names = () => [...document.querySelectorAll<HTMLElement>("[data-task]")].map((el) => el.dataset.task);
    fireEvent.click(screen.getByRole("button", { name: "active (2)" }));
    expect(names()).toEqual(["Report", "Laundry"]);
    fireEvent.click(screen.getByRole("button", { name: "done (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "1 done" }));
    expect(names()).toEqual(["Gym"]);
    fireEvent.click(screen.getByRole("button", { name: "all" }));
    fireEvent.change(screen.getByLabelText("Filter this day"), { target: { value: "QUARTERLY" } });
    expect(names()).toEqual(["Report"]);
    fireEvent.change(screen.getByLabelText("Filter this day"), { target: { value: "dentist" } });
    expect(screen.getByText("No tasks match this filter.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Search every day →" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Filter this day"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(names()).toEqual(["Laundry"]);
    // The chosen tag stays offered on a day without it.
    fireEvent.click(screen.getByLabelText("Next day"));
    saveTodos([todo("Other", { tag: "work" })], "2026-11-09");
    fireEvent.click(screen.getByLabelText("Previous day"));
    fireEvent.click(screen.getByLabelText("Next day"));
    await waitFor(() => expect(screen.getByText("No tasks match this filter.")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Search every day →" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All tags" }));
    expect(names()).toEqual(["Other"]);
  });

  it("when everything's done, offers to plan the next day", async () => {
    saveTodos([todo("Gym", { completed: true })], T);
    open();
    fireEvent.click(await screen.findByText("Plan tomorrow"));
    expect(await heading("Tomorrow")).toBeTruthy();
  });
});
