import { describe, expect, it } from "vitest";
import { cleanPlan, fmtAmount, GOAL_AREAS, goalYear, mergeEntries, planProblem, quarterEnd } from "./goals";
import { judgeGoal, stagesAhead, wantsStep } from "./goalProgress";
import { TAG_PALETTE, type Goal, type LogItemDef } from "./plannerSettings";
import type { DayLog } from "./todos";

const goal = (extra: Partial<Goal>): Goal => ({ id: "g", name: "G", createdAt: new Date(2026, 0, 1).getTime(), startOn: "2026-01-01", by: "2026-12-31", ...extra });
const entry = (date: string, n: number) => ({ id: date + n, date, n });
const judge = (g: Partial<Goal>, today: string, logs: Record<string, DayLog> = {}, items: LogItemDef[] = [], finished: string[] = []) => judgeGoal(goal(g), { logs, items, finished, today });

describe("goal plans", () => {
  it("keeps only well-formed fields", () => {
    expect(cleanPlan(null)).toEqual({});
    expect(cleanPlan({ area: "moon", kind: "x", why: " ", startOn: "2026-13-45", target: -2, per: "day", entries: [{ id: "a", date: "bad", n: 1 }, null], stages: [{ id: 1, text: "x" }, { id: "s", text: " " }] })).toEqual({});
    const good = { area: "health", why: "Energy", kind: "level", startOn: "2026-01-01", target: -2, unit: "kg", from: 3, per: "week", source: "weight", entries: [entry("2026-01-02", 4)], stages: [{ id: "s", text: "Half", by: "2026-06-30", doneAt: 5 }] };
    expect(cleanPlan(good)).toEqual(good);
  });

  it("says what a plan lacks", () => {
    expect(planProblem({})).toBeNull();
    expect(planProblem({ kind: "project" })).toBeNull();
    expect(planProblem({ kind: "number" })).toMatch(/number/);
    expect(planProblem({ kind: "habit" })).toBe("How many days?");
    expect(planProblem({ kind: "habit", target: 8 })).toBe("Give whole days, 1 to 7");
    expect(planProblem({ kind: "habit", target: 32, per: "month" })).toBe("Give whole days, 1 to 31");
    expect(planProblem({ kind: "habit", target: 8, per: "month" })).toBeNull();
  });

  it("keeps the amounts of both copies when two devices changed a goal", () => {
    const a = entry("2026-01-02", 1);
    const b = entry("2026-01-01", 2);
    expect(mergeEntries([a], [b, a])).toEqual([b, a]);
    expect(mergeEntries(undefined, [a])).toEqual([a]);
    expect(mergeEntries([a], undefined)).toEqual([a]);
  });

  it("writes amounts and finds quarters and the year being planned", () => {
    expect([fmtAmount(150000, "₹"), fmtAmount(1.25, "kg"), fmtAmount(3)]).toEqual(["₹1,50,000", "1.3 kg", "3"]);
    expect(["2026-01-05", "2026-04-01", "2026-09-30", "2026-12-24"].map(quarterEnd)).toEqual(["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"]);
    expect(goalYear("2026-12-24")).toEqual({ year: 2027, start: "2027-01-01", end: "2027-12-31" });
    expect(goalYear("2026-03-05")).toEqual({ year: 2026, start: "2026-03-05", end: "2026-12-31" });
  });

  it("uses the checked palette, and every example can be saved once it has a number", () => {
    for (const a of GOAL_AREAS) {
      expect(TAG_PALETTE).toContain(a.color);
      for (const e of a.examples) expect(planProblem({ ...cleanPlan({ ...e, stages: [] }), target: e.target ?? 1 })).toBeNull();
    }
  });
});

