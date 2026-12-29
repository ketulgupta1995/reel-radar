import { describe, expect, it } from "vitest";
import { daysBetween, duePrep, forToday, isMade, isPast, nextDate, prepDay, prepIdeas, upcoming, type PlannerEvent } from "./plannerEvents";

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

describe("getting ready for an event", () => {
  const gift = { id: "s1", text: "Buy a gift", before: 7 };

  it("is due from its day until the event, once each time round", () => {
    const mom = ev("Mom", "1960-12-25", { yearly: true, prep: [gift, { id: "s2", text: "Call", before: 0 }] });
    expect(duePrep([mom], "2026-12-17")).toEqual([]);
    expect(duePrep([mom], "2026-12-18").map((d) => [d.step.text, d.date])).toEqual([["Buy a gift", "2026-12-25"]]);
    expect(duePrep([mom], "2026-12-25").map((d) => d.step.text)).toEqual(["Buy a gift", "Call"]); // the planner wasn't opened until then
    const made = { ...mom, prep: [{ ...gift, madeFor: "2026-12-25" }] };
    expect(duePrep([made], "2026-12-20")).toEqual([]);
    expect(duePrep([made], "2027-12-18")).toHaveLength(1);
    expect(duePrep([ev("Gone", "2026-12-01", { prep: [gift] })], "2026-12-18")).toEqual([]);
  });

  it("doesn't come again when the event moves by a few days", () => {
    expect(isMade({ ...gift, madeFor: "2026-12-25" }, "2027-01-03")).toBe(true);
    expect(isMade({ ...gift, madeFor: "2026-12-25" }, "2027-12-25")).toBe(false);
    expect(prepDay(gift, "2027-01-03")).toBe("2026-12-27");
  });

  it("offers steps that suit the event, without the ones it has", () => {
    expect(prepIdeas("Mom's birthday", "", []).map((i) => i.text)).toContain("Buy a gift");
    expect(prepIdeas("Mom", "🎂", ["buy a gift "]).map((i) => i.text)).not.toContain("Buy a gift");
    expect(prepIdeas("Goa", "✈️", []).map((i) => i.text)).toContain("Pack");
    expect(prepIdeas("Dentist", "", [])).toEqual([{ text: "Get things ready", before: 1 }]);
  });
});
