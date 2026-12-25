// @vitest-environment jsdom
// Today's own moves on a phone: the Any time tray, holding a task to drag it, the slim header and opening at now.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { loadDayLog, loadTodos, saveTodos, updateDayLog } from "@/lib/todos/todos";
import { T, Y, todo, at, open, tasks, line, heading, showHours, tiles } from "@/test/planner";
import { pass } from "@/test/timers";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.documentElement.scrollTop = 0;
});

const tray = () => screen.getByRole("region", { name: "Any time" });
const bar = () => within(tray()).getByRole("heading", { level: 2 }).querySelector("button")!;
const isOpen = () => bar().getAttribute("aria-expanded") === "true";
const pointer = (type: string, x: number, y: number, extra: object = {}) => Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }), extra);
const filled = () => {
  updateDayLog(T, { wake: "06:45", weight: 71 });
  updateDayLog(Y, { sleep: "23:00" });
};

describe("the Any time tray", () => {
  it("says what waits on its bar, opens on a tap, and closes on a tap outside", async () => {
    saveTodos([todo("Bill"), todo("Cake"), todo("Gym", { start: 1080 })], T);
    open();
    await tasks().findByText("Bill");
    expect(bar().textContent).toBe("Any time · 2");
    expect(isOpen()).toBe(false);
    fireEvent.click(bar());
    expect(isOpen()).toBe(true);
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull(); // the add box is there instead
    fireEvent.click(screen.getByRole("button", { name: "Close the tray" }));
    expect(isOpen()).toBe(false);
  });

  it("follows a pull up or down, not a nudge or a mouse", async () => {
    saveTodos([todo("Bill")], T);
    open();
    await tasks().findByText("Bill");
    const pull = (dy: number, extra?: object) => {
      const el = screen.getByTestId("tray-handle");
      act(() => void el.dispatchEvent(pointer("pointerdown", 100, 600, extra)));
      act(() => void el.dispatchEvent(pointer("pointermove", 100, 600 + dy, extra)));
      act(() => void el.dispatchEvent(pointer("pointerup", 100, 600 + dy, extra)));
      fireEvent.click(bar()); // the tap a browser sends after it
    };
    pull(-60);
    expect(isOpen()).toBe(true);
    pull(20); // a nudge: neither closes it nor counts as a tap
    expect(isOpen()).toBe(true);
    pull(80);
    expect(isOpen()).toBe(false);
    const el = screen.getByTestId("tray-handle");
    act(() => void el.dispatchEvent(pointer("pointerdown", 100, 600)));
    act(() => void el.dispatchEvent(pointer("pointermove", 100, 540)));
    act(() => void el.dispatchEvent(pointer("pointercancel", 100, 540)));
    act(() => void el.dispatchEvent(pointer("pointerdown", 100, 600, { pointerType: "mouse" })));
    act(() => void el.dispatchEvent(pointer("pointermove", 100, 500, { pointerType: "mouse" })));
    act(() => void el.dispatchEvent(pointer("pointerup", 100, 500, { pointerType: "mouse" })));
    expect(isOpen()).toBe(false);
  });

  it("opens with the cursor in the add box from +, from N, and from an empty bar", async () => {
    open();
    const input = await screen.findByLabelText("Add a task");
    for (const go of [() => fireEvent.click(screen.getByRole("button", { name: "New task" })), () => fireEvent.keyDown(document.body, { key: "n" }), () => fireEvent.click(bar())]) {
      expect(bar().textContent).toBe("Add a task");
      go();
      expect(isOpen()).toBe(true);
      expect(document.activeElement).toBe(input);
      (input as HTMLInputElement).blur();
      fireEvent.click(screen.getByRole("button", { name: "Close the tray" }));
    }
  });

  it("names what's left from earlier when nothing else waits", async () => {
    saveTodos([todo("Old one")], "2026-11-05");
    open();
    await screen.findByRole("region", { name: "Left from earlier" });
    expect(bar().textContent).toBe("1 left from earlier");
    fireEvent.click(bar());
    expect(isOpen()).toBe(true);
  });

  it("goes down when the hour view is picked, which can be left again", async () => {
    saveTodos([todo("Gym", { start: 1080 })], T);
    open();
    await line().findByText("Gym");
    fireEvent.click(bar());
    await showHours();
    expect(isOpen()).toBe(false);
    expect(screen.getByTestId("timeline-grid")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Wrap-up" })).toBeTruthy();
  });
});

describe("holding a task", () => {
  const hold = async (el: Element, extra?: object) => {
    await act(async () => pass(400, () => el.dispatchEvent(pointer("pointerdown", 100, 700, extra))));
  };
  const move = (x: number, y: number) => act(() => void window.dispatchEvent(pointer("pointermove", x, y)));
  const drop = (type = "pointerup") => act(() => void window.dispatchEvent(pointer(type, 0, 0)));
  const under = (el: Element | null) => Object.assign(document, { elementFromPoint: () => el });
  afterEach(() => {
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });
  const opener = (text: string) => screen.getByLabelText(`Open “${text}”`);

  it("drags it out of the tray onto a time, with the tray going down on the way", async () => {
    vi.stubGlobal("scrollBy", vi.fn());
    saveTodos([todo("Cake"), todo("Call", { start: 720, duration: 30 })], T);
    open();
    await tasks().findByText("Cake");
    fireEvent.click(bar());
    tray().getBoundingClientRect = () => ({ top: 500 }) as DOMRect;
    await hold(opener("Cake"));
    move(100, 600); // still over the tray
    expect(isOpen()).toBe(true);
    move(100, 300);
    expect(isOpen()).toBe(false);
    const slot = document.querySelector("[data-slot-time='840']")!;
    expect(slot.textContent).toBe("2 PM");
    expect(document.querySelector("[data-slot-time='720']")).toBeNull(); // Call has that time
    under(slot);
    move(100, 320);
    expect(document.querySelector("[data-slot-time='840']")!.className).toContain("bg-gold");
    drop();
    expect(loadTodos(T).find((t) => t.id === "Cake")).toMatchObject({ start: 840, duration: 60 });
    expect(line().getByText("Cake")).toBeTruthy();
    expect(document.querySelector("[data-slot-time]")).toBeNull();
    fireEvent.click(opener("Cake")); // the tap that ends the hold opens nothing
    expect(screen.queryByRole("dialog", { name: "Task details" })).toBeNull();
  });

  it("moves a block to another time, and drops nothing off the times or when it's cancelled", async () => {
    at(9, 41);
    vi.stubGlobal("scrollBy", vi.fn());
    saveTodos([todo("Call", { start: 720, duration: 30 })], T);
    open();
    await line().findByText("Call");
    await hold(opener("Call"));
    under(null);
    move(100, 50); // the page scrolls near an edge
    expect(window.scrollBy).toHaveBeenCalledWith(0, -10);
    move(100, 750);
    drop();
    expect(loadTodos(T)[0].start).toBe(720);
    await hold(opener("Call"));
    move(100, 300);
    under(document.querySelector("[data-slot-time='900']"));
    move(100, 310);
    drop("pointercancel");
    expect(loadTodos(T)[0].start).toBe(720);
    await hold(opener("Call"));
    move(100, 300);
    under(document.querySelector("[data-slot-time='900']"));
    move(100, 310);
    drop();
    expect(loadTodos(T)[0]).toMatchObject({ start: 900, duration: 30 });
  });

  it("reorders the tray's tasks when it stays over them", async () => {
    at(9, 42);
    saveTodos(["a1", "b1", "c1"].map((id, i) => todo(id, { createdAt: `2026-11-01T00:00:0${i}.000Z` })), T);
    open();
    await tasks().findByText("a1");
    const names = () => tasks().getAllByRole("listitem").map((li) => li.dataset.task).filter(Boolean);
    tray().getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    names().forEach((id, i) => {
      opener(id!).closest("li")!.getBoundingClientRect = () => ({ top: i * 100, height: 100 }) as DOMRect;
    });
    await hold(opener("c1"));
    move(100, 30);
    expect(screen.getByTestId("drop-line")).toBeTruthy();
    drop();
    expect(names()).toEqual(["c1", "a1", "b1"]);
  });

  it("isn't a hold when the finger moves first, from the tick, or with a mouse", async () => {
    at(9, 43);
    saveTodos([todo("Cake")], T);
    open();
    await tasks().findByText("Cake");
    tray().getBoundingClientRect = () => ({ top: 500 }) as DOMRect; // so 300 is off the tray, where a held task shows the times
    await act(async () =>
      pass(400, () => {
        opener("Cake").dispatchEvent(pointer("pointerdown", 100, 700));
        window.dispatchEvent(pointer("pointermove", 100, 670)); // a scroll
      })
    );
    move(100, 300);
    expect(document.querySelector("[data-slot-time]")).toBeNull();
    drop();
    await hold(screen.getByLabelText("Mark “Cake” done"));
    move(100, 300);
    expect(document.querySelector("[data-slot-time]")).toBeNull();
    drop();
    await hold(opener("Cake"), { pointerType: "mouse" });
    move(100, 300);
    expect(document.querySelector("[data-slot-time]")).toBeNull();
    drop();
  });
});

describe("opening at now", () => {
  const page = document.documentElement;
  // jsdom has no layout: the line at now stands 900 px down the page.
  const layout = () =>
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const top = this.hasAttribute("data-now-anchor") ? 900 - page.scrollTop : 0;
      return { top, bottom: top + 100, height: 100 } as DOMRect;
    });

  it("scrolls to the line at now, and leaves the page alone once it's touched", async () => {
    filled();
    saveTodos([todo("Report", { start: 570, duration: 90 }), todo("Gym", { completed: true, doneAt: 1 })], T);
    layout();
    open();
    await waitFor(() => expect(page.scrollTop).toBe(840));
    fireEvent.wheel(window);
    page.scrollTop = 300;
    fireEvent.click(line().getByText("Finish")); // the day changes, the scroll doesn't
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(page.scrollTop).toBe(300);
    // Tapping Today again goes back to now.
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Today"));
    await waitFor(() => expect(page.scrollTop).toBe(840));
  });

  it("stays at the top while the check-in waits there, and starts another day at the top", async () => {
    layout();
    const { unmount } = open();
    await screen.findByRole("region", { name: "Check-in" });
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(page.scrollTop).toBe(0);
    unmount();
    cleanup();
    filled();
    open();
    await waitFor(() => expect(page.scrollTop).toBe(840));
    fireEvent.click(screen.getByLabelText("Next day"));
    await heading("Tomorrow");
    expect(page.scrollTop).toBe(0);
    fireEvent.click(screen.getByLabelText("Go to today"));
    await waitFor(() => expect(page.scrollTop).toBe(840));
  });

  it("goes back to where it was, not to now, after Back", async () => {
    filled();
    layout();
    open();
    await waitFor(() => expect(page.scrollTop).toBe(840));
    page.scrollTop = 120;
    fireEvent.click(within(screen.getByRole("navigation", { name: "Planner tabs" })).getByText("Stats"));
    await screen.findByRole("heading", { name: "Stats" });
    act(() => window.history.back());
    await heading("Today");
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(page.scrollTop).toBe(120);
  });
});

