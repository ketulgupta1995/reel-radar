// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { bill } from "@/test/money";
import { savedSavings, seedMoney } from "@/test/moneyPage";
import { requests, routeFetch } from "@/test/pages";
import { T, add, at, flashed, line, open, todo } from "@/test/planner";
import { loadFocusSound, saveFocusSound } from "@/lib/todos/focusSound";
import { loadDailyTasks, loadTodos, saveTodos } from "@/lib/todos/todos";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(9, 40);
  routeFetch();
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/todos");
});

const openTask = async (text: string) => {
  fireEvent.click(await screen.findByLabelText(`Open “${text}”`));
  return within(screen.getByRole("dialog", { name: "Task details" }));
};

describe("repeat after it's done", () => {
  it("is picked in the task's details, and says when it's back once done", async () => {
    saveTodos([todo("Haircut")], T);
    open();
    const d = await openTask("Haircut");
    fireEvent.click(d.getByText("Make it repeat"));
    fireEvent.change(d.getByLabelText("How it repeats"), { target: { value: "after" } });
    expect(loadDailyTasks()[0].after).toBe(30);
    fireEvent.change(d.getByLabelText("How many days after it's done"), { target: { value: "45" } });
    expect(loadDailyTasks()[0].after).toBe(45);
    fireEvent.click(d.getByLabelText("Close"));
    fireEvent.click(screen.getByLabelText("Mark “Haircut” done"));
    await waitFor(() => expect(loadDailyTasks()[0].lastDone).toBe(T));
    fireEvent.click(await screen.findByText("1 done"));
    const again = await openTask("Haircut");
    expect(again.getByText("Last done Nov 8 · back on Dec 23")).toBeTruthy();
  });

  it("can be typed in the add box", async () => {
    open();
    await screen.findByLabelText("Add a task");
    add("Haircut every! 30 days");
    await waitFor(() => expect(loadDailyTasks()[0]).toMatchObject({ text: "Haircut", after: 30 }));
  });
});

describe("hide until", () => {
  it("takes a task off the day until then, and Undo brings it back", async () => {
    saveTodos([todo("Renew passport", { due: "2026-11-12" })], T);
    open();
    const d = await openTask("Renew passport");
    fireEvent.change(d.getByLabelText("Day it comes back"), { target: { value: "2026-12-01" } });
    expect(d.getByText(/after its Nov 12 deadline/)).toBeTruthy();
    fireEvent.click(d.getByText("Hide"));
    await flashed(/Hidden until/);
    expect(loadTodos(T)).toEqual([]);
    expect(loadTodos("2026-12-01")[0].hideUntil).toBe("2026-12-01");
    fireEvent.click(screen.getByText("Undo"));
    await waitFor(() => expect(loadTodos(T).map((t) => t.text)).toEqual(["Renew passport"]));
    expect(loadTodos("2026-12-01")).toEqual([]);
    expect(loadTodos(T)[0]).not.toHaveProperty("hideUntil");
  });

  it("has a week and a month at a tap, and marks the task on the day it's back", async () => {
    saveTodos([todo("Gift", { hideUntil: T }), todo("Paint")], T);
    open();
    expect(await screen.findByText("back today")).toBeTruthy();
    fireEvent.click((await openTask("Paint")).getByText("1 week"));
    await flashed(/Hidden until/);
    expect(loadTodos("2026-11-15").map((t) => t.text)).toEqual(["Paint"]);
  });
});

describe("travel time", () => {
  it("is set beside the time, and shows when to leave", async () => {
    saveTodos([todo("Dentist", { start: 18 * 60, duration: 60 })], T);
    open();
    const d = await openTask("Dentist");
    fireEvent.change(d.getByLabelText("Travel time"), { target: { value: "30" } });
    expect(d.getByText("Leave by 5:30 PM")).toBeTruthy();
    expect(loadTodos(T)[0].travel).toBe(30);
    expect(line().getByText("leave by 5:30 PM")).toBeTruthy();
    expect(line().getByText("Free until 5:30")).toBeTruthy();
    fireEvent.change(d.getByLabelText("Travel time"), { target: { value: "0" } });
    expect(loadTodos(T)[0]).not.toHaveProperty("travel");
  });
});

