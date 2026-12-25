import { describe, expect, it } from "vitest";
import { helpfulHabits } from "./goalCoach";
import { habitsKept, habitsThisWeek, nudgesFor, sessionsLeft, stayingBehind, weeklyNeed, workOf, type GoalContext } from "./goalWork";
import { cleanPlan } from "./goals";
import { wantsStep } from "./goalProgress";
import type { Goal, LogItemDef } from "./plannerSettings";
import { shiftDate, type DayLog } from "./todos";

// Wednesday 11 November 2026, in the week of Monday the 9th.
const T = "2026-11-11";
const walk: LogItemDef = { id: "walk", label: "Walk", kind: "number", unit: "steps", order: 1, target: { kind: "daily", n: 2000 } };
const yoga: LogItemDef = { id: "yoga", label: "Yoga", kind: "tick", order: 2, target: { kind: "daily", days: [0, 3, 5, 6] } };
const gym: LogItemDef = { id: "gym", label: "Gym", kind: "tick", order: 3, target: { kind: "week", n: 2 } };
const bath: LogItemDef = { id: "bath", label: "Bath", kind: "tick", order: 4 };
const goal = (extra: Partial<Goal> = {}): Goal => ({ id: "g", name: "Reach a healthy weight", createdAt: 1, startOn: "2026-08-01", by: "2026-12-31", kind: "level", target: 62, from: 74, unit: "kg", source: "weight", habits: ["walk", "yoga"], ...extra });
const ctx = (logs: Record<string, DayLog>): GoalContext => ({ today: T, days: {}, daily: [], logs, items: [walk, yoga, gym, bath], measured: {} });
// Every day of the 14 weeks before today: `steps` walked, yoga ticked when asked, weight standing still.
const past = (steps: number, ticked: boolean) =>
  Object.fromEntries(Array.from({ length: 98 }, (_, i) => [shiftDate(T, -i), { weight: 74, counts: { walk: steps }, ...(ticked ? { ticks: { yoga: { at: 400 } } } : {}) } as unknown as DayLog]));

describe("a goal's habits", () => {
  it("count this week's days against their own target", () => {
    const logs = { "2026-11-09": { counts: { walk: 2500 } }, "2026-11-10": { counts: { walk: 900 } }, [T]: { counts: { walk: 3000 }, ticks: { yoga: { at: 400 }, bath: { at: 400 }, gym: { at: 1 } } } } as unknown as Record<string, DayLog>;
    const show = (habits: string[]) => habitsThisWeek(goal({ habits }), ctx(logs)).map((h) => [h.item.label, h.done, h.of]);
    expect(show(["walk", "yoga", "gym", "bath", "deleted"])).toEqual([["Walk", 2, 7], ["Yoga", 1, 4], ["Gym", 1, 2], ["Bath", 1, undefined]]);
    expect(habitsThisWeek(goal({ habits: undefined }), ctx(logs))).toEqual([]);
    expect(habitsThisWeek(goal(), { ...ctx(logs), items: [{ ...walk, removed: true }] })).toEqual([]);
  });

  it("never become tasks, offers or extra load", () => {
    const g = goal({ kind: "number", source: undefined, unit: "songs" });
    expect(workOf(g, T)).toEqual([]);
    expect(sessionsLeft(g, ctx({}), T)).toEqual([]);
    expect(nudgesFor([g], ctx({}), T)).toEqual([]);
    expect(weeklyNeed(g, T)).toBe(0);
    expect([wantsStep(g, T), wantsStep(goal({ kind: "number", source: undefined, habits: undefined }), T)]).toEqual([false, true]);
  });

  it("tell a missed habit from a plan that doesn't work", () => {
    expect(habitsKept(goal(), ctx(past(2500, false)))!.missed).toMatchObject({ item: yoga, done: 0, of: 4 });
    expect(habitsKept(goal(), ctx(past(2500, true)))).toEqual({ missed: null });
    expect(stayingBehind(goal(), ctx(past(2500, true)))!.habits).toEqual({ missed: null });
    expect(stayingBehind(goal({ habits: undefined }), ctx(past(0, true)))!.habits).toBeUndefined();
    // Nothing to judge: no target, or not a whole week yet.
    expect(habitsKept(goal({ habits: ["bath"] }), ctx({}))).toBeNull();
    expect(habitsKept(goal({ startOn: "2026-11-09" }), ctx({}))).toBeNull();
  });

  it("are suggested by what the goal is about", () => {
    const items = [walk, yoga, bath, { label: "Piano" }, { label: "Read" }];
    const labels = (name: string, kind: Goal["kind"] = "number") => helpfulHabits({ name, kind }, items).map((i) => i.label);
    expect(labels("Reach a healthy weight", "level")).toEqual(["Walk", "Yoga"]);
    expect(labels("Learn 6 songs")).toEqual(["Piano"]);
    expect(labels("Read 12 books")).toEqual(["Read"]);
    expect(labels("Walk 5 days a week", "habit")).toEqual([]);
    expect(labels("Zzz")).toEqual([]);
  });

  it("are kept as ids, each once", () => {
    expect(cleanPlan({ habits: ["walk", "walk", 3, ""] })).toEqual({ habits: ["walk"] });
    expect(cleanPlan({ habits: "walk" })).toEqual({});
  });
});
