import { describe, expect, it } from "vitest";
import { bestStreak, dayList, dayStatus, habitCells, habitProgress, habitRate, habitStreak, habitSummary, habitsDone, targetLabel, valueOf, waterItem, weekCount } from "./plannerHabits";
import type { LogItemDef } from "./plannerSettings";
import type { DayLog } from "./todos";

// 2026-12-07 is a Monday; 2026-12-13 the Sunday that ends its week.
const tick = (id: string, target?: LogItemDef["target"]): LogItemDef => ({ id, label: id, kind: "tick", order: 0, ...(target ? { target } : {}) });
const num = (id: string, target?: LogItemDef["target"], unit?: string): LogItemDef => ({ id, label: id, kind: "number", order: 0, ...(unit ? { unit } : {}), ...(target ? { target } : {}) });
const ticked = (...ids: string[]): DayLog => ({ ticks: Object.fromEntries(ids.map((id) => [id, {}])) });

describe("habitsDone", () => {
  it("has the ticks and the numbers that met their target, with their times", () => {
    const log: DayLog = { ticks: { bath: { at: 430 }, yoga: {} }, counts: { walk: 8000, read: 5, coffee: 3, notes: 2, old: 4 }, countsAt: { walk: 1100, read: 600, coffee: 700, notes: 800 } };
    const items = [tick("bath"), tick("yoga"), tick("brush"), num("walk", { kind: "daily", n: 8000 }, "steps"), num("read", { kind: "daily", n: 20 }), num("coffee", { kind: "atMost", n: 2 }), num("notes"), num("old")];
    expect(habitsDone(log, items, "2026-12-07")).toEqual([
      { id: "bath", label: "bath", at: 430 },
      { id: "walk", label: "walk", at: 1100, note: "8,000 steps" },
      { id: "notes", label: "notes", at: 800, note: "2" },
    ]);
  });
});

describe("valueOf", () => {
  it("reads a tick, a count and water", () => {
    const log: DayLog = { ticks: { bath: {} }, counts: { walk: 4000, coffee: 0 }, water: 1500 };
    expect(valueOf(log, tick("bath"))).toBe(1);
    expect(valueOf(log, tick("yoga"))).toBeUndefined();
    expect(valueOf(log, num("walk"))).toBe(4000);
    expect(valueOf(log, num("coffee"))).toBeUndefined();
    expect(valueOf(log, waterItem(2500))).toBe(1500);
    expect(valueOf(undefined, waterItem(2500))).toBeUndefined();
  });
});

describe("dayStatus", () => {
  it("without a target, is done when ticked or counted", () => {
    expect(dayStatus(ticked("bath"), tick("bath"), "2026-12-07")).toBe("done");
    expect(dayStatus({}, tick("bath"), "2026-12-07")).toBe("missed");
    expect(dayStatus({ counts: { walk: 10 } }, num("walk"), "2026-12-07")).toBe("done");
  });

  it("skips weekdays a target doesn't cover", () => {
    const gym = tick("gym", { kind: "daily", days: [1, 3, 5] });
    expect(dayStatus({}, gym, "2026-12-08")).toBe("off"); // Tuesday
    expect(dayStatus({}, gym, "2026-12-09")).toBe("missed");
    expect(dayStatus(ticked("gym"), gym, "2026-12-08")).toBe("off");
  });

  it("judges a daily number against its amount", () => {
    const walk = num("walk", { kind: "daily", n: 10000 });
    expect(dayStatus({ counts: { walk: 12000 } }, walk, "2026-12-07")).toBe("done");
    expect(dayStatus({ counts: { walk: 6000 } }, walk, "2026-12-07")).toBe("partial");
    expect(dayStatus({}, walk, "2026-12-07")).toBe("missed");
  });

  it("judges an at-most number only on days with a log", () => {
    const coffee = num("coffee", { kind: "atMost", n: 2 });
    expect(dayStatus({ counts: { coffee: 2 } }, coffee, "2026-12-07")).toBe("done");
    expect(dayStatus({ counts: { coffee: 3 } }, coffee, "2026-12-07")).toBe("missed");
    expect(dayStatus({ water: 500 }, coffee, "2026-12-07")).toBe("done"); // logged the day, no coffee
    expect(dayStatus(undefined, coffee, "2026-12-07")).toBe("none");
  });

  it("leaves a weekly habit's days unjudged unless ticked", () => {
    const yoga = tick("yoga", { kind: "week", n: 3 });
    expect(dayStatus(ticked("yoga"), yoga, "2026-12-07")).toBe("done");
    expect(dayStatus({}, yoga, "2026-12-07")).toBe("none");
  });

  it("judges water against its goal", () => {
    expect(dayStatus({ water: 2500 }, waterItem(2500), "2026-12-07")).toBe("done");
    expect(dayStatus({ water: 1000 }, waterItem(2500), "2026-12-07")).toBe("partial");
  });
});

