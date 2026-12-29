import { describe, expect, it } from "vitest";
import type { Goal } from "./plannerSettings";
import type { Todo } from "./todos";
import { yearMarks } from "./yearView";

const todo = (id: string, extra: Partial<Todo>): Todo => ({ id, text: id, completed: false, createdAt: "", ...extra });

describe("yearMarks", () => {
  it("marks events, holidays, open deadlines and goal dates of that year only", () => {
    const from = {
      events: [
        { id: "event-1", name: "Mom", date: "1960-02-03", yearly: true, emoji: "🎂" },
        { id: "event-2", name: "Goa", date: "2027-02-01" },
        { id: "event-3", name: "Old", date: "2026-02-01" },
        { id: "event-4", name: "Not yet", date: "2028-02-01", yearly: true },
      ],
      days: { "2026-12-29": [todo("Tax", { due: "2027-02-02" }), todo("Done", { due: "2027-02-02", completed: true }), todo("prep:x", { due: "2027-02-01" }), todo("No date", {})] },
      goals: [{ id: "g1", name: "10 books", createdAt: 0, by: "2027-12-31" }, { id: "g2", name: "Reached", createdAt: 0, by: "2027-12-31", doneAt: 1 }] as Goal[],
      skip: (id: string) => id.startsWith("prep:"),
    };
    const marks = yearMarks(2027, from).filter((m) => m.kind !== "holiday");
    expect(marks.map((m) => [m.date, m.kind, m.text])).toEqual([
      ["2027-02-01", "event", "Goa"],
      ["2027-02-02", "deadline", "Tax"],
      ["2027-02-03", "event", "Mom"],
      ["2027-12-31", "goal", "10 books"],
    ]);
    expect(yearMarks(2027, from).filter((m) => m.kind === "holiday")).toHaveLength(17);
  });
});
