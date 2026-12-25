import { describe, expect, it } from "vitest";
import { firstFree, loadWith, nudgesFor, placeNudges, planWeek, sessionsLeft, smaller, stayingBehind, targetLabel, usualStart, usualWeek, weeklyNeed, workOf, type GoalContext, type PlanDay } from "./goalWork";
import { judgeGoal, weeksBehind } from "./goalProgress";
import type { Goal } from "./plannerSettings";
import { shiftDate, type Todo } from "./todos";

// Wednesday 11 November 2026, in the week of Monday the 9th.
const T = "2026-11-11";
const ms = (d: string) => new Date(`${d}T12:00:00`).getTime();
const goal = (extra: Partial<Goal> = {}): Goal => ({ id: "g", name: "Goal", createdAt: ms("2026-08-01"), startOn: "2026-08-01", ...extra });
const task = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "", goalId: "g", ...extra });
const ctx = (extra: Partial<GoalContext> = {}): GoalContext => ({ today: T, days: {}, daily: [], logs: {}, items: [], measured: {}, ...extra });
const READ = { id: "w", text: "Read", minutes: 30, times: 3 };
const books = (extra: Partial<Goal> = {}) => goal({ name: "Books", kind: "number", target: 12, unit: "books", by: "2026-12-31", entries: [{ id: "e", date: "2026-08-10", n: 1 }], work: [READ], ...extra });
const steady = (extra: Partial<Goal> = {}) => books({ entries: [{ id: "e", date: "2026-08-10", n: 11 }], ...extra });

describe("what a goal offers", () => {
  it("is its own steps, a project's next stage, or the first idea", () => {
    expect(workOf(books(), T)).toEqual([READ]);
    const stages = [{ id: "late", text: "Later" }, { id: "soon", text: "Sooner", by: "2026-11-20" }, { id: "done", text: "Done", doneAt: 1 }];
    expect(workOf(goal({ kind: "project", stages }), T)).toEqual([{ id: "soon", text: "Sooner", minutes: 60, times: 0 }]);
    expect(workOf(books({ work: undefined }), T)).toMatchObject([{ id: "idea", text: "Read" }]);
    expect(workOf(goal(), T)).toEqual([]);
    expect(workOf(books({ work: undefined, source: "app:savings" }), T)).toEqual([]);
    expect(workOf(goal({ kind: "habit", target: 3, source: "walk" }), T)).toEqual([]);
  });
});

describe("what's left in a week", () => {
  it("leaves out what's done or planned, and offers a missed one again", () => {
    expect(sessionsLeft(steady(), ctx(), T)).toHaveLength(3);
    const days = { "2026-11-09": [task("a", { goalStep: "w", completed: true }), task("b", { goalStep: "w" })], "2026-11-12": [task("c", { text: "read " })] };
    expect(sessionsLeft(steady(), ctx({ days }), T)).toHaveLength(1);
  });

  it("asks for up to twice as much from a goal that's behind", () => {
    expect(sessionsLeft(books(), ctx(), T)).toHaveLength(6);
    expect(sessionsLeft(books({ by: "2026-11-01" }), ctx(), T)).toEqual([]); // its date has passed
  });

  it("lets the goal's other tasks and repeats take a place", () => {
    const days = { "2026-11-12": [task("Library visit")] };
    const daily = [{ id: "d", text: "Read in bed", startDate: "2026-10-01", goalId: "g", days: [4, 5] }];
    expect(sessionsLeft(steady(), ctx({ days, daily }), T)).toHaveLength(0);
    expect(sessionsLeft(steady(), ctx({ daily: [{ id: "d", text: "x", startDate: "2026-10-01", goalId: "g", timesPerWeek: 2 }] }), T)).toHaveLength(1);
  });

  it("asks for a step done once, and one a month, only until it's there", () => {
    const work = [{ id: "one", text: "Pick", minutes: 15, times: 0 }, { id: "m", text: "Look back", minutes: 20, times: 1, per: "month" as const }];
    expect(sessionsLeft(steady({ work }), ctx(), T).map((s) => s.work.id)).toEqual(["one", "m"]);
    const days = { "2026-10-02": [task("x", { goalStep: "one" })], "2026-11-02": [task("y", { goalStep: "m", completed: true })] };
    expect(sessionsLeft(steady({ work }), ctx({ days }), T)).toEqual([]);
  });

  it("never asks a habit for more days than are missing", () => {
    const g = goal({ kind: "habit", target: 4, work: [{ ...READ, times: 4 }], entries: [{ id: "1", date: "2026-11-09", n: 1 }, { id: "2", date: "2026-11-10", n: 1 }] });
    expect(sessionsLeft(g, ctx(), T)).toHaveLength(2);
  });

  it("is nothing for a goal that's reached, paused, done or not started", () => {
    for (const extra of [{ entries: [{ id: "e", date: "2026-08-10", n: 12 }] }, { pausedUntil: "2026-12-01" }, { doneAt: 1 }, { archivedAt: 1 }, { startOn: "2026-12-01" }]) expect(sessionsLeft(books(extra), ctx(), T)).toEqual([]);
  });
});

