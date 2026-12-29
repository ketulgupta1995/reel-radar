import { describe, expect, it } from "vitest";
import { holidaysIn, holidaysKnown, longWeekends } from "./holidays";

describe("holidays", () => {
  it("has 2027's whole list, and only the fixed days for other years", () => {
    expect(holidaysKnown(2027)).toBe(true);
    expect(holidaysIn(2027)).toHaveLength(17);
    expect(holidaysIn(2027)).toContainEqual({ date: "2027-03-23", name: "Holi" });
    expect(holidaysKnown(2030)).toBe(false);
    expect(holidaysIn(2030).map((h) => h.date)).toEqual(["2030-01-26", "2030-08-15", "2030-10-02", "2030-12-25"]);
  });

  it("finds the breaks next to a weekend, and those one day of leave makes", () => {
    const found = longWeekends(holidaysIn(2027));
    const at = (from: string) => found.filter((b) => b.from === from);
    expect(at("2027-01-23")).toEqual([{ from: "2027-01-23", to: "2027-01-26", days: 4, names: ["Republic Day"], takeOff: "2027-01-25" }]);
    expect(at("2027-03-26")).toEqual([{ from: "2027-03-26", to: "2027-03-28", days: 3, names: ["Good Friday"] }]);
    expect(at("2027-04-15")).toEqual([{ from: "2027-04-15", to: "2027-04-19", days: 5, names: ["Ram Navami", "Mahavir Jayanti"], takeOff: "2027-04-16" }]);
    expect(at("2027-10-29")[0]).toMatchObject({ days: 3, names: ["Diwali"] });
    expect(found.map((b) => b.from)).toEqual([...found.map((b) => b.from)].sort());
    // A holiday in the middle of a week, or on a weekend, makes none.
    expect(longWeekends([{ date: "2027-06-16", name: "Wed" }, { date: "2027-10-02", name: "Sat" }])).toEqual([]);
  });
});
