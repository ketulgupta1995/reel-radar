import { describe, expect, it } from "vitest";
import { spreadStages, suggestStages, suggestSteps, timesLabel, weeklyMinutes } from "./goalCoach";

const T = "2026-11-08";

describe("suggestSteps", () => {
  it("sizes reading by the books and the time left", () => {
    const [first, ...more] = suggestSteps({ name: "Read 12 books", kind: "number", target: 12, unit: "books", by: "2027-11-08" }, T);
    // 12 books × 6 hours over 52 weeks: 83 minutes a week.
    expect(first).toMatchObject({ text: "Read", minutes: 30, times: 3, pick: true, why: "About 6 h for each, so 1.5 h a week" });
    expect(more.length).toBeGreaterThan(1);
    expect(more.every((m) => !m.pick)).toBe(true);
  });

  it("asks for longer sittings when there is little time, and stops at 2 hours a day", () => {
    expect(suggestSteps({ name: "Read 4 books", kind: "number", target: 4, by: "2026-12-06" }, T)[0]).toMatchObject({ minutes: 60, times: 6 });
    expect(suggestSteps({ name: "Read 40 books", kind: "number", target: 40, by: "2026-12-06" }, T)[0]).toMatchObject({ minutes: 120, times: 7 });
    // Counted from its start, not from today.
    expect(suggestSteps({ name: "Read 4 books", kind: "number", target: 4, startOn: "2026-12-01", by: "2026-12-08" }, T)[0].minutes).toBe(120);
  });

  it("names a habit's step after the goal, as often as the goal asks", () => {
    expect(suggestSteps({ name: "Walk 5 days a week", kind: "habit", target: 5 }, T)[0]).toMatchObject({ text: "Walk", times: 5 });
    expect(suggestSteps({ name: "Invest every month", kind: "habit", target: 1, per: "month" }, T)[0]).toMatchObject({ text: "Invest", times: 1, per: "month" });
    expect(suggestSteps({ name: "Save every week", kind: "habit", target: 1 }, T)[0].per).toBeUndefined();
    expect(suggestSteps({ name: "daily", kind: "habit", target: 7 }, T)[0].text).toBe("Spend time on it");
  });

  it("says what to save a month", () => {
    expect(suggestSteps({ name: "Save for a fund", kind: "number", target: 120000, unit: "₹", by: "2027-11-08" }, T)[0]).toMatchObject({ text: "Move ₹10,000 to savings", per: "month" });
    expect(suggestSteps({ name: "Earn from the shop", kind: "number", target: 120000, unit: "₹", by: "2027-11-08" }, T)[0].text).toBe("Work on it, one small piece");
  });

  it("falls back to the area, then to something general", () => {
    expect(suggestSteps({ name: "Feel better", area: "health" }, T)[0].text).toBe("Exercise");
    expect(suggestSteps({ name: "Zzz" }, T)[0].text).toBe("Spend time on it");
  });
});

describe("stages", () => {
  it("come from the name", () => {
    expect(suggestStages({ name: "Launch my app" })).toContain("Launch it");
    expect(suggestStages({ name: "Zzz" })[0]).toMatch(/done/);
    expect(suggestStages({ name: "Sleep well" })[0]).toMatch(/done/); // a topic without stages of its own
  });

  it("get even dates, leaving done and dated ones", () => {
    const stages = [{ id: "a", text: "a", doneAt: 1 }, { id: "b", text: "b" }, { id: "c", text: "c", by: "2026-11-10" }, { id: "d", text: "d" }];
    expect(spreadStages(stages, "2026-11-01", "2026-11-21").map((s) => s.by)).toEqual([undefined, "2026-11-11", "2026-11-10", "2026-11-21"]);
    expect(spreadStages(stages, "2026-11-21", "2026-11-01")).toBe(stages);
  });
});

it("adds up a week and names how often", () => {
  expect(weeklyMinutes([{ minutes: 30, times: 3 }, { minutes: 60, times: 0 }, { minutes: 87, times: 1, per: "month" }])).toBe(110);
  expect([timesLabel({ times: 0 }), timesLabel({ times: 2 }), timesLabel({ times: 1, per: "month" })]).toEqual(["once", "2× a week", "1× a month"]);
});