describe("the header on a phone", () => {
  it("drops to one line once the page is scrolled, with the count beside the title", async () => {
    saveTodos([todo("Gym", { completed: true }), todo("Bill")], T);
    open();
    await heading("Today");
    const kicker = screen.getByText("Sun · Nov 8");
    expect(kicker.className).not.toContain("max-lg:hidden");
    expect(screen.getAllByText(/1\/2 done/)).toHaveLength(1);
    document.documentElement.scrollTop = 200;
    fireEvent.scroll(window);
    expect(kicker.className).toContain("max-lg:hidden");
    expect(screen.getAllByText(/1\/2 done/)).toHaveLength(2); // one of them hidden by CSS
    document.documentElement.scrollTop = 0;
    fireEvent.scroll(window);
    expect(kicker.className).not.toContain("max-lg:hidden");
  });

  it("folds the check-in out and in on another day too, where water still takes one tap", async () => {
    open();
    fireEvent.click(await screen.findByLabelText("Previous day"));
    await heading("Yesterday");
    fireEvent.click(screen.getByLabelText("Open the check-in"));
    expect(screen.getByLabelText("Weight in kg")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Fold the check-in"));
    fireEvent.click(screen.getByLabelText("More water"));
    expect(loadDayLog(Y).water).toBe(250);
  });
});

describe("water on the timeline", () => {
  it("folds with what's done without being counted, drinks in a row as one", async () => {
    updateDayLog(T, { water: 500, drinks: [{ at: 480, ml: 250 }, { at: 540, ml: 250 }] });
    open();
    fireEvent.click(await line().findByRole("button", { name: "Water" }));
    expect(line().getByText("500 ml · 2 drinks until 9 AM")).toBeTruthy();
    fireEvent.click(tiles().getByRole("button", { name: /^Bath/ })); // 9:40
    fireEvent.click(screen.getByLabelText("More water"));
    expect(line().getByText("1 done")).toBeTruthy();
    expect(line().getByText("500 ml · 2 drinks until 9 AM")).toBeTruthy();
    expect(line().getByText("250 ml")).toBeTruthy();
  });
});

describe("habits on the timeline", () => {
  it("come in when they're ticked, folded with what's done, and go when unticked", async () => {
    saveTodos([todo("Gym", { completed: true, doneAt: new Date(2026, 10, 8, 8, 0).getTime() })], T);
    open();
    await line().findByText("1 done");
    fireEvent.click(tiles().getByRole("button", { name: /^Bath/ }));
    fireEvent.click(line().getByText("2 done"));
    const row = line().getByText("Bath").closest("li")!;
    expect(row.textContent).toContain("9:40");
    fireEvent.click(tiles().getByRole("button", { name: /1 done/ }));
    fireEvent.click(tiles().getByRole("button", { name: /^Bath/ }));
    expect(line().queryByText("Bath")).toBeNull();
    expect(line().getByText("1 done")).toBeTruthy();
  });

  it("show a number with its amount, also in the hour view", async () => {
    open();
    await heading("Today");
    fireEvent.click(tiles().getByRole("button", { name: /^Walk/ }));
    const input = tiles().getByLabelText("Walk, steps");
    fireEvent.change(input, { target: { value: "8000" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(line().getByText("1 done"));
    expect(line().getByText("8,000 steps")).toBeTruthy();
    await showHours();
    expect(within(screen.getByRole("region", { name: "Hours" })).getByTitle(/Walk · 8,000 steps/)).toBeTruthy();
  });
});