describe("a day's offers", () => {
  it("come from goals that are behind, the worst for its time first", () => {
    const g = [steady({ id: "ok" }), books({ id: "slow", by: "2027-12-31" }), books({ id: "worst" })];
    const out = nudgesFor(g, ctx(), T);
    expect(out.map((n) => n.goal.id)).toEqual(["worst", "slow"]);
    expect(out[0]).toMatchObject({ minutes: 30, why: "7 books behind" });
    expect(nudgesFor(g, ctx(), "2026-11-10")).toEqual([]);
  });

  it("leave out a goal that already has something on the day", () => {
    expect(nudgesFor([books()], ctx({ days: { [T]: [task("a")] } }), T)).toEqual([]);
    expect(nudgesFor([books()], ctx({ daily: [{ id: "d", text: "x", startDate: "2026-10-01", goalId: "g" }] }), T)).toEqual([]);
  });

  it("ask for a habit only when its days run short, and for a stage two weeks ahead", () => {
    const habit = goal({ kind: "habit", target: 5, startOn: "2026-11-09", work: [{ ...READ, times: 5 }] });
    expect(nudgesFor([habit], ctx(), T)[0].why).toBe("0 of 5 days so far");
    const two = { ...habit, entries: [{ id: "1", date: "2026-11-09", n: 1 }, { id: "2", date: "2026-11-10", n: 1 }] };
    expect(nudgesFor([two], ctx(), T)).toEqual([]);
    const project = (by: string) => goal({ kind: "project", stages: [{ id: "s", text: "Book it", by }] });
    expect(nudgesFor([project("2026-11-20")], ctx(), T)[0]).toMatchObject({ why: "due Nov 20", work: { text: "Book it" } });
    expect(nudgesFor([project("2026-12-20")], ctx(), T)).toEqual([]);
  });

  it("each get their own free time, or none", () => {
    const [a] = nudgesFor([books()], ctx(), T);
    const placed = placeNudges([a, a, { ...a, minutes: 200 }], [{ from: 620, to: 660 }], 583, 720);
    expect(placed.map((p) => p.start)).toEqual([585, 660, null]);
    expect(firstFree([{ from: 0, to: 700 }, { from: 100, to: 200 }], 30, 60, 760)).toBe(705);
  });
});

