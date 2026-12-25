import { describe, expect, it } from "vitest";
import { daysBetween, forToday, isPast, nextDate, upcoming, type PlannerEvent } from "./plannerEvents";

const ev = (name: string, date: string, extra: Partial<PlannerEvent> = {}): PlannerEvent => ({ id: `event-${name}`, name, date, ...extra });

describe("plannerEvents", () => {
  it("counts days between dates across months and years", () => {
    expect(daysBetween("2026-12-09", "2026-12-21")).toBe(12);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2026-12-09", "2026-12-01")).toBe(-8);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2); // across a clock change
  });

  it("finds the next date: one-offs keep theirs, yearly ones come round", () => {
    expect(nextDate(ev("Goa", "2026-12-21"), "2026-12-09")).toBe("2026-12-21");
    expect(nextDate(ev("Old", "2026-01-01"), "2026-12-09")).toBe("2026-01-01");
    expect(nextDate(ev("Mom", "1960-12-25", { yearly: true }), "2026-12-09")).toBe("2026-12-25");
    expect(nextDate(ev("Mom", "1960-03-02", { yearly: true }), "2026-12-09")).toBe("2027-03-02");
    expect(nextDate(ev("Mom", "1960-12-09", { yearly: true }), "2026-12-09")).toBe("2026-12-09");
    expect(nextDate(ev("Later", "2028-05-01", { yearly: true }), "2026-12-09")).toBe("2028-05-01");
  });

  it("puts 29 February on the 28th in other years", () => {
    const leap = ev("Leap", "2024-02-29", { yearly: true });
    expect(nextDate(leap, "2026-12-09")).toBe("2027-02-28");
    expect(nextDate(leap, "2027-03-01")).toBe("2028-02-29");
    expect(nextDate(leap, "2099-03-01")).toBe("2100-02-28"); // not a leap year
    expect(nextDate(leap, "1999-03-01")).toBe("2024-02-29"); // before it starts
  });

  it("lists what's to come soonest first, and what Today shows", () => {
    const events = [ev("Goa", "2026-12-21", { emoji: "✈️" }), ev("Mom", "1960-01-03", { yearly: true }), ev("Gone", "2026-12-01"), ev("Now", "2026-12-09"), ev("Far", "2027-06-01"), ev("Also", "2026-12-21"), ev("Next", "2026-12-10")];
    expect(isPast(events[2], "2026-12-09")).toBe(true);
    expect(upcoming(events, "2026-12-09").map((u) => [u.event.name, u.days])).toEqual([["Now", 0], ["Next", 1], ["Also", 12], ["Goa", 12], ["Mom", 25], ["Far", 174]]);
    const t = forToday(events, "2026-12-09");
    expect(t.today.map((u) => u.event.name)).toEqual(["Now"]);
    expect(t.soon.map((u) => u.event.name)).toEqual(["Next", "Also", "Goa"]);
    expect(forToday([ev("Far", "2027-06-01")], "2026-12-09")).toEqual({ today: [], soon: [] });
  });
});
