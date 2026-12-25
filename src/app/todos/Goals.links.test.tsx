// @vitest-environment jsdom
// Goals that count something in another app, help with their steps, and the windows that plan them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { routeFetch } from "@/test/pages";
import { addEntry, setFinished } from "@/lib/books/booksDoc";
import { addGoal, loadGoals, setLogTarget } from "@/lib/todos/plannerSettings";
import { loadTodos, saveTodos, shiftDate, type Todo } from "@/lib/todos/todos";
import { Goals } from "./Goals";

// Thursday 2026-03-05, in the week of Monday 2026-03-02.
const TODAY = "2026-03-05";
const onMessage = vi.fn();
const show = () => render(<Goals onOpenDay={vi.fn()} onMessage={onMessage} />);
const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "2026-03-01T00:00:00.000Z", ...extra });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const radio = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
const option = (goal: string, item: string) => {
  fireEvent.click(screen.getByLabelText(`Options for “${goal}”`));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
const finish = (id: string) => {
  addEntry({ id, title: id, author: "", source: "upload", hash: id, addedAt: 1 });
  setFinished(id, true);
};
const savings = (names: string[], value = 40000) =>
  localStorage.setItem(
    "reel-radar-money-savings",
    JSON.stringify({ categories: [], holdings: names.map((n) => ({ id: n, name: n, categoryId: "savings", updatedAt: 1 })), snapshots: names.flatMap((n) => ["2025-12", "2026-02"].map((month, i) => ({ id: `${n}:${month}`, holdingId: n, month, value: value * i, updatedAt: 1 }))), expenses: [], recurring: [], ticks: [] })
  );
const READ = { id: "w", text: "Read", minutes: 30, times: 2 };
const slow = { kind: "number" as const, target: 12, unit: "books", startOn: "2026-01-01", work: [READ] };

beforeEach(() => {
  routeFetch();
  onMessage.mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 2, 5, 12));
});
afterEach(() => vi.useRealTimers());