describe("a week's plan", () => {
  const day = (date: string, extra: Partial<PlanDay> = {}): PlanDay => ({ date, from: 420, to: 1320, busy: [], untimed: 0, ...extra });
  const week = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];

  it("spreads a step over the days, in the evening, or from 10 at the weekend", () => {
    const { placed, unplaced } = planWeek(sessionsLeft(steady(), ctx(), T), week.map((d) => day(d)));
    expect(unplaced).toEqual([]);
    expect(new Set(placed.map((p) => p.date)).size).toBe(3);
    for (const p of placed) expect(p.start).toBe(p.date >= "2026-11-14" ? 600 : 1080);
  });

  it("uses the goal's usual time, goes round what's busy, and says what doesn't fit", () => {
    const sessions = sessionsLeft(steady(), ctx(), T);
    const days = [day(week[0], { busy: [{ from: 480, to: 500 }] }), day(week[1], { untimed: 900 }), day(week[2], { busy: [{ from: 0, to: 1440 }] })];
    const { placed, unplaced } = planWeek(sessions, days, { g: 480 });
    expect(placed.map((p) => [p.date, p.start])).toEqual([[week[0], 510]]);
    expect(unplaced).toHaveLength(2);
    // Earlier in the day when the evening is full; not at all when the free time is in pieces.
    expect(planWeek(sessions.slice(0, 1), [day(week[0], { busy: [{ from: 1000, to: 1320 }] })]).placed[0].start).toBe(420);
    expect(planWeek(sessions.slice(0, 1), [day(week[0], { from: 600, to: 660, busy: [{ from: 620, to: 640 }] })]).placed).toEqual([]);
  });

  it("learns the usual time from the last ones done", () => {
    const at = (start: number) => [task("x", { completed: true, start })];
    expect(usualStart(books(), ctx({ days: { a: at(500), b: at(1200), c: at(510) } }))).toBe(510);
    expect(usualStart(books(), ctx({ days: { a: at(500) } }))).toBeUndefined();
  });
});

describe("too many goals", () => {
  it("knows what each kind of goal takes a week", () => {
    expect(weeklyNeed(books(), T)).toBe(90);
    expect(weeklyNeed(goal({ kind: "project" }), T)).toBe(60);
    expect(weeklyNeed(goal({ kind: "project", work: [{ ...READ, times: 0 }], stages: [{ id: "s", text: "s" }] }), T)).toBe(60);
    expect(weeklyNeed(goal({ kind: "habit", target: 5, source: "walk" }), T)).toBe(100);
    expect(weeklyNeed(goal({ kind: "habit", target: 10, per: "month", source: "walk" }), T)).toBe(46);
    expect(weeklyNeed(goal({ kind: "habit", target: 3 }), T)).toBe(90);
    expect(weeklyNeed(goal({ kind: "limit", target: 3 }), T)).toBe(0);
  });

  it("compares with the weeks that had something in them", () => {
    const days = { "2026-11-03": [task("a", { completed: true, spent: 60 })], "2026-10-27": [task("b", { completed: true, duration: 30 })], "2026-10-20": [task("c", { completed: true, duration: 90 }), task("d")] };
    expect(usualWeek([], ctx({ days }))).toBe(60);
    expect(usualWeek([], ctx())).toBeNull();
    const walk = { id: "walk", label: "Walk", kind: "tick" } as GoalContext["items"][number];
    const water = { id: "water", label: "Water", kind: "number" } as GoalContext["items"][number];
    const logs = Object.fromEntries(["2026-11-03", "2026-10-27", "2026-10-20"].map((d) => [d, { ticks: { walk: true }, counts: { water: 2 } }])) as unknown as GoalContext["logs"];
    expect(usualWeek([goal({ kind: "habit", target: 5, source: "walk" }), goal({ kind: "habit", target: 5, source: "water" })], ctx({ logs, items: [walk, water] }))).toBe(40);
    const load = loadWith(books({ id: "new" }), [books()], ctx({ days }));
    expect(load).toMatchObject({ total: 180, usual: 60, tooMuch: true });
    expect(loadWith(books({ id: "new" }), [books()], ctx()).tooMuch).toBe(false);
    expect(loadWith(books({ id: "new" }), [], ctx({ days })).tooMuch).toBe(false);
  });

  it("halves a goal", () => {
    expect(smaller(books({ work: [READ, { ...READ, times: 0 }] }))).toMatchObject({ target: 6, work: [{ times: 1 }, { times: 0 }] });
    expect(smaller(goal({ kind: "habit", target: 1 })).target).toBe(1);
    expect(smaller(goal({ kind: "limit", target: 5 })).target).toBe(5);
  });
});

