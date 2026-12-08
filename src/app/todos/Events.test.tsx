// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { loadEvents, saveEvent } from "@/lib/plannerSettings";
import { Events, EventsStrip } from "./Events";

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

describe("EventsStrip", () => {
  it("shows a card for today's events and the next three within 30 days", () => {
    for (const [name, date, emoji] of [["Party", "2026-12-09", "🎉"], ["Goa", "2026-12-21", "✈️"], ["Call", "2026-12-10", ""], ["Mom", "2026-12-25", "🎂"], ["Dentist", "2026-12-30", ""], ["Far", "2027-03-01", ""]])
      saveEvent({ name, date, emoji: emoji || undefined });
    render(<EventsStrip date="2026-12-09" />);
    expect(screen.getByRole("region", { name: "Today: Party" }).textContent).toContain("Party 🎉");
    expect(screen.getByLabelText("Coming up").textContent).toBe("📅 Call 1d✈️ Goa 12d🎂 Mom 16d");
  });

  it("shows nothing when nothing is coming up, and follows changes", () => {
    const { container } = render(<EventsStrip date="2026-12-09" />);
    expect(container.textContent).toBe("");
    act(() => void saveEvent({ name: "Goa", date: "2026-12-21" }));
    expect(screen.getByLabelText("Coming up")).toBeTruthy();
  });
});
