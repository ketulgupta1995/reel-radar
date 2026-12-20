import { describe, expect, it } from "vitest";
import { listeningStats } from "./listeningStats";

const NOW = new Date(2026, 11, 20, 21, 0); // 20 Dec 2026, evening
const min = (m: number) => m * 60;

describe("listeningStats", () => {
  it("is all zero with nothing listened", () => {
    const s = listeningStats({}, NOW);
    expect(s).toMatchObject({ today: 0, week: 0, total: 0, streak: 0, best: 0 });
    expect(s.days).toHaveLength(14);
    expect(s.days[0].key).toBe("2026-12-07");
    expect(s.days[13].key).toBe("2026-12-20");
  });

  it("adds up today, the last seven days and the total in hours", () => {
    const s = listeningStats({ "2026-12-20": min(30), "2026-12-14": min(15), "2026-12-13": min(45), "2025-01-01": min(90) }, NOW);
    expect(s.today).toBe(30);
    expect(s.week).toBe(45); // the 14th is the 7th day back; the 13th is outside
    expect(s.total).toBe(3);
    expect(s.days.find((d) => d.key === "2026-12-13")?.minutes).toBe(45);
  });

  it("counts a streak of days with at least five minutes, still alive while today hasn't counted yet", () => {
    const by = { "2026-12-17": min(5), "2026-12-18": min(20), "2026-12-19": min(10), "2026-12-20": min(2) };
    expect(listeningStats(by, NOW).streak).toBe(3); // today's 2 minutes don't count yet
    expect(listeningStats({ ...by, "2026-12-20": min(6) }, NOW).streak).toBe(4);
    expect(listeningStats({ "2026-12-18": min(30) }, NOW).streak).toBe(0); // yesterday missed
  });

  it("finds the longest run ever", () => {
    const by = { "2026-01-30": min(9), "2026-01-31": min(9), "2026-02-01": min(9), "2026-02-03": min(9), "2026-12-20": min(9), "2026-03-01": min(1) };
    expect(listeningStats(by, NOW).best).toBe(3); // across a month end
  });
});