describe("bills from Money", () => {
  const seedBills = () => {
    seedMoney({ today: T, savings: { recurring: [bill("Power", 1800, 8), bill("Rent", 20000, 5), bill("Phone", 500, 9), bill("Index fund", 5000, 8, { kind: "saving" })] } });
    at(9, 40);
  };

  it("are there on the day they're due, late ones too, without an amount and outside the planner's data", async () => {
    seedBills();
    const fetch = routeFetch();
    open();
    const list = within(await screen.findByRole("list", { name: "Bills due" }));
    expect(list.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["RentBill · was due Nov 5Paid", "Index fundSaving · due todayPaid", "PowerBill · due todayPaid"]);
    expect(document.body.textContent).not.toMatch(/1,?800|20,?000/);
    expect(loadTodos(T)).toEqual([]);
    const sent = requests(fetch, "/api/sync").filter((r) => r.init?.method === "POST" && r.url.search.includes("planner"));
    expect(JSON.stringify(sent)).not.toContain("Rent");
  });

  it("are marked paid in Money, with undo", async () => {
    seedBills();
    open();
    fireEvent.click(await screen.findByLabelText("Power is paid"));
    await flashed("Paid: Power");
    expect(savedSavings().ticks).toMatchObject([{ id: "power:2026-11", state: "paid" }]);
    await waitFor(() => expect(screen.queryByLabelText("Power is paid")).toBeNull());
    fireEvent.click(screen.getByText("Undo"));
    expect(await screen.findByLabelText("Power is paid")).toBeTruthy();
    expect(savedSavings().ticks).toEqual([]);
  });

  it("show on a later day only when due then, never on a past one, and not under a filter", async () => {
    seedBills();
    open();
    await screen.findByRole("list", { name: "Bills due" });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(await screen.findByLabelText("Phone is paid")).toBeTruthy();
    expect(screen.queryByLabelText("Rent is paid")).toBeNull();
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    await waitFor(() => expect(screen.queryByRole("list", { name: "Bills due" })).toBeNull());
  });
});

describe("focus sounds", () => {
  it("have no buttons on the focus screen until switched on in Settings", async () => {
    saveTodos([todo("Write", { start: 570, duration: 60 })], T);
    open();
    fireEvent.click(await screen.findByText("Focus"));
    expect(screen.queryByRole("group", { name: "Focus sound" })).toBeNull();
    fireEvent.click(screen.getByLabelText("Minimise focus"));
    fireEvent.click(screen.getByLabelText("Settings"));
    fireEvent.click(await screen.findByText("Focus sounds"));
    fireEvent.click(within(screen.getByRole("group", { name: "Focus sounds" })).getByText("On"));
    fireEvent.click(within(screen.getByRole("group", { name: "Sound" })).getByText("White noise"));
    expect(loadFocusSound()).toEqual({ on: true, kind: "white" });
    fireEvent.click(within(screen.getByRole("group", { name: "Focus sounds" })).getByText("Off"));
    expect(loadFocusSound().on).toBe(false);
  });

  it("can be changed or made quiet while focusing", async () => {
    saveFocusSound({ on: true, kind: "rain" });
    saveTodos([todo("Write", { start: 570, duration: 60 })], T);
    open();
    fireEvent.click(await screen.findByText("Focus"));
    const group = within(screen.getByRole("group", { name: "Focus sound" }));
    expect(group.getByText("Rain").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(group.getByText("Quiet"));
    expect(loadFocusSound()).toEqual({ on: true, kind: "quiet" });
  });
});

describe("the year in Stats", () => {
  it("sums the year up and leads to the goals for the next one", async () => {
    saveTodos([todo("Write", { completed: true, tag: "work" }), todo("Tax", { postponed: 4, whys: [{ at: T, why: "boring" }] })], T);
    window.history.replaceState(null, "", "/todos#stats");
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Year" }));
    expect(screen.getByRole("heading", { name: "Your 2026" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Period" })).toBeNull();
    expect(within(screen.getByRole("group", { name: "Year summary" })).getByText("of 2 planned")).toBeTruthy();
    expect(screen.getByText(/Moved most: “Tax”, 4 times/)).toBeTruthy();
    fireEvent.click(screen.getByText("Plan goals for 2027"));
    expect(window.location.hash).toBe("#plans/goals");
  });

  it("says so when there's nothing yet", async () => {
    window.history.replaceState(null, "", "/todos#stats");
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Year" }));
    expect(screen.getByText(/Nothing here yet/)).toBeTruthy();
  });
});