describe("where the number comes from", () => {
  it("counts books finished in Books, lets one be left out, and takes a paper book", async () => {
    finish("Emma");
    show();
    press(await screen.findByText("Reading").then(() => "Reading"));
    press("Read 12 books");
    expect(await screen.findByText(/Finished since Mar 5: 1/)).toBeTruthy();
    press("Next");
    press("Next");
    expect((screen.getByLabelText("Step") as HTMLInputElement).value).toBe("Read");
    press("Add goal");
    expect(await screen.findByText("1 of 12 books")).toBeTruthy();
    expect(screen.getByText("Counts books you finish in Books")).toBeTruthy();
    press(/^Last: Emma/);
    press("Don't count “Emma”");
    expect(await screen.findByText("0 of 12 books")).toBeTruthy();
    press("Count “Emma”");
    fireEvent.submit(screen.getByLabelText("Add a paper book to “Read 12 books”")); // nothing typed
    type("Add a paper book to “Read 12 books”", "Dune");
    fireEvent.submit(screen.getByLabelText("Add a paper book to “Read 12 books”"));
    expect(await screen.findByText("2 of 12 books")).toBeTruthy();
    press("Remove “Dune”");
    expect(await screen.findByText("1 of 12 books")).toBeTruthy();
  });

  it("counts picked savings accounts, and remembers only which ones", async () => {
    savings(["Fund", "Spare"]);
    show();
    press(await screen.findByText("Money").then(() => "Money"));
    press("Save for an emergency fund");
    type("Target", "100000");
    radio(/Money: savings/);
    press("Next");
    expect(screen.getByRole("alert").textContent).toBe("Pick at least one savings account");
    fireEvent.click(await screen.findByRole("checkbox", { name: /Fund/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Spare/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Spare/ }));
    press("The whole balance");
    expect(await screen.findByText("₹40,000 of ₹1,00,000")).toBeTruthy();
    press("Next");
    press("Next");
    press("Add goal");
    expect(await screen.findByText("From Money, filled in up to February")).toBeTruthy();
    expect(loadGoals()[0]).toMatchObject({ source: "app:savings", accounts: ["Fund"], count: "balance", unit: "₹" });
    expect(JSON.stringify(loadGoals())).not.toContain("40000");
  });

  it("says when there are no accounts, or Money can't be read", async () => {
    show();
    press(await screen.findByText("New goal").then(() => "New goal"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Something else" }));
    press("Next");
    press(/^Reach a number/);
    radio(/Money: savings/);
    expect(await screen.findByText(/can't be read on this device/)).toBeTruthy();
    savings([]);
    radio(/Finished tasks/);
    radio(/Money: savings/);
    expect(await screen.findByText(/no accounts in Money/)).toBeTruthy();
  });

  it("keeps one kind of spending under a limit", async () => {
    show();
    press(await screen.findByText("Money").then(() => "Money"));
    press("Keep eating out under a limit");
    type("Target", "5000");
    radio(/Money: spending/);
    press("Next");
    expect(screen.getByRole("alert").textContent).toBe("Pick a kind of spending");
    const kinds = screen.getByLabelText("Kind of spending") as HTMLSelectElement;
    await waitFor(() => expect(kinds.options.length).toBeGreaterThan(3));
    fireEvent.change(kinds, { target: { value: kinds.options[1].value } });
    press("Next");
    press("Next");
    press("Add goal");
    expect(await screen.findByText("Counts one kind of spending in Money")).toBeTruthy();
  });

  it("drops an account that's gone from Money when told", async () => {
    savings(["Fund"]);
    addGoal("Save", "2026-12-31", { kind: "number", target: 100000, unit: "₹", source: "app:savings", accounts: ["Fund", "x"], startOn: "2026-01-01" });
    show();
    expect(await screen.findByText(/no longer in Money/)).toBeTruthy();
    press("OK");
    expect(loadGoals()[0].accounts).toEqual(["Fund"]);
  });
});

describe("help with the steps", () => {
  it("offers ideas, questions and a box; each step has a length and how often", async () => {
    addGoal("Learn 6 songs", "2026-12-31", { area: "piano", kind: "number", target: 6, unit: "songs" });
    show();
    await screen.findByRole("heading", { name: "Learn 6 songs" });
    option("Learn 6 songs", "Choose steps");
    const d = within(screen.getByRole("dialog"));
    fireEvent.click(d.getByRole("button", { name: /^Choose the next piece/ }));
    expect(d.queryByRole("button", { name: /^Choose the next piece/ })).toBeNull();
    type("How often “Practise”", "m2");
    type("How long “Practise” takes", "45");
    fireEvent.click(d.getByText("Add step"));
    type("Your own step", "Tune it");
    fireEvent.keyDown(d.getByLabelText("Your own step"), { key: "a" });
    fireEvent.keyDown(d.getByLabelText("Your own step"), { key: "Enter" });
    fireEvent.click(d.getByText(/None of these fit/));
    const ask = d.getByPlaceholderText("Find a teacher");
    fireEvent.keyDown(ask, { key: "Enter" });
    fireEvent.change(ask, { target: { value: "Ask Priya" } });
    fireEvent.click(d.getByLabelText("Add the answer to “What has to happen before anything else?”"));
    fireEvent.click(d.getByLabelText("Take out “Tune it”"));
    fireEvent.click(d.getByText("Save steps"));
    expect(loadGoals()[0].work).toMatchObject([{ text: "Practise", minutes: 45, times: 2, per: "month" }, { text: "Choose the next piece", times: 0 }, { text: "Ask Priya", minutes: 30, times: 0 }]);
    expect(onMessage).toHaveBeenCalledWith("3 steps for “Learn 6 songs”");
    fireEvent.click(await screen.findByLabelText("Change the steps of “Learn 6 songs”"));
    for (const b of screen.getAllByLabelText(/^Take out/)) fireEvent.click(b);
    expect(screen.getByText(/Pick one or two/)).toBeTruthy();
    press("Save steps");
    expect(loadGoals()[0].work).toBeUndefined();
  });

  it("suggests stages with dates", async () => {
    addGoal("Launch my app", "2026-12-31", { kind: "project" });
    show();
    expect(await screen.findByText(/this goal has no stages yet/)).toBeTruthy();
    press("Add stages");
    press("Suggest stages");
    press(/^Spread them until/);
    press("Save goal");
    expect(loadGoals()[0].stages).toHaveLength(5);
    expect(loadGoals()[0].stages!.at(-1)).toMatchObject({ text: "Launch it", by: "2026-12-31" });
    fireEvent.click(await screen.findByLabelText("Do stage “Decide what the first version does” today"));
    expect(loadTodos(TODAY)).toMatchObject([{ goalStep: loadGoals()[0].stages![0].id }]);
  });
});

describe("too many goals", () => {
  const busy = () => {
    for (const d of ["2026-02-24", "2026-02-17", "2026-02-10"]) saveTodos([todo(d, { goalId: "x", completed: true, duration: 60 })], d);
    addGoal("Books", "2026-12-31", { ...slow, startOn: TODAY });
  };
  const make = async () => {
    show();
    press(await screen.findByText("New goal").then(() => "New goal"));
    press("Something else");
    press("Next");
    type("Goal", "Write 10 posts");
    press(/^Reach a number/);
    type("Target", "10");
    press("Next");
    press("Next");
    press("Add goal");
    await screen.findByText("That's more than you usually manage");
  };

  it("offers a later start", async () => {
    busy();
    await make();
    expect(screen.getByText("Write 10 posts (new)", { exact: false })).toBeTruthy();
    press("Back");
    press("Add goal");
    press("Save goal");
    await waitFor(() => expect(loadGoals()).toHaveLength(2));
    expect(loadGoals()[1].startOn).toBe("2026-04-01");
  });

  it("or a smaller one", async () => {
    busy();
    await make();
    radio(/Make it smaller/);
    press("Save goal");
    await waitFor(() => expect(loadGoals()).toHaveLength(2));
    expect(loadGoals()[1].target).toBe(5);
  });

  it("or as it is, and warns without a past to go by", async () => {
    addGoal("Books", "2026-12-31", { ...slow, startOn: TODAY, work: [{ ...READ, minutes: 120, times: 5 }] });
    show();
    press(await screen.findByText("New goal").then(() => "New goal"));
    press("Something else");
    press("Next");
    type("Goal", "Write");
    press(/^Reach a number/);
    type("Target", "10");
    press("Next");
    press("Next");
    press("Add goal");
    expect(await screen.findByText("That's a lot at once")).toBeTruthy();
    radio(/Add it as it is/);
    press("Save goal");
    await waitFor(() => expect(loadGoals()[1]?.target).toBe(10));
  });
});

describe("a goal that stays behind", () => {
  const start = async (extra = {}) => {
    addGoal("Books", "2026-12-31", { ...slow, entries: [{ id: "e", date: "2026-01-03", n: 1 }], ...extra });
    show();
    press(await screen.findByText("Decide").then(() => /has been behind for/));
    return within(screen.getByRole("dialog"));
  };
  it("can be made smaller", async () => {
    const d = await start();
    expect(d.getByRole("radio", { name: /Make it 5 books/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(d.getByText("Change goal"));
    expect(loadGoals()[0]).toMatchObject({ target: 5, askAfter: "2026-03-26" });
    expect(onMessage).toHaveBeenCalledWith("Changed “Books”");
  });
  it.each([
    [/give it longer/, "Change goal", (g: ReturnType<typeof loadGoals>[number]) => g.by! > "2026-12-31"],
    [/^Keep 12 books by/, "Keep goal", (g: ReturnType<typeof loadGoals>[number]) => g.target === 12 && g.askAfter === "2026-03-26"],
    [/Pause it/, "Change goal", (g: ReturnType<typeof loadGoals>[number]) => g.pausedUntil === "2026-04-01"],
    [/Let it go/, "Change goal", (g: ReturnType<typeof loadGoals>[number]) => !!g.archivedAt],
  ])("or %s", async (name, button, check) => {
    const d = await start();
    fireEvent.click(d.getByRole("radio", { name }));
    fireEvent.click(d.getByText(button));
    expect(check(loadGoals()[0])).toBe(true);
  });
  it("needs a day ahead to pause until, and can ask next week; a paused goal can go on", async () => {
    const d = await start();
    fireEvent.click(d.getByRole("radio", { name: /Pause it/ }));
    fireEvent.change(d.getByLabelText("Pause until"), { target: { value: "2026-03-01" } });
    fireEvent.click(d.getByText("Change goal"));
    expect(loadGoals()[0].pausedUntil).toBeUndefined();
    fireEvent.change(d.getByLabelText("Pause until"), { target: { value: "2026-03-20" } });
    fireEvent.click(d.getByText("Change goal"));
    press("Go on now");
    expect(loadGoals()[0].pausedUntil).toBeUndefined();
  });
  it("is asked about again next week", async () => {
    const d = await start();
    fireEvent.click(d.getByText("Ask next week"));
    expect(loadGoals()[0].askAfter).toBe("2026-03-12");
    expect(screen.queryByText("Decide")).toBeNull();
  });
  it("gives a project's stages new dates, and says how often steps were put off", async () => {
    addGoal("Trip", "2026-06-30", { kind: "project", startOn: "2026-01-01", stages: [{ id: "a", text: "Book", by: "2026-02-01" }] });
    saveTodos([todo("Look", { goalId: loadGoals()[0].id, whys: [{ why: "distracted", at: 1 }] as unknown as Todo["whys"], plannedFor: "2026-03-01", movedCount: 2 } as Partial<Todo>)], "2026-03-04");
    show();
    press(await screen.findByText("Decide").then(() => /has been behind for/));
    radio(/new dates/);
    press("Change goal");
    expect(loadGoals()[0].stages![0].by).toBe("2026-06-30");
  });
});

it("shows an ended goal's end, and lets it go", async () => {
  addGoal("Books", "2026-03-01", slow);
  show();
  expect(await screen.findByText("Ended Mar 1 with 0 of 12 books")).toBeTruthy();
  press("Give it longer");
  press("Close");
  press("Let it go");
  expect(loadGoals()[0].archivedAt).toBeTruthy();
});

describe("the week's steps", () => {
  const calendar = (extra: object[] = []) => routeFetch({ "/api/calendar": { events: extra } });
  const openWeek = async () => {
    show();
    press(await screen.findByText("Plan them").then(() => /for your goals this week/));
    const d = within(screen.getByRole("dialog", { name: "This week, from your goals" }));
    await d.findByRole("list", { name: "Days" });
    return d;
  };

  it("places them around what's there; one can be moved or taken out", async () => {
    calendar();
    addGoal("Books", "2026-12-31", { ...slow, work: [{ ...READ, times: 1 }], startOn: "2026-03-02" });
    addGoal("Piano", "2026-12-31", { kind: "number", target: 6, area: "piano", startOn: "2026-03-02", work: [{ id: "p", text: "Practise", minutes: 20, times: 2 }] });
    saveTodos([todo("Dentist", { start: 1080, duration: 60 }), todo("Loose")], TODAY);
    const d = await openWeek();
    expect(d.getByText(/Dentist 6 PM/)).toBeTruthy();
    fireEvent.click(d.getByRole("checkbox", { name: "Practise, Piano" }));
    expect(d.getByText("You took it out this week")).toBeTruthy();
    fireEvent.click(d.getByRole("checkbox", { name: "Practise, Piano" }));
    expect(d.getByText("All 2 placed")).toBeTruthy();
    fireEvent.click(d.getByRole("button", { name: /^Read, / }));
    type("Day", TODAY);
    type("Time", "15:00");
    expect(d.getByRole("button", { name: /^Read, Thu 3 PM/ })).toBeTruthy();
    type("Day", "2026-03-07");
    const drop = createEvent.drop(d.getByRole("listitem", { name: "Sun 8" }), { dataTransfer: { getData: () => loadGoals()[0].id + ":w:0" } });
    fireEvent(d.getByRole("listitem", { name: "Sun 8" }), drop);
    expect(d.getByRole("button", { name: /^Read, Sun/ })).toBeTruthy();
    fireEvent.click(d.getAllByRole("button", { name: /^Practise, / })[0]);
    fireEvent.click(d.getByText("Take it out"));
    fireEvent.click(d.getByText("Add 2 to my week"));
    expect(loadTodos("2026-03-08").some((t) => t.text === "Read" && t.goalStep === "w")).toBe(true);
    expect(onMessage).toHaveBeenCalledWith("Added 2 steps to your week");
  });

  it("shortens or leaves out what doesn't fit", async () => {
    calendar();
    addGoal("Books", "2026-12-31", { ...slow, startOn: "2026-03-02", work: [{ ...READ, minutes: 60, times: 2 }] });
    for (const d of [TODAY, "2026-03-06", "2026-03-07", "2026-03-08"]) saveTodos([todo(`Busy ${d}`, { start: 0, duration: 1290 })], d);
    const d = await openWeek();
    expect(d.getByText("None of the 2 fit")).toBeTruthy();
    expect((d.getByText("Add 0 to my week") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(d.getByText("Shorten to 10 min"));
    if (d.queryByText("Leave them out")) fireEvent.click(d.getByText("Leave them out"));
    fireEvent.click(d.getByText("Not now"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("habits that help", () => {
  const logDays = (n: number, log: object) => localStorage.setItem("reel-radar-planner-log", JSON.stringify({ items: Array.from({ length: n }, (_, i) => ({ date: shiftDate(TODAY, -i), log, updatedAt: 1 })) }));
  const weight = { kind: "level" as const, target: 62, from: 74, unit: "kg", source: "weight", startOn: "2026-01-01" };

  it("are picked for a new weight goal, and its card shows their week", async () => {
    setLogTarget("walk", { kind: "daily", n: 2000 });
    logDays(2, { counts: { walk: 2500 }, weight: 74 });
    show();
    press(await screen.findByText("Health").then(() => /Health/));
    press("Reach a healthy weight");
    type("Target", "62");
    type("Starts at", "74");
    press("Next");
    press("Next");
    expect(screen.getByRole("button", { name: /^Walk 2,000/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Step")).toBeNull(); // no made-up Walk step beside the habit
    expect(screen.queryByRole("button", { name: /^Walk 30m/ })).toBeNull();
    press(/^Yoga/);
    press("Show all habits");
    press(/^Water/);
    press("Add goal");
    const habits = within(await screen.findByRole("list", { name: "Habits of “Reach a healthy weight”" }));
    expect(habits.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Walk 2 of 7", "Water 0 of 7"]);
    expect(loadGoals()[0]).toMatchObject({ habits: ["walk", "water"], source: "weight" });
    expect(loadGoals()[0].work).toBeUndefined();
    expect(screen.queryByText(/No next step/)).toBeNull();
    // Editing something else keeps them.
    option("Reach a healthy weight", "Edit goal");
    type("Target", "63");
    press("Save goal");
    expect(loadGoals()[0]).toMatchObject({ target: 63, habits: ["walk", "water"] });
  });

  it("can be taken out again", async () => {
    addGoal("Weight", "2026-12-31", { ...weight, habits: ["walk"] });
    show();
    fireEvent.click(await screen.findByLabelText("Change the habits of “Weight”"));
    press(/^Walk/);
    press("Save steps");
    expect(loadGoals()[0].habits).toBeUndefined();
    option("Weight", "Choose steps");
    press("Save steps");
    expect(onMessage).toHaveBeenLastCalledWith("2 habits for “Weight”");
  });

  it("say what to look at first when the goal stays behind", async () => {
    setLogTarget("walk", { kind: "daily", n: 2000 });
    logDays(64, { counts: { walk: 100 }, weight: 74 });
    addGoal("Weight", "2026-12-31", { ...weight, habits: ["walk"] });
    const first = show();
    press(await screen.findByText("Decide").then(() => /has been behind for/));
    expect(screen.getByText(/Walk was done about 0 of 7 days a week/)).toBeTruthy();
    expect(screen.getByRole("radio", { name: /^Keep 62 kg by/ }).getAttribute("aria-checked")).toBe("true");
    press("Change the habits");
    expect(screen.queryByRole("button", { name: /^Weigh myself/ })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Steps for “Weight”" })).toBeTruthy();
    first.unmount();
    logDays(64, { counts: { walk: 2500 }, weight: 74 });
    show();
    press(await screen.findByText("Decide").then(() => /has been behind for/));
    expect(screen.getByText(/You kept your habits/)).toBeTruthy();
  });
});