describe("one that stays behind", () => {
  it("offers a smaller number, a later date, and says what it takes", () => {
    const days = { "2026-10-01": [task("a", { whys: [{ why: "distracted", at: 1 }] as unknown as Todo["whys"] })] };
    const s = stayingBehind(books({ entries: [{ id: "e", date: "2026-08-10", n: 4 }] }), ctx({ days }))!;
    expect(s.weeks).toBeGreaterThanOrEqual(3);
    expect(s.smaller).toBe(5);
    expect(s.longer! > "2027-01-01").toBe(true);
    expect(s.minutes).toBeGreaterThan(90);
    expect(s.why).toBe("distracted");
  });

  it("asks nothing when put off, on track, or only just behind", () => {
    expect(stayingBehind(books({ askAfter: "2026-11-20" }), ctx())).toBeNull();
    expect(stayingBehind(books({ askAfter: "2026-11-20" }), ctx(), false)).not.toBeNull();
    expect(stayingBehind(steady(), ctx())).toBeNull();
  });

  it("gives a project's stages new dates, and a level a nearer target", () => {
    const project = goal({ kind: "project", by: "2026-12-11", stages: [{ id: "a", text: "a", doneAt: 1 }, { id: "b", text: "b", by: "2026-10-01" }, { id: "c", text: "c" }] });
    expect(stayingBehind(project, ctx())!.restage!.map((x) => x.by)).toEqual([undefined, "2026-11-26", "2026-12-11"]);
    const level = goal({ kind: "level", target: 70, from: 80, unit: "kg", by: "2026-12-31", entries: [{ id: "1", date: "2026-08-02", n: 80 }, { id: "2", date: "2026-11-01", n: 78 }] });
    expect(stayingBehind(level, ctx())!.smaller).toBe(76.9);
    const none = goal({ kind: "habit", target: 5, startOn: "2026-08-03" });
    const s = stayingBehind(none, ctx())!;
    expect([s.smaller, s.longer]).toEqual([1, undefined]);
    expect(stayingBehind(books({ entries: [] }), ctx())!.smaller).toBeUndefined();
  });

  it("rounds money down to thousands", () => {
    const g = goal({ kind: "number", unit: "₹", target: 100000, by: "2026-12-31", source: "app:savings", accounts: ["a"] });
    const points = ["2026-08-31", "2026-09-30", "2026-10-31"].map((date, i) => ({ date, total: (i + 1) * 5500 }));
    expect(stayingBehind(g, ctx({ measured: { g: { points } } }))!.smaller).toBe(27000);
  });

  it("names a target", () => {
    expect([targetLabel(goal({ kind: "habit" }), 1), targetLabel(goal({ kind: "habit", per: "month" }), 3), targetLabel(books(), 5)]).toEqual(["1 day a week", "3 days a month", "5 books"]);
  });
});

