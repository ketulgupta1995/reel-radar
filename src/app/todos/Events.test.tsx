// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { loadEvents, saveEvent } from "@/lib/todos/plannerSettings";
import { loadTodos } from "@/lib/todos/todos";
import { routeFetch } from "@/test/pages";
import { Events } from "./Events";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 9, 10)); // 9 Dec 2026
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});
afterEach(() => vi.useRealTimers());

const form = () => within(screen.getByRole("form"));
function fill(name: string, date: string, emoji = "", yearly = false) {
  fireEvent.change(form().getByLabelText("Event name"), { target: { value: name } });
  fireEvent.change(form().getByLabelText("Event date"), { target: { value: date } });
  fireEvent.change(form().getByLabelText("Emoji"), { target: { value: emoji } });
  if (yearly) fireEvent.click(form().getByLabelText("Every year"));
}

describe("Events", () => {
  it("adds events and lists them soonest first, with past ones folded away", () => {
    render(<Events />);
    expect(screen.getByText(/No events yet/)).toBeTruthy();
    fill("Goa trip", "2026-12-21", "✈️");
    fireEvent.submit(screen.getByRole("form"));
    fill("Mom", "1960-12-25", "🎂", true);
    fireEvent.submit(screen.getByRole("form"));
    fill("Exam", "2026-12-01");
    fireEvent.submit(screen.getByRole("form"));
    fill("Party", "2026-12-09");
    fireEvent.submit(screen.getByRole("form"));
    fill("Call", "2026-12-10");
    fireEvent.submit(screen.getByRole("form"));
    const rows = within(screen.getByRole("list", { name: "Events" })).getAllByRole("listitem").map((li) => li.textContent);
    const names = within(screen.getByRole("list", { name: "Events" })).getAllByRole("listitem").map((li) => li.querySelector(".font-extrabold")!.textContent);
    expect(names).toEqual(["Party", "Call", "Goa trip", "Mom"]);
    expect(rows[1]).toContain("tomorrow");
    expect(rows[0]).toContain("today");
    expect(rows[2]).toContain("in 12 days12d");
    expect(rows[3]).toContain("every year · in 16 days");
    expect(screen.getByText("Past · 1")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Past events" })).getByText("Exam")).toBeTruthy();
    expect((form().getByLabelText("Event name") as HTMLInputElement).value).toBe("");
  });

  it("says what's wrong, edits one in place and deletes one", () => {
    saveEvent({ name: "Goa", date: "2026-12-21", emoji: "✈️" });
    render(<Events />);
    fill("", "2026-12-21");
    fireEvent.submit(screen.getByRole("form"));
    expect(screen.getByRole("alert").textContent).toBe("Give the event a name");

    fireEvent.click(screen.getByLabelText("Change ✈️ Goa"));
    expect((form().getByLabelText("Event name") as HTMLInputElement).value).toBe("Goa");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(form().getByLabelText("Event name"), { target: { value: "Goa trip" } });
    fireEvent.click(form().getByText("Save"));
    expect(loadEvents()).toMatchObject([{ name: "Goa trip", emoji: "✈️" }]);
    expect(form().getByText("Add event")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Change ✈️ Goa trip"));
    fireEvent.click(form().getByText("Cancel"));
    expect((form().getByLabelText("Event name") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByLabelText("Delete ✈️ Goa trip"));
    expect(loadEvents()).toEqual([]);
  });
});

describe("getting ready", () => {
  it("offers steps for the event, and puts the ones already due on today's list", async () => {
    routeFetch();
    render(<Events />);
    expect(screen.queryByText(/Get ready/)).toBeNull(); // nothing until the event has a name
    fill("Mom's birthday", "2026-12-14", "🎂");
    fireEvent.click(form().getByRole("button", { name: /Buy a gift/ }));
    expect((form().getByLabelText("Step 1") as HTMLInputElement).value).toBe("Buy a gift");
    fireEvent.click(form().getByText("+ My own step"));
    fireEvent.change(form().getByLabelText("Step 2"), { target: { value: "Order cake" } });
    fireEvent.change(form().getByLabelText("When to do step 2"), { target: { value: "2" } });
    fireEvent.click(form().getByText("+ My own step")); // left empty: not saved
    fireEvent.click(form().getByRole("button", { name: /Call and wish/ }));
    fireEvent.click(form().getByLabelText("Remove step 4"));
    fireEvent.submit(screen.getByRole("form"));

    expect((await screen.findByRole("status")).textContent).toBe("On today's list now: Buy a gift");
    expect(loadTodos("2026-12-09")).toEqual([expect.objectContaining({ text: "Buy a gift", due: "2026-12-14" })]);
    expect(await screen.findByText("Buy a gift (in your tasks) · Order cake (Dec 12)")).toBeTruthy();

    // Moving the event moves the task's deadline, and doesn't make the task again.
    fireEvent.click(screen.getByLabelText("Change 🎂 Mom's birthday"));
    fireEvent.change(form().getByLabelText("Event date"), { target: { value: "2026-12-16" } });
    fireEvent.click(form().getByText("Save"));
    await waitFor(() => expect(loadTodos("2026-12-09").map((t) => t.due)).toEqual(["2026-12-16"]));
  });

  it("waits when the server can't be reached", async () => {
    const fetch = vi.fn(async () => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetch);
    render(<Events />);
    fill("Trip", "2026-12-10");
    fireEvent.click(form().getByRole("button", { name: /Pack 1 day before/ }));
    fireEvent.submit(screen.getByRole("form"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(await screen.findByText("Pack (Dec 9)")).toBeTruthy();
    expect(loadTodos("2026-12-09")).toEqual([]);
  });
});
