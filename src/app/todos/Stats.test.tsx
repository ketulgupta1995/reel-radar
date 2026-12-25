// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { jsonResponse } from "@/test/fixtures";
import { routeFetch, requests } from "@/test/pages";
import { Todo, getTodayDate, loadTodos, saveTodos, shiftDate, updateDayLog, weekday } from "@/lib/todos/todos";
import { formatShortDate } from "./planner";

import { removeLogItem, setLogTarget } from "@/lib/todos/plannerSettings";
import { setLogCount, setLogTick } from "@/lib/todos/todos";
import { Stats } from "./Stats";

const onOpenReview = vi.fn();
const onOpenToday = vi.fn();
const onOpenGoals = vi.fn();
const PlannerStatsPage = () => <Stats onOpenReview={onOpenReview} onOpenToday={onOpenToday} onOpenGoals={onOpenGoals} />;

const show = (section: "Habits" | "Body" | "Tasks" | "App") => fireEvent.click(within(screen.getByRole("group", { name: "Section" })).getByText(section));

const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({
  id,
  text: id,
  completed: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...extra,
});

describe("Stats", () => {
  it("says when there's nothing to show", () => {
    routeFetch();
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText(/No tasks in this period yet/)).toBeTruthy();
    fireEvent.click(screen.getByText("Plan your day"));
    expect(onOpenToday).toHaveBeenCalled();
  });

  it("summarises the days in range and switches ranges", async () => {
    const fetch = routeFetch();
    const today = getTodayDate();
    saveTodos(
      [
        todo("Ship", { completed: true, start: 540, duration: 90, tag: "work", spent: 45 }),
        todo("Gym", { start: 1080, duration: 60, tag: "health" }),
        todo("Errand"),
      ],
      today
    );
    saveTodos([todo("Old", { completed: true, carriedFrom: shiftDate(today, -61) })], shiftDate(today, -60));
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText("1 of 3 tasks done")).toBeTruthy(); // the last 30 days
    expect(screen.getByText("1 of 3 tasks done").previousElementSibling!.textContent).toBe("33%");
    expect(screen.getAllByText("Work").length).toBeGreaterThan(0);
    // It pulls every synced month, so other devices' days count too.
    expect(decodeURIComponent(requests(fetch, "/api/sync")[0].url.search)).toContain("planner-daily");

    fireEvent.click(screen.getByText("All time"));
    expect(screen.getByText("2 of 4 tasks done")).toBeTruthy();
    expect(screen.getByText("Old")).toBeTruthy(); // postponed once
    fireEvent.click(screen.getByText("7 days"));
    expect(screen.getByText("1 of 3 tasks done")).toBeTruthy();
    fireEvent.click(screen.getByText("90 days"));
    expect(screen.getByText("2 of 4 tasks done")).toBeTruthy();
  });

  it("takes in days that arrive from the server", async () => {
    const today = getTodayDate();
    routeFetch({
      "/api/sync": (_u, init) =>
        init?.method === "POST"
          ? { etag: '"e"' }
          : {
              docs: {
                [`planner-${today.slice(0, 7)}`]: {
                  etag: '"m"',
                  data: { items: [{ date: today, pos: 0, todo: todo("Remote", { completed: true }), updatedAt: 1 }] },
                },
              },
            },
    });
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(await screen.findByText("1 of 1 tasks done")).toBeTruthy();
  });

  it("charts database reads and writes per day, for the range chosen", async () => {
    const today = getTodayDate();
    const at = (date: string, reads: number, writes: number) => ({ t: `${date}T12:00`, reads, writes });
    routeFetch({
      "/api/usage": { buckets: [at(shiftDate(today, -40), 7, 3), at(today, 1200, 30)] },
    });
    render(<PlannerStatsPage />);
    show("App");
    expect(await screen.findByText("Database reads and writes")).toBeTruthy();
    expect(screen.getByText(/Reads · 1,200/)).toBeTruthy(); // the last 30 days leave out 40 days ago
    expect(screen.getByText(/Writes · 30/)).toBeTruthy();
    fireEvent.click(screen.getByText("All time"));
    expect(screen.getByText(/Reads · 1,207/)).toBeTruthy();
    expect(screen.getByText(/Writes · 33/)).toBeTruthy();
    fireEvent.click(screen.getByText("7 days"));
    expect(screen.getByLabelText(new RegExp(`1,200 reads, 30 writes`))).toBeTruthy();
  });

  it("only asks for the database counts once App is opened", async () => {
    const fetch = routeFetch({ "/api/usage": { buckets: [] } });
    render(<PlannerStatsPage />);
    show("Body");
    expect(requests(fetch, "/api/usage")).toHaveLength(0);
    show("App");
    expect(screen.getAllByText("Loading…")).toHaveLength(2); // the usage chart and the attachments card
    expect(await screen.findByText("Database reads and writes")).toBeTruthy();
    show("Tasks");
    show("App");
    expect(requests(fetch, "/api/usage")).toHaveLength(1);
  });

  it("says when there's nothing for Body yet", () => {
    routeFetch();
    render(<PlannerStatsPage />);
    show("Body");
    expect(screen.getByText("Log sleep, water or weight in the day log to see them here.")).toBeTruthy();
  });

  it("shows an empty chart when there are no counts yet or they can't be loaded", async () => {
    routeFetch({ "/api/usage": () => new Response("{}", { status: 500 }) });
    const { unmount } = render(<PlannerStatsPage />);
    show("App");
    expect(await screen.findByText(/Reads · 0/)).toBeTruthy();
    unmount();
    routeFetch({ "/api/usage": () => Promise.reject(new Error("offline")) });
    render(<PlannerStatsPage />);
    show("App");
    expect(await screen.findByText(/Writes · 0/)).toBeTruthy();
    fireEvent.click(screen.getByText("All time"));
    expect(screen.getByText(/Reads · 0/)).toBeTruthy();
  });

  it("says the numbers cover all devices, unless the server couldn't be reached", async () => {
    routeFetch();
    const { unmount } = render(<PlannerStatsPage />);
    expect(await screen.findByText(/across all your devices/)).toBeTruthy();
    unmount();
    vi.spyOn(console, "error").mockImplementation(() => {});
    routeFetch({ "/api/sync": () => jsonResponse({}, { status: 500 }) });
    render(<PlannerStatsPage />);
    expect(await screen.findByText(/this browser's copy \(couldn't reach the server\)/)).toBeTruthy();
  });

  it("shows day log trends and says when patterns need more days", () => {
    routeFetch();
    const today = getTodayDate();
    const y = shiftDate(today, -1);
    updateDayLog(shiftDate(today, -2), { sleep: "23:00", weight: 72, water: 1000 });
    updateDayLog(y, { wake: "07:00", sleep: "23:30", weight: 71, water: 2500 });
    updateDayLog(today, { wake: "07:30" });
    saveTodos([todo("A")], y);
    render(<PlannerStatsPage />);
    show("Body");
    expect(screen.getByText("8.0 h avg")).toBeTruthy();
    expect(screen.getByText("1.8 L avg")).toBeTruthy();
    expect(screen.getByText("71.0 kg latest")).toBeTruthy();
    expect(screen.getByText(/−1\.0 kg over this period/)).toBeTruthy();
    show("Tasks");
    expect(screen.getAllByText(/Needs at least 5 days each way/).length).toBe(2);
  });

  it("states a pattern with its numbers, and a difference too small to matter", () => {
    routeFetch();
    const today = getTodayDate();
    for (let i = 1; i <= 10; i++) {
      const d = shiftDate(today, -i);
      const rested = i <= 5;
      updateDayLog(shiftDate(d, -1), { sleep: rested ? "22:00" : "02:00" });
      updateDayLog(d, { wake: "07:00", water: 1000 });
      saveTodos([todo(`A${i}`, { completed: rested }), todo(`B${i}`, { completed: true })], d);
    }
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText("You finish more of your tasks after 7+ hours of sleep: 100% vs. 50%.")).toBeTruthy();
    expect(screen.getByText("5 days that did, 5 that didn't")).toBeTruthy();
  });

  it("reports when a habit lines up with finishing less, or makes no difference", () => {
    routeFetch();
    const today = getTodayDate();
    for (let i = 1; i <= 10; i++) {
      const d = shiftDate(today, -i);
      const met = i <= 5;
      updateDayLog(d, { water: met ? 3000 : 500 });
      saveTodos([todo(`A${i}`, { completed: !met }), todo(`B${i}`, { completed: true })], d);
    }
    const { unmount } = render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText(/You finish less of your tasks on days you reached your 2\.5 L water goal: 50% vs\. 100%/)).toBeTruthy();
    unmount();
    for (let i = 1; i <= 10; i++) saveTodos([todo(`A${i}`, { completed: true })], shiftDate(today, -i));
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText("No clear difference so far.")).toBeTruthy();
  });

  it("compares with the period before, and leaves that out for all time", () => {
    routeFetch();
    const today = getTodayDate();
    updateDayLog(shiftDate(today, -40), { water: 1000 });
    updateDayLog(shiftDate(today, -2), { water: 2000 });
    render(<PlannerStatsPage />);
    show("Body");
    expect(screen.getByText("+1.0 L vs. the period before")).toBeTruthy();
    expect(screen.getByText("┄ 2.5 L goal")).toBeTruthy();
    fireEvent.click(screen.getByText("All time"));
    expect(screen.getByText("Per day, leaving out today")).toBeTruthy();
    expect(screen.getByText("Hours slept the night before")).toBeTruthy();
    expect(screen.getByText("Log when you went to sleep and woke up to see this.")).toBeTruthy();
    expect(screen.getByText("Log your weight to see this.")).toBeTruthy();
  });

  it("says about the same when a change rounds to nothing", () => {
    routeFetch();
    const today = getTodayDate();
    updateDayLog(shiftDate(today, -40), { water: 2000 });
    updateDayLog(shiftDate(today, -2), { water: 2010 });
    render(<PlannerStatsPage />);
    show("Body");
    expect(screen.getByText("About the same as the period before")).toBeTruthy();
  });

  it("hides the day log section when nothing is logged", () => {
    routeFetch();
    saveTodos([todo("A")], getTodayDate());
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.queryByText("Patterns in your days")).toBeNull();
  });

  it("compares planned and actual time by tag and suggests a block length", () => {
    routeFetch();
    const y = shiftDate(getTodayDate(), -1);
    const done = (id: string, tag: Todo["tag"], spent: number, duration = 60) => todo(id, { tag, start: 540, duration, spent, completed: true });
    saveTodos(
      [
        done("w1", "work", 84), done("w2", "work", 84), done("w3", "work", 84),
        done("h1", "home", 60), done("h2", "home", 62), done("h3", "home", 58),
        done("l1", "learning", 30), done("l2", "learning", 30), done("l3", "learning", 30),
        done("n1", undefined, 90), done("n2", undefined, 90), done("n3", undefined, 90),
        done("thin1", "health", 90),
      ],
      y
    );
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText("Work tasks run 40% over")).toBeTruthy();
    expect(screen.getByText(/3 tasks · plan about 1h 25m instead of 1h/)).toBeTruthy();
    expect(screen.getByText("Home tasks run about as planned")).toBeTruthy();
    expect(screen.getByText("Learning tasks run 50% under")).toBeTruthy();
    expect(screen.getByText("Untagged tasks run 50% over")).toBeTruthy();
    expect(screen.queryByText(/Health tasks/)).toBeNull(); // too few to say
  });

  it("explains how to get planned vs. actual when there's nothing yet", () => {
    routeFetch();
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText(/Finish 3 time blocks with the same tag/)).toBeTruthy();
  });

  it("links the postponed list to the review and shows how many times", () => {
    routeFetch();
    const today = getTodayDate();
    saveTodos([todo("Taxes", { carriedFrom: shiftDate(today, -4), postponed: 3 })], today);
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText("3 times")).toBeTruthy();
    fireEvent.click(screen.getByText(/in the weekly review/));
    expect(onOpenReview).toHaveBeenCalled();
  });

  it("counts what gets in the way, the most common first", () => {
    routeFetch();
    const today = getTodayDate();
    const at = shiftDate(today, -1);
    saveTodos([todo("Taxes", { whys: [{ at, why: "boring" }, { at, why: "boring" }] }), todo("Call", { whys: [{ at, why: "big" }] })], today);
    render(<PlannerStatsPage />);
    show("Tasks");
    expect(screen.getByText(/Mostly “boring”/)).toBeTruthy();
    expect(screen.getByText("Too big")).toBeTruthy();
  });

  it("opens each section with summary tiles", async () => {
    const today = getTodayDate();
    routeFetch({ "/api/usage": { buckets: [{ t: `${shiftDate(today, -1)}T12:00`, reads: 40, writes: 2 }, { t: `${today}T12:00`, reads: 10, writes: 4 }] } });
    setLogTarget("bath", { kind: "daily", days: [0, 1, 2, 3, 4, 5, 6] });
    for (let i = 0; i <= 3; i++) {
      setLogTick(shiftDate(today, -i), "bath", true);
      updateDayLog(shiftDate(today, -i), { water: 3000 });
    }
    updateDayLog(shiftDate(today, -5), { water: 1000, weight: 71.5, sleep: "23:00" });
    updateDayLog(shiftDate(today, -4), { wake: "07:00" });
    updateDayLog(shiftDate(today, -1), { weight: 70.5 });
    render(<PlannerStatsPage />);
    fireEvent.click(screen.getByText("7 days"));
    const tiles = (name: string) => within(screen.getByRole("group", { name }));
    expect(tiles("Habits summary").getByText("57%")).toBeTruthy(); // 4 of 7 days, for bath and water
    expect(tiles("Habits summary").getByText("+57 pts vs. the period before")).toBeTruthy();
    expect(tiles("Habits summary").getByText("4")).toBeTruthy(); // perfect days
    expect(tiles("Habits summary").getByText("🔥 4 days")).toBeTruthy();
    fireEvent.click(screen.getByText("All time"));
    expect(tiles("Habits summary").getByText("habits with a target")).toBeTruthy(); // no comparison

    show("Body");
    expect(tiles("Body summary").getByText("8.0 h")).toBeTruthy();
    expect(tiles("Body summary").getByText("4 days")).toBeTruthy();
    expect(tiles("Body summary").getByText("of 5 logged")).toBeTruthy();
    expect(tiles("Body summary").getByText("70.5 kg")).toBeTruthy();
    expect(tiles("Body summary").getByText("−1.0 kg in this period")).toBeTruthy();

    show("App");
    expect(await screen.findByRole("group", { name: "App summary" })).toBeTruthy();
    expect(tiles("App summary").getByText("50")).toBeTruthy(); // reads
    expect(tiles("App summary").getByText("6")).toBeTruthy(); // writes
    expect(tiles("App summary").getByText("42 queries")).toBeTruthy(); // the busiest day
  });

  it("says when there's no habit to sum up yet", () => {
    routeFetch();
    render(<PlannerStatsPage />);
    const tiles = within(screen.getByRole("group", { name: "Habits summary" }));
    expect(tiles.getByText("needs two habits")).toBeTruthy();
    expect(tiles.getByText("no run going")).toBeTruthy();
  });

  it("charts unscheduled tasks done per day against the ones left open, with a table", () => {
    routeFetch();
    const today = getTodayDate();
    const at = (date: string) => new Date(`${date}T10:00:00`).getTime();
    saveTodos([todo("A", { completed: true, doneAt: at(shiftDate(today, -2)) }), todo("B", { completed: true }), todo("Left"), todo("Timed", { start: 600, completed: true })], shiftDate(today, -2));
    saveTodos([todo("Now", { completed: true, doneAt: at(today) }), todo("Open today")], today);
    render(<PlannerStatsPage />);
    show("Tasks");
    fireEvent.click(screen.getByText("7 days"));
    const d = shiftDate(today, -2);
    const best = `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekday(d)]} ${Number(d.slice(8))} ${new Date(d + "T00:00:00").toLocaleDateString("en-US", { month: "short" })}`;
    expect(screen.getByText(`3 in 7 days · best ${best} (2)`)).toBeTruthy();
    expect(screen.getByLabelText(`${formatShortDate(d)}: 2 done, 1 left open`)).toBeTruthy();
    expect(screen.getByLabelText(`${formatShortDate(today)} (so far): 1 done, 0 left open`)).toBeTruthy();
    expect(screen.getByText(/Average · 0\.3 a day/)).toBeTruthy(); // 2 over the 6 days that are over
    fireEvent.click(screen.getByText("All time"));
    expect(screen.getByText(/^3 in 3 days/)).toBeTruthy();
  });

  it("shows the chosen habit's year above the table on a laptop", () => {
    routeFetch();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    try {
      render(<PlannerStatsPage />);
      expect(screen.getByRole("heading", { name: "Water" })).toBeTruthy(); // the first one until another is picked
      expect(screen.getByRole("img", { name: /^Water, last 12 months/ })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /^Bath/ }));
      expect(screen.getByRole("heading", { name: "Bath" })).toBeTruthy();
      expect(screen.getAllByRole("img", { name: /last 12 months/ })).toHaveLength(1);
      expect(screen.getByRole("button", { name: /^Bath/ }).getAttribute("aria-expanded")).toBe("true");
    } finally {
      vi.stubGlobal("matchMedia", undefined);
    }
  });

  describe("habits", () => {
    const row = (label: string) => screen.getByRole("button", { name: new RegExp(`^${label}`) }).closest("li")!;

    it("opens on Habits, with water first and a row per item", () => {
      routeFetch();
      render(<PlannerStatsPage />);
      expect(within(screen.getByRole("group", { name: "Section" })).getByText("Habits").getAttribute("aria-pressed")).toBe("true");
      const names = within(screen.getByRole("list")).getAllByRole("button").map((b) => b.textContent);
      expect(names[0]).toMatch(/^Water2,500 ml a day/);
      expect(row("Bath").textContent).toContain("any day ticked");
      expect(row("Walk").textContent).toContain("any day logged");
    });

    it("shows each habit's streaks, rate over the period and last 30 days", () => {
      routeFetch();
      const today = getTodayDate();
      for (let i = 1; i <= 3; i++) setLogTick(shiftDate(today, -i), "bath", true);
      setLogTick(shiftDate(today, -10), "bath", true, 455);
      for (let i = 11; i <= 14; i++) setLogTick(shiftDate(today, -i), "bath", true);
      setLogCount(shiftDate(today, -1), "walk", 8000);
      setLogCount(shiftDate(today, -2), "walk", 450);
      render(<PlannerStatsPage />);
      expect(row("Bath").textContent).toContain("🔥 3 days · best 5 days");
      expect(row("Bath").textContent).toContain("28% of days · 30 days"); // 8 of the 29 finished days
      expect(row("Walk").textContent).toContain("4,225 steps avg");
      expect(screen.getByRole("img", { name: "Bath, last 30 days: 8 met" })).toBeTruthy();
      expect(screen.getByTitle(`Bath, ${formatShortDate(shiftDate(today, -10))}: done at 7:35 AM`)).toBeTruthy();
      expect(screen.getByTitle(`Bath, ${formatShortDate(today)}: not done`)).toBeTruthy();
      expect(screen.getByTitle(`Walk, ${formatShortDate(shiftDate(today, -1))}: 8,000 steps`)).toBeTruthy();
      expect(screen.getByTitle(`Walk, ${formatShortDate(today)}: nothing logged`)).toBeTruthy();
      expect(row("Yoga").textContent).toContain("No streak · best 0 days");
      fireEvent.click(screen.getByText("7 days"));
      expect(row("Bath").textContent).toContain("50% of days · 7 days");
      fireEvent.click(screen.getByText("All time"));
      expect(row("Bath").textContent).toContain("all time");
    });

    it("judges days against targets, and weekly habits in weeks", () => {
      routeFetch();
      const today = getTodayDate();
      setLogTarget("walk", { kind: "daily", n: 5000 });
      setLogTarget("yoga", { kind: "week", n: 1 });
      setLogCount(shiftDate(today, -1), "walk", 8000);
      setLogCount(shiftDate(today, -2), "walk", 450);
      for (let w = 1; w <= 3; w++) setLogTick(shiftDate(today, -7 * w), "yoga", true);
      render(<PlannerStatsPage />);
      expect(row("Walk").textContent).toContain("5,000 steps a day");
      expect(row("Walk").textContent).toContain("🔥 1 day · best 1 day");
      expect(screen.getByTitle(`Walk, ${formatShortDate(shiftDate(today, -2))}: 450 steps · part way`)).toBeTruthy();
      expect(screen.getByTitle(`Walk, ${formatShortDate(shiftDate(today, -1))}: 8,000 steps · met`)).toBeTruthy();
      expect(row("Yoga").textContent).toContain("1× a week");
      expect(row("Yoga").textContent).toMatch(/🔥 3 weeks · best 3 weeks/);
      expect(row("Yoga").textContent).toMatch(/% of weeks/);
    });

    it("marks an at-most habit's days over the limit", () => {
      routeFetch();
      const today = getTodayDate();
      setLogTarget("walk", { kind: "atMost", n: 100 });
      setLogCount(shiftDate(today, -1), "walk", 200);
      render(<PlannerStatsPage />);
      expect(screen.getByTitle(`Walk, ${formatShortDate(shiftDate(today, -1))}: 200 steps · over the limit`).className).toContain("bg-bf-late");
    });

    it("expands a habit to its 12-month heatmap and trend", () => {
      routeFetch();
      const today = getTodayDate();
      setLogTarget("bath", { kind: "daily", days: [1, 2, 3, 4, 5] });
      let old = shiftDate(today, -200);
      while ([0, 6].includes(weekday(old))) old = shiftDate(old, -1);
      setLogTick(old, "bath", true);
      setLogCount(shiftDate(today, -1), "walk", 8000);
      setLogCount(shiftDate(today, -2), "walk", 450);
      render(<PlannerStatsPage />);
      const bath = screen.getByRole("button", { name: /^Bath/ });
      fireEvent.click(bath);
      expect(bath.getAttribute("aria-expanded")).toBe("true");
      expect(screen.getByRole("img", { name: /^Bath, last 12 months: \d+% of days met$/ })).toBeTruthy();
      expect(screen.getByText("last 12 months")).toBeTruthy();
      expect(screen.getByTitle(`Bath, ${formatShortDate(old)}: done`)).toBeTruthy(); // older than the period
      expect(screen.getAllByTitle(/: day off$/).length).toBeGreaterThan(100);
      fireEvent.click(bath);
      expect(screen.queryByText("last 12 months")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /^Walk/ }));
      expect(screen.getByText("4,225 steps avg")).toBeTruthy();
      expect(screen.getByLabelText(`${formatShortDate(shiftDate(today, -1))}: 8,000 steps`)).toBeTruthy();
    });

    it("says there's nothing to rate for a habit with no judged days", () => {
      routeFetch();
      setLogTarget("walk", { kind: "atMost", n: 100 });
      render(<PlannerStatsPage />);
      fireEvent.click(screen.getByRole("button", { name: /^Walk/ }));
      expect(screen.getByText("Nothing to rate yet")).toBeTruthy();
      expect(screen.getByText("Over")).toBeTruthy();
      expect(row("Walk").textContent).toContain("–");
    });

    it("keeps a removed item's history under All", () => {
      routeFetch();
      setLogTick(shiftDate(getTodayDate(), -1), "stools", true);
      removeLogItem("stools");
      render(<PlannerStatsPage />);
      expect(screen.queryByRole("button", { name: /^Stools/ })).toBeNull();
      fireEvent.click(screen.getByText("All, with removed"));
      expect(row("Stools").textContent).toContain("🔥 1 day");
      fireEvent.click(screen.getByText("Shown"));
      expect(screen.queryByRole("button", { name: /^Stools/ })).toBeNull();
    });

    it("offers no All view when nothing was removed", () => {
      routeFetch();
      render(<PlannerStatsPage />);
      expect(screen.queryByText("All, with removed")).toBeNull();
    });
  });
});