describe("habitStreak", () => {
  it("counts days, keeping the run while today is open", () => {
    const bath = tick("bath");
    const logs = { "2026-12-05": ticked("bath"), "2026-12-06": ticked("bath"), "2026-12-07": ticked("bath") };
    expect(habitStreak(logs, bath, "2026-12-07")).toEqual({ n: 3, unit: "day" });
    expect(habitStreak(logs, bath, "2026-12-08")).toEqual({ n: 3, unit: "day" });
    expect(habitStreak(logs, bath, "2026-12-09")).toEqual({ n: 0, unit: "day" });
  });

  it("only counts days that met the target, and steps over days off", () => {
    const walk = num("walk", { kind: "daily", n: 5000, days: [1, 3, 5] });
    const logs = {
      "2026-12-02": { counts: { walk: 6000 } }, // Wed
      "2026-12-04": { counts: { walk: 7000 } }, // Fri
      "2026-12-07": { counts: { walk: 5000 } }, // Mon
      "2026-12-09": { counts: { walk: 2000 } }, // Wed, short so far
    };
    expect(habitStreak(logs, walk, "2026-12-09")).toEqual({ n: 3, unit: "day" });
    expect(habitStreak({ ...logs, "2026-11-30": { counts: { walk: 100 } } }, walk, "2026-12-09").n).toBe(3); // the Monday before breaks it
  });

  it("counts weeks for a weekly habit, the current week still open", () => {
    const yoga = tick("yoga", { kind: "week", n: 2 });
    const logs = {
      "2026-11-24": ticked("yoga"),
      "2026-11-26": ticked("yoga"), // week of 23 Nov: 2
      "2026-11-30": ticked("yoga"),
      "2026-12-06": ticked("yoga"), // week of 30 Nov: 2
      "2026-12-08": ticked("yoga"), // this week: 1 so far
    };
    expect(habitStreak(logs, yoga, "2026-12-09")).toEqual({ n: 2, unit: "week" });
    expect(habitStreak({ ...logs, "2026-12-09": ticked("yoga") }, yoga, "2026-12-09")).toEqual({ n: 3, unit: "week" });
    expect(habitStreak({}, yoga, "2026-12-09")).toEqual({ n: 0, unit: "week" });
  });
});

describe("weekCount and habitProgress", () => {
  const yoga = tick("yoga", { kind: "week", n: 5 });
  const logs = { "2026-12-06": ticked("yoga"), "2026-12-07": ticked("yoga"), "2026-12-13": ticked("yoga"), "2026-12-14": ticked("yoga") };

  it("counts Monday to Sunday", () => {
    expect(weekCount(logs, yoga, "2026-12-10")).toBe(2);
  });

  it("gives a weekly habit's ticks, and a number's amount against its target", () => {
    expect(habitProgress(logs, yoga, "2026-12-09")).toEqual({ value: 2, of: 5, per: "week", over: false });
    const walk = num("walk", { kind: "daily", n: 10000 });
    expect(habitProgress({ "2026-12-09": { counts: { walk: 6000 } } }, walk, "2026-12-09")).toEqual({ value: 6000, of: 10000, per: "day", over: false });
    const coffee = num("coffee", { kind: "atMost", n: 0 });
    expect(habitProgress({ "2026-12-09": { counts: { coffee: 1 } } }, coffee, "2026-12-09")).toMatchObject({ value: 1, of: 0, over: true });
    expect(habitProgress({}, coffee, "2026-12-09")).toMatchObject({ value: 0, over: false });
  });

  it("has none for a plain item or a tick on chosen days", () => {
    expect(habitProgress(logs, tick("bath"), "2026-12-09")).toBeNull();
    expect(habitProgress(logs, num("walk"), "2026-12-09")).toBeNull();
    expect(habitProgress(logs, tick("gym", { kind: "daily", days: [1] }), "2026-12-09")).toBeNull();
  });
});

describe("targetLabel", () => {
  it("describes each kind", () => {
    expect(targetLabel(tick("bath"))).toBe("");
    expect(targetLabel(tick("gym", { kind: "daily", days: [5, 1, 0] }))).toBe("Mon Fri Sun");
    expect(targetLabel(tick("yoga", { kind: "week", n: 5 }))).toBe("5× a week");
    expect(targetLabel(num("walk", { kind: "daily", n: 10000 }, "steps"))).toBe("10,000 steps a day");
    expect(targetLabel(num("coffee", { kind: "atMost", n: 2, days: [1, 2] }))).toBe("at most 2 a day · Mon Tue");
    expect(dayList([0, 6])).toBe("Sat Sun");
  });
});

