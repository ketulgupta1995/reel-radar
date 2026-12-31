// @vitest-environment jsdom
// Plans on a laptop: rows on the left, the picked goal, list or event on the right.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { activeLists, addItem, addList, loadItems } from "@/lib/todos/lists";
import { addGoal, loadEvents, loadGoals, saveEvent, setGoalArchived } from "@/lib/todos/plannerSettings";
import { loadTodos, saveTodos } from "@/lib/todos/todos";
import { Events } from "./Events";
import { Goals } from "./Goals";
import { Lists } from "./Lists";

const TODAY = "2026-03-05"; // a Thursday
beforeEach(() => {
  routeFetch();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 2, 5, 12));
});
afterEach(() => vi.useRealTimers());

const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

// The section with the header's New button, which is in Plans.
function WithNew({ of: Section }: { of: typeof Goals | typeof Lists | typeof Events }) {
  const [adding, setAdding] = useState(false);
  const S = Section as React.ComponentType<Record<string, unknown>>;
  return (
    <>
      <button onClick={() => setAdding(true)}>New</button>
      <S split adding={adding} onAdding={setAdding} onOpenDay={vi.fn()} onMessage={vi.fn()} />
    </>
  );
}

describe("goals in two halves", () => {
  it("puts a goal without a next step under Needs you, opens a clicked one, and moves it once it has a step", async () => {
    addGoal("Run", "2026-12-31");
    addGoal("Paint");
    const [run, paint] = loadGoals();
    saveTodos([{ id: "s", text: "Buy brushes", completed: false, createdAt: "2026-03-01T00:00:00.000Z", goalId: paint.id }], TODAY);
    render(<WithNew of={Goals} />);
    await screen.findByRole("region", { name: "Needs you" });
    expect(region("Needs you").getAllByRole("button")).toHaveLength(1);
    expect(region("Moving along").getByRole("button", { name: /Paint/ })).toBeTruthy();
    expect(region("Picked goal").getByRole("heading", { name: "Run" })).toBeTruthy(); // the first one
    fireEvent.click(region("Moving along").getByRole("button", { name: /Paint/ }));
    expect(region("Picked goal").getByRole("button", { name: /^Next: Buy brushes/ })).toBeTruthy();
    fireEvent.click(region("Needs you").getByRole("button", { name: /Run/ }));
    type("Add a step to “Run”", "Buy shoes");
    fireEvent.submit(screen.getByLabelText("Add a step to “Run”"));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Needs you" })).toBeNull());
    expect(loadTodos(TODAY).find((t) => t.text === "Buy shoes")?.goalId).toBe(run.id);
    expect(region("Picked goal").getByRole("heading", { name: "Run" })).toBeTruthy(); // still open
  });

  it("shows the next stage on top, and all of them to tick", async () => {
    addGoal("Role", "2026-12-31", { kind: "project", stages: [{ id: "a", text: "Ask", by: "2026-03-01" }, { id: "b", text: "Lead", by: "2026-03-20" }] });
    render(<WithNew of={Goals} />);
    const next = await screen.findByRole("button", { name: /^Next stage: Ask/ });
    expect(next.textContent).toContain("was due Mar 1");
    fireEvent.click(next);
    const list = within(screen.getByRole("list", { name: "Stages ahead" }));
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(list.getByLabelText("Finish stage “Ask”"));
    expect(loadGoals()[0].stages![0].doneAt).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Next stage: Lead/ })).toBeTruthy();
  });

  it("edits from a plain button, arranges, and keeps the archived ones", async () => {
    addGoal("Run");
    addGoal("Paint");
    addGoal("Old");
    setGoalArchived(loadGoals()[2].id, true);
    render(<WithNew of={Goals} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByText("Arrange goals"));
    fireEvent.keyDown(screen.getByLabelText("Drag to reorder Paint"), { key: "ArrowUp" });
    expect(loadGoals()[0].name).toBe("Paint");
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText(/^Archived · 1/));
    expect(screen.getByLabelText("Unarchive “Old”")).toBeTruthy();
  });

  it("opens a goal just added", async () => {
    addGoal("Run");
    render(<WithNew of={Goals} />);
    await screen.findByRole("region", { name: "Picked goal" });
    fireEvent.click(screen.getByText("New"));
    const d = within(screen.getByRole("dialog", { name: "New goal" }));
    fireEvent.click(d.getByRole("button", { name: "Something else" }));
    fireEvent.click(d.getByText("Next"));
    fireEvent.change(d.getByLabelText("Goal"), { target: { value: "Swim" } });
    fireEvent.click(d.getByText("Next"));
    fireEvent.change(d.getByLabelText("Done by"), { target: { value: "2026-04-15" } });
    fireEvent.click(d.getByText("Next"));
    fireEvent.click(d.getByText("Add goal"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(region("Picked goal").getByRole("heading", { name: "Swim" })).toBeTruthy();
  });

  it("offers the areas when there are none", async () => {
    render(<WithNew of={Goals} />);
    expect(await screen.findByText(/No goals yet/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Picked goal" })).toBeNull();
  });
});

describe("lists in two halves", () => {
  it("opens the list clicked, searches them all, and moves on when one is archived", async () => {
    const shop = addList("Shop", "🎧");
    const films = addList("Films", "🎬");
    addItem(shop.id, "Lamp", { price: 500 });
    addItem(films.id, "Comedy");
    render(<WithNew of={Lists} />);
    const rows = within(await screen.findByRole("list", { name: "All lists" }));
    expect(rows.getByRole("button", { name: /Shop/ }).textContent).toContain("1 open · ₹500 still to get");
    fireEvent.click(rows.getByRole("button", { name: /Films/ }));
    expect(rows.getByRole("button", { name: /Films/ }).getAttribute("aria-current")).toBe("true");
    expect(region("Open list").getByText("Comedy")).toBeTruthy();
    type("New item", "Drama");
    fireEvent.click(screen.getByText("Add"));
    expect(loadItems(films.id).map((i) => i.text)).toContain("Drama");
    type("Search all lists", "lamp");
    expect(region("Open list").getByText("1 found in all lists")).toBeTruthy();
    type("Search all lists", "");
    fireEvent.click(screen.getByLabelText("List options"));
    fireEvent.click(screen.getByText("Archive list"));
    expect(activeLists().map((l) => l.name)).toEqual(["Shop"]);
    expect(region("Open list").getByRole("heading", { name: /Shop/ })).toBeTruthy();
    fireEvent.click(screen.getByText(/^Archived · 1/));
    fireEvent.click(within(screen.getByRole("list", { name: "Archived lists" })).getByRole("button", { name: /^🎬 Films/ }));
    expect(region("Open list").getByText("This list is archived.")).toBeTruthy();
  });

  it("renames from Edit, and gives a new list the right half until it's made or cancelled", async () => {
    addList("Shop");
    addList("Films");
    render(<WithNew of={Lists} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    type("Rename list", "Shopping");
    fireEvent.click(screen.getByText("Save"));
    expect(screen.getByRole("heading", { name: /Shopping/ })).toBeTruthy();
    fireEvent.click(screen.getByText("New"));
    expect(region("New list").queryByLabelText("New item")).toBeNull();
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByRole("region", { name: "Open list" })).toBeTruthy();
    fireEvent.click(screen.getByText("Arrange lists"));
    fireEvent.keyDown(screen.getByLabelText(/Drag to reorder .*Films/), { key: "ArrowUp" });
    expect(activeLists()[0].name).toBe("Films");
  });
});

describe("events in two halves", () => {
  it("shows the picked event, adds a step to it, and asks before deleting", async () => {
    saveEvent({ name: "Party", date: TODAY });
    saveEvent({ name: "Goa", date: "2026-03-29", yearly: true });
    saveEvent({ name: "Exam", date: "2026-03-01" });
    render(<WithNew of={Events} />);
    expect(region("Picked event").getByRole("heading", { name: "Party" })).toBeTruthy();
    const rows = within(screen.getByRole("list", { name: "Events" }));
    fireEvent.click(rows.getByRole("button", { name: /24.*Goa/ }));
    expect(region("Picked event").getByText("in 24 days")).toBeTruthy();
    fireEvent.submit(screen.getByRole("form", { name: "Add a step" })); // nothing typed, nothing added
    type("New step", "Book the hotel");
    fireEvent.change(screen.getByLabelText("When to do the new step"), { target: { value: "14" } });
    fireEvent.submit(screen.getByRole("form", { name: "Add a step" }));
    expect(loadEvents().find((e) => e.name === "Goa")!.prep).toMatchObject([{ text: "Book the hotel", before: 14 }]);
    expect(region("Get ready").getByText("Mar 15")).toBeTruthy();
    expect((screen.getByLabelText("New step") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByLabelText("Delete Goa"));
    expect(loadEvents()).toHaveLength(3);
    fireEvent.click(screen.getByLabelText("Really delete Goa"));
    expect(loadEvents()).toHaveLength(2);
    expect(region("Picked event").getByRole("heading", { name: "Party" })).toBeTruthy();
    fireEvent.click(within(screen.getByRole("list", { name: "Past events" })).getByRole("button", { name: /Exam/ }));
    expect(region("Picked event").getByText("Past")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Get ready" })).toBeNull();
  });

  it("opens the form for a new event or a change only, and then shows what was saved", async () => {
    saveEvent({ name: "Goa", date: "2026-03-29" });
    render(<WithNew of={Events} />);
    expect(screen.queryByLabelText("Event name")).toBeNull();
    fireEvent.click(screen.getByLabelText("Change Goa"));
    expect((screen.getByLabelText("Event name") as HTMLInputElement).value).toBe("Goa");
    fireEvent.click(screen.getByText("New")); // a new one instead, from an empty form
    expect((screen.getByLabelText("Event name") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByLabelText("Event name")).toBeNull();
    fireEvent.click(screen.getByText("New"));
    fireEvent.submit(screen.getByRole("form", { name: "New event" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    type("Event name", "Wedding");
    type("Event date", "2026-04-10");
    fireEvent.submit(screen.getByRole("form", { name: "New event" }));
    expect(region("Picked event").getByRole("heading", { name: "Wedding" })).toBeTruthy();
  });

  it("starts with the form when there are no events", () => {
    render(<WithNew of={Events} />);
    expect(region("New event").getByLabelText("Event name")).toBeTruthy();
    expect(screen.getByText(/Nothing coming up/)).toBeTruthy();
  });
});