describe("attachments card", () => {
  const card = () => within(screen.getByText("Attachments", { selector: "h3" }).closest("section")!);
  const ref = (id: string, extra = {}) => ({ id, kind: "image" as const, mime: "image/jpeg", size: 1, ...extra });
  const old = (days: number) => shiftDate(getTodayDate(), -days);

  function setup(deleteStatus = 200) {
    saveTodos([todo("Gym", { media: [ref("gym-00001")] })], getTodayDate());
    saveTodos([todo("Bill", { completed: true, media: [ref("bill-0001", { kind: "file", mime: "application/pdf", name: "Bill.pdf" })] })], old(100));
    saveTodos([todo("Notes", { completed: true, media: [ref("note-0001", { kind: "file", mime: "text/plain", name: "n.txt" })] })], old(40));
    const files = [
      { id: "gym-00001", mime: "image/jpeg", size: 300_000 },
      { id: "bill-0001", mime: "application/pdf", size: 1_200_000 },
      { id: "note-0001", mime: "text/plain", size: 2_000 },
      { id: "lost-0001", mime: "audio/webm", size: 50_000 },
    ];
    return routeFetch({
      "/api/usage": { buckets: [] },
      "/api/media": (_u, init) => (init?.method === "DELETE" ? new Response(JSON.stringify({ deleted: 1 }), { status: deleteStatus }) : { files }),
    });
  }

  it("shows the space used by kind, every file largest first and where it's attached", async () => {
    setup();
    render(<PlannerStatsPage />);
    show("App");
    expect(await card().findByText("1.6 MB")).toBeTruthy();
    expect(card().getByText("Photos · 1 · 300 KB")).toBeTruthy();
    expect(card().getByText("Voice notes · 1 · 50 KB")).toBeTruthy();
    expect(card().getByText("Files · 2 · 1.2 MB")).toBeTruthy();
    const rows = card().getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"));
    expect(rows).toEqual(["Select Bill.pdf, 1.2 MB", "Select Photo, 300 KB", "Select Voice note, 50 KB", "Select n.txt, 2 KB"]);
    expect(card().getByText(`Bill · ${formatShortDate(old(100))} · done`)).toBeTruthy();
    expect(card().getByText("Not attached to anything")).toBeTruthy();
  });

  it("deletes the files chosen, after asking, and takes them off their tasks", async () => {
    const fetch = setup();
    render(<PlannerStatsPage />);
    show("App");
    fireEvent.click(await card().findByLabelText("Select Photo, 300 KB"));
    fireEvent.click(card().getByLabelText("Select Bill.pdf, 1.2 MB"));
    fireEvent.click(card().getByLabelText("Select Bill.pdf, 1.2 MB"));
    fireEvent.click(card().getByText("Delete selected · 1 file, 300 KB"));
    const ask = within(screen.getByRole("alertdialog"));
    expect(ask.getByText("Delete 1 file, 300 KB? This can't be undone.")).toBeTruthy();
    fireEvent.click(ask.getByText("Cancel"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(card().getByText(/Delete selected/));
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete")));
    expect(card().getByRole("status").textContent).toBe("Deleted 1 file, 300 KB.");
    expect(JSON.parse(requests(fetch, "/api/media").find((r) => r.init?.method === "DELETE")!.init!.body as string)).toEqual({ ids: ["gym-00001"] });
    expect(loadTodos(getTodayDate())[0].media).toBeUndefined();
    expect(card().queryByLabelText("Select Photo, 300 KB")).toBeNull();
  });

  it("cleans up leftover files and attachments on tasks finished long ago", async () => {
    const fetch = setup();
    render(<PlannerStatsPage />);
    show("App");
    fireEvent.click(await card().findByText("Delete leftover files · 1 file, 50 KB"));
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete")));
    expect(card().getByText("Delete leftover files · none")).toBeTruthy();
    expect(card().getByText("1 file, 1.2 MB")).toBeTruthy(); // finished over 90 days ago
    fireEvent.change(card().getByLabelText("Finished over how many days ago"), { target: { value: "30" } });
    expect(card().getByText("2 files, 1.2 MB")).toBeTruthy();
    fireEvent.click(card().getByText("Delete attachments on tasks finished over"));
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete")));
    const deletes = requests(fetch, "/api/media").filter((r) => r.init?.method === "DELETE").map((r) => JSON.parse(r.init!.body as string).ids);
    expect(deletes).toEqual([["lost-0001"], ["bill-0001", "note-0001"]]);
    expect(loadTodos(old(100))[0].media).toBeUndefined();
  });

  it("says when deleting fails, and keeps the files", async () => {
    setup(500);
    render(<PlannerStatsPage />);
    show("App");
    fireEvent.click(await card().findByLabelText("Select Photo, 300 KB"));
    fireEvent.click(card().getByText(/Delete selected/));
    await act(async () => fireEvent.click(within(screen.getByRole("alertdialog")).getByText("Delete")));
    expect(card().getByRole("status").textContent).toMatch(/Couldn't delete them/);
    expect(loadTodos(getTodayDate())[0].media).toHaveLength(1);
  });

  it("turns the clean-ups off when another device's copy couldn't be pulled", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    routeFetch({ "/api/media": { files: [{ id: "lost-0001", mime: "image/png", size: 10 }] }, "/api/sync": () => new Response("{}", { status: 500 }) });
    render(<PlannerStatsPage />);
    show("App");
    expect(await card().findByText(/clean-ups are off for now/)).toBeTruthy();
    expect((card().getByText(/Delete leftover files/) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says when there are none, or the list can't be loaded", async () => {
    routeFetch({ "/api/media": { files: [] } });
    const { unmount } = render(<PlannerStatsPage />);
    show("App");
    expect(await card().findByText("No attachments yet.")).toBeTruthy();
    unmount();
    routeFetch({ "/api/media": () => new Response("{}", { status: 500 }) });
    render(<PlannerStatsPage />);
    show("App");
    expect(await card().findByText(/Couldn't load the list of attachments/)).toBeTruthy();
  });
});