describe("bestStreak, habitRate and habitCells", () => {
  it("finds the longest run of days, stepping over days off", () => {
    const gym = tick("gym", { kind: "daily", days: [1, 3, 5] });
    const logs = { "2026-11-30": ticked("gym"), "2026-12-02": ticked("gym"), "2026-12-07": ticked("gym") }; // Fri 4 Dec missed
    expect(bestStreak(logs, gym, "2026-11-30", "2026-12-09")).toEqual({ n: 2, unit: "day" });
    expect(bestStreak({}, gym, "2026-11-30", "2026-12-09")).toEqual({ n: 0, unit: "day" });
  });

  it("finds the longest run of weeks", () => {
    const yoga = tick("yoga", { kind: "week", n: 1 });
    const logs = { "2026-11-17": ticked("yoga"), "2026-11-24": ticked("yoga"), "2026-12-08": ticked("yoga") };
    expect(bestStreak(logs, yoga, "2026-11-16", "2026-12-09")).toEqual({ n: 2, unit: "week" });
  });

  it("rates judged days, counting the last day only once it's met", () => {
    const walk = num("walk", { kind: "daily", n: 100 });
    const logs = { "2026-12-07": { counts: { walk: 100 } }, "2026-12-08": { counts: { walk: 50 } } };
    expect(habitRate(logs, walk, "2026-12-07", "2026-12-09")).toBe(50);
    expect(habitRate({ ...logs, "2026-12-09": { counts: { walk: 200 } } }, walk, "2026-12-07", "2026-12-09")).toBe(67);
    expect(habitRate({}, walk, "2026-12-09", "2026-12-09")).toBeNull();
    const coffee = num("coffee", { kind: "atMost", n: 1 });
    expect(habitRate({ "2026-12-07": { water: 10 } }, coffee, "2026-12-01", "2026-12-08")).toBe(100); // days with no log aren't judged
  });

  it("rates weeks for a weekly habit, the current week once it's met", () => {
    const yoga = tick("yoga", { kind: "week", n: 1 });
    const logs = { "2026-11-24": ticked("yoga") };
    expect(habitRate(logs, yoga, "2026-11-23", "2026-12-09")).toBe(50); // 23 Nov met, 30 Nov missed, this week open
    expect(habitRate({ ...logs, "2026-12-09": ticked("yoga") }, yoga, "2026-11-23", "2026-12-09")).toBe(67);
  });

  it("lists each day's status, amount and tick time", () => {
    const logs: Record<string, DayLog> = { "2026-12-07": { ticks: { bath: { at: 450 } } } };
    expect(habitCells(logs, tick("bath"), "2026-12-07", "2026-12-08")).toEqual([
      { date: "2026-12-07", status: "done", value: 1, at: 450 },
      { date: "2026-12-08", status: "missed" },
    ]);
    expect(habitCells({ "2026-12-07": { counts: { walk: 9 } } }, num("walk"), "2026-12-07", "2026-12-07")).toEqual([{ date: "2026-12-07", status: "done", value: 9 }]);
  });
});

describe("habitSummary", () => {
  it("averages the rates, counts perfect days, and names the longest run and the weakest habit", () => {
    const bath = tick("bath", { kind: "daily", days: [0, 1, 2, 3, 4, 5, 6] });
    const gym = tick("gym", { kind: "daily", days: [1, 3] }); // Mondays and Wednesdays
    const coffee = num("coffee", { kind: "atMost", n: 2 });
    const plain = tick("plain"); // no target: not a habit here
    const logs: Record<string, DayLog> = {
      "2026-12-07": { ticks: { bath: {}, gym: {} }, counts: { coffee: 1 } }, // Mon: all met
      "2026-12-08": { ticks: { bath: {} } }, // Tue: gym off, coffee 0 met
      "2026-12-09": { ticks: { bath: {} }, counts: { coffee: 4 } }, // Wed: gym missed, coffee over
      // Thu: nothing at all; bath missed, coffee not judged
      "2026-12-11": { ticks: { bath: {}, plain: {} } }, // Fri
    };
    const r = habitSummary(logs, [bath, gym, coffee, plain], "2026-12-07", "2026-12-11");
    expect(r.perfect).toBe(3); // Mon, Tue and Fri (coffee judged and met at 0); Wed and Thu missed something
    // bath 4/5 = 80, gym 1/2 = 50, coffee 3/4 = 75 → 68
    expect(r.rate).toBe(68);
    expect(r.longest).toEqual({ item: bath, streak: { n: 1, unit: "day" } });
    expect(r.weakest).toEqual({ item: gym, rate: 50 });
  });

  it("has nothing to say without habits, and no weakest with only one", () => {
    expect(habitSummary({}, [tick("plain")], "2026-12-07", "2026-12-08")).toEqual({ rate: null, perfect: 0, longest: null, weakest: null });
    const one = habitSummary({ "2026-12-07": ticked("bath") }, [tick("bath", { kind: "daily", days: [1] })], "2026-12-07", "2026-12-07");
    expect(one).toMatchObject({ rate: 100, perfect: 1, weakest: null });
  });
});