describe("judgeGoal", () => {
  it("leaves a plain goal unjudged, and a later one waiting", () => {
    expect(judge({}, "2026-03-01")).toBeNull();
    expect(judge({ kind: "number", target: 12, startOn: "2026-06-01" }, "2026-03-01")?.status).toBe("soon");
    expect(wantsStep(goal({ startOn: "2026-06-01" }), "2026-03-01")).toBe(false);
    expect(wantsStep(goal({}), "2026-03-01")).toBe(true);
    expect(wantsStep(goal({ kind: "habit" }), "2026-03-01")).toBe(false);
  });

  it("holds a number against an even pace, and says what it takes", () => {
    const g = { kind: "number" as const, target: 12, unit: "books" };
    expect(judge(g, "2026-01-05")?.status).toBe("on"); // too early to tell
    expect(judge(g, "2026-07-01")).toMatchObject({ status: "behind", label: "0 of 12 books", detail: "2 books a month gets you there" });
    expect(judge({ ...g, target: 6 }, "2026-07-01")?.detail).toBe("1 book a month gets you there");
    expect(judge({ ...g, entries: [entry("2026-02-01", 6), entry("2025-12-01", 50)] }, "2026-07-01")).toMatchObject({ status: "on", fraction: 0.5 });
    expect(judge({ ...g, entries: [entry("2026-02-01", 12)] }, "2026-07-01")?.status).toBe("reached");
    expect(judge({ ...g, by: undefined }, "2026-07-01")?.status).toBeNull();
    expect(judge(g, "2027-02-01")).toMatchObject({ status: "behind", detail: undefined });
    expect(judge({ kind: "number", target: 52000, unit: "₹" }, "2026-01-01")).toMatchObject({ label: "₹0 of ₹52,000", detail: "₹998 a week gets you there" });
  });

  it("follows a level up or down, from the check-in's weight too", () => {
    const g = { kind: "level" as const, target: 72, unit: "kg", source: "weight" };
    expect(judge(g, "2026-02-01")).toMatchObject({ fraction: 0, status: null });
    const logs = { "2026-01-02": { weight: 80 }, "2026-02-01": { weight: 76 } };
    expect(judge(g, "2026-02-01", logs)).toMatchObject({ fraction: 0.5, label: "Now 76 kg · aim 72 kg", status: "on" });
    expect(judge(g, "2026-03-01", { ...logs, "2026-03-01": { weight: 71 } })?.status).toBe("reached");
    expect(judge({ ...g, source: undefined, from: 72 }, "2026-02-01")?.status).toBe("reached");
  });

  it("judges a habit by its last whole weeks, counting log days and linked tasks once a day", () => {
    const walk: LogItemDef = { id: "walk", label: "Walk", kind: "number", order: 0, target: { kind: "daily", n: 100 } };
    const g = { kind: "habit" as const, target: 2, source: "walk", startOn: "2026-03-02" };
    const logs = { "2026-03-02": { counts: { walk: 100 } }, "2026-03-03": { counts: { walk: 50 } }, "2026-03-10": { counts: { walk: 200 } } };
    expect(judge(g, "2026-03-04", logs, [walk])).toMatchObject({ label: "1 of 2 days this week", status: "on", detail: undefined });
    expect(judge(g, "2026-03-10", logs, [walk], ["2026-03-04", "2026-03-10"])).toMatchObject({ label: "1 of 2 days this week", detail: "1 of 1 week kept", status: "on" });
    expect(judge(g, "2026-03-24", logs, [walk])).toMatchObject({ detail: "0 of 3 weeks kept", status: "behind" });
    expect(judge({ ...g, per: "month", source: undefined, entries: [entry("2026-04-03", 1)] }, "2026-05-02")).toMatchObject({ label: "0 of 2 days this month", detail: "0 of 1 month kept" });
  });

  it("warns when a limit is passed", () => {
    const g = { kind: "limit" as const, target: 5000, unit: "₹", per: "month" as const };
    expect(judge(g, "2026-02-03")).toMatchObject({ status: null, label: "₹0 of ₹5,000 this month" });
    expect(judge({ ...g, entries: [entry("2026-01-04", 6000), entry("2026-02-02", 3000)] }, "2026-02-03")).toMatchObject({ status: "on", detail: "0 of 1 month kept" });
    expect(judge({ ...g, unit: "meals", target: 1, entries: [entry("2026-02-02", 2)] }, "2026-02-03")).toMatchObject({ status: "over", label: "2 of 1 meals this month" });
  });

  it("counts a project's stages, and is behind once one is late", () => {
    expect(judge({ kind: "project" }, "2026-02-01")).toMatchObject({ fraction: null, status: null });
    const stages = [{ id: "a", text: "A", doneAt: 1 }, { id: "b", text: "B", by: "2026-02-01" }];
    expect(judge({ kind: "project", stages }, "2026-02-01")).toMatchObject({ label: "1 of 2 stages", status: "on" });
    expect(judge({ kind: "project", stages }, "2026-02-02")).toMatchObject({ detail: "1 stage late", status: "behind" });
    expect(judge({ kind: "project", stages: [stages[0]] }, "2026-02-02")?.status).toBe("reached");
  });

  it("lists late stages and the next quarter that has any", () => {
    const g = goal({ stages: [{ id: "a", text: "Late", by: "2026-01-10" }, { id: "b", text: "Next", by: "2026-05-01" }, { id: "c", text: "Far", by: "2026-11-01" }, { id: "d", text: "No date" }] });
    const ahead = stagesAhead([g], "2026-02-01", quarterEnd)!;
    expect([ahead.by, ...ahead.stages.map((s) => s.stage.text)]).toEqual(["2026-06-30", "Late", "Next"]);
    expect(stagesAhead([goal({})], "2026-02-01", quarterEnd)).toBeNull();
  });
});