describe("verdicts", () => {
  const input = (extra = {}) => ({ logs: {}, items: [], today: T, ...extra });

  it("say where the speed so far leads", () => {
    expect(judgeGoal(books(), input())!.forecast).toBe("At this speed: 1 book by Dec 31");
    expect(judgeGoal(books({ entries: [{ id: "e", date: "2026-08-10", n: 11 }] }), input())!.forecast).toMatch(/reached around Nov 21/);
    expect(judgeGoal(books({ entries: [] }), input())!.forecast).toBe("Nothing has moved yet, so Dec 31 is slipping");
    expect(judgeGoal(books({ startOn: "2026-11-09" }), input())!.forecast).toBe("Too early to say. First forecast on Nov 16");
    expect(judgeGoal(books({ startOn: "2026-12-01" }), input())!).toMatchObject({ status: "soon", forecast: undefined });
    expect(judgeGoal(books({ pausedUntil: "2026-12-01" }), input())!.status).toBe("paused");
  });

  it("read levels, and need two readings", () => {
    const g = (entries: [string, number][]) => goal({ kind: "level", target: 70, from: 80, unit: "kg", by: "2026-12-31", entries: entries.map(([date, n], i) => ({ id: String(i), date, n })) });
    expect(judgeGoal(g([["2026-08-02", 80]]), input())!.forecast).toBe("No forecast until there are 2 readings");
    expect(judgeGoal(g([["2026-08-02", 80], ["2026-11-01", 82]]), input())!.forecast).toBe("Moving away from the target at the moment");
    expect(judgeGoal(g([["2026-08-02", 80], ["2026-11-01", 76]]), input())!).toMatchObject({ status: "behind", short: "3 kg behind" });
  });

  it("read savings and spending, and say so when Money can't be read", () => {
    const save = goal({ kind: "number", unit: "₹", target: 100000, by: "2026-12-31", source: "app:savings", accounts: ["a"] });
    expect(judgeGoal(save, input())!).toMatchObject({ fraction: null, status: null, label: "Aim ₹1,00,000" });
    expect(judgeGoal(save, input({ measured: { points: [] } }))!.forecast).toMatch(/First forecast once this month/);
    // Judged as of the last month filled in, not as of today.
    expect(judgeGoal(save, input({ measured: { points: [{ date: "2026-10-31", total: 60000 }] } }))!.status).toBe("on");
    const whole = { ...save, count: "balance" as const };
    expect(judgeGoal(whole, input({ measured: { points: [{ date: "2026-07-31", total: 80000 }, { date: "2026-10-31", total: 82000 }] } }))!.status).toBe("behind");
    expect(judgeGoal(whole, input({ measured: { points: [{ date: "2026-07-31", total: 120000 }] } }))!.status).toBe("reached");
    const limit = goal({ kind: "limit", per: "month", unit: "₹", target: 5000, source: "app:spending", category: "food" });
    expect(judgeGoal(limit, input({ measured: { amounts: [["2026-11-10", 2200]] } }))!).toMatchObject({ status: "on", forecast: "At this speed: ₹6,000 this month" });
    expect(judgeGoal(limit, input({ measured: { amounts: [["2026-11-10", 6000]] } }))!).toMatchObject({ status: "over", forecast: "₹1,000 over, with 19 days left in November" });
    expect(judgeGoal({ ...limit, unit: "km" }, input())!.label).toBe("Aim 5,000 km");
  });

  it("count finished tasks, and leave out books that don't count", () => {
    expect(judgeGoal(books({ source: "app:tasks" }), input({ finished: ["2026-09-01", "2026-09-01"] }))!.label).toBe("2 of 12 books");
    expect(judgeGoal(books({ source: "app:books", skip: ["e"] }), input())!.label).toBe("0 of 12 books");
  });

  it("tell when a project will be done, and how long a goal has been behind", () => {
    const p = goal({ kind: "project", stages: [{ id: "a", text: "a", doneAt: 1 }, { id: "b", text: "b" }] });
    expect(judgeGoal(p, input())!).toMatchObject({ forecast: "At this speed: finished around Feb 21, 2027", reachedOn: shiftDate(T, 102) });
    expect(weeksBehind(goal({ kind: "project", stages: [{ id: "b", text: "b", by: "2026-10-20" }] }), input())).toBe(3);
    expect(weeksBehind(steady(), input())).toBe(0);
    expect(weeksBehind(books({ entries: [] }), input(), 4)).toBe(4);
  });

  it("say what a habit usually manages", () => {
    const g = goal({ kind: "habit", target: 3, startOn: "2026-11-02", entries: ["2026-11-02", "2026-11-03"].map((date) => ({ id: date, date, n: 1 })) });
    expect(judgeGoal(g, input())!.forecast).toBe("At this speed: about 2 of 3 days a week");
    expect(judgeGoal({ ...g, target: 2 }, input())!.forecast).toBe("At this speed: you keep it");
  });
});
