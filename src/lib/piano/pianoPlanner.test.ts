// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requests, routeFetch } from "@/test/pages";
import { deleteSession, onSessionChange, saveSession } from "./pianoData";
import { linkPianoHabit, pianoHabit, queuePianoDay, sendPianoDay, unlinkPianoHabit } from "./pianoPlanner";
import { activeLogItems, linkLogItem, unlinkLogItem } from "@/lib/todos/plannerSettings";
import { loadDayLog, setLogTick } from "@/lib/todos/todos";

const PIANO = "piano-habit";
const at = (m: number, d: number, h = 12) => new Date(2026, m - 1, d, h).getTime();
const manual = (id: string, startedAt: number, minutes: number) => ({ id, kind: "manual" as const, startedAt, durationMs: minutes * 60_000, note: "", updatedAt: startedAt });
const habits = (...items: object[]) =>
  localStorage.setItem("reel-radar-planner-settings", JSON.stringify({ tags: [], templates: [], goals: [], logItems: items.map((value) => ({ value, updatedAt: 1 })) }));
const pianoTick = { id: PIANO, label: "Piano", kind: "tick", order: 9, target: { kind: "week", n: 7 } };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 20, 18), toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(() => vi.useRealTimers());

describe("linkLogItem", () => {
  it("turns a habit into minutes with a daily target, one source at a time, and unlinks", () => {
    habits(pianoTick, { id: "yoga", label: "Yoga", kind: "tick", order: 7 });
    expect(linkLogItem(PIANO, "piano", 10)).toBeNull();
    expect(activeLogItems().find((i) => i.id === PIANO)).toMatchObject({ kind: "number", unit: "min", target: { kind: "daily", n: 10 }, from: "piano" });
    expect(linkLogItem("yoga", "piano", 15)).toBeNull();
    expect(activeLogItems().find((i) => i.id === PIANO)?.from).toBeUndefined(); // only one habit per source
    expect(activeLogItems().find((i) => i.id === "yoga")?.from).toBe("piano");
    unlinkLogItem("yoga");
    expect(activeLogItems().find((i) => i.id === "yoga")).toMatchObject({ kind: "number", unit: "min" });
    expect(activeLogItems().some((i) => i.from)).toBe(false);
    unlinkLogItem("yoga"); // not linked: nothing to do
  });

  it("refuses a missing habit, water and a bad number", () => {
    habits(pianoTick);
    expect(linkLogItem("nope", "piano", 10)).toMatch(/gone/);
    expect(linkLogItem("water", "piano", 10)).toMatch(/gone/);
    expect(linkLogItem(PIANO, "piano", 0)).toMatch(/whole number/);
    expect(linkLogItem(PIANO, "piano", 2000)).toMatch(/whole number/);
  });
});

describe("Piano in the Planner", () => {
  it("links a habit and fills in every past day Piano has minutes for, pulling first", async () => {
    const fetch = routeFetch();
    habits(pianoTick);
    setLogTick("2026-12-13", PIANO, true);
    saveSession(manual("a", at(12, 2), 10));
    saveSession(manual("b", at(12, 13, 9), 20));
    saveSession(manual("c", at(12, 13, 19), 9));
    saveSession(manual("d", at(11, 28), 15));
    expect(await linkPianoHabit(PIANO, 10)).toBeNull();
    expect(pianoHabit()?.id).toBe(PIANO);
    expect(loadDayLog("2026-12-02").counts?.[PIANO]).toBe(10);
    expect(loadDayLog("2026-12-13").counts?.[PIANO]).toBe(29);
    expect(loadDayLog("2026-11-28").counts?.[PIANO]).toBe(15);
    const keys = requests(fetch, "/api/sync").filter(({ init }) => !init?.method).map(({ url }) => url.searchParams.get("keys") ?? "");
    expect(keys.some((k) => k.includes("planner-log") && k.includes("planner-settings"))).toBe(true);
    expect(keys.some((k) => k.includes("piano-2026-11"))).toBe(true);
  });

  it("can't link while offline, or a habit that's gone", async () => {
    habits(pianoTick);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    expect(await linkPianoHabit(PIANO, 10)).toMatch(/Couldn't reach the Planner/);
    expect(await unlinkPianoHabit()).toMatch(/Couldn't reach the Planner/);
    routeFetch();
    expect(await linkPianoHabit("nope", 10)).toMatch(/gone/);
    expect(pianoHabit()).toBeNull();
  });

  it("sends a day's total when linked, clears it when the practice is deleted, and nothing when unlinked or offline", async () => {
    routeFetch();
    habits(pianoTick);
    saveSession(manual("a", at(12, 20, 9), 12));
    await sendPianoDay("2026-12-20");
    expect(loadDayLog("2026-12-20").counts).toBeUndefined(); // not linked

    expect(await linkPianoHabit(PIANO, 10)).toBeNull();
    saveSession(manual("b", at(12, 20, 10), 5));
    await sendPianoDay("2026-12-20");
    expect(loadDayLog("2026-12-20").counts?.[PIANO]).toBe(17);

    vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
    saveSession(manual("c", at(12, 20, 11), 3));
    await sendPianoDay("2026-12-20");
    expect(loadDayLog("2026-12-20").counts?.[PIANO]).toBe(17); // offline: left alone

    routeFetch();
    deleteSession(manual("a", at(12, 20, 9), 12));
    deleteSession(manual("b", at(12, 20, 10), 5));
    deleteSession(manual("c", at(12, 20, 11), 3));
    await sendPianoDay("2026-12-20");
    expect(loadDayLog("2026-12-20").counts?.[PIANO]).toBeUndefined();

    expect(await unlinkPianoHabit()).toBeNull();
    expect(pianoHabit()).toBeNull();
    expect(await unlinkPianoHabit()).toBeNull(); // nothing linked
  });

  it("sends once per burst of saves, through onSessionChange", async () => {
    routeFetch();
    habits({ ...pianoTick, kind: "number", unit: "min", from: "piano" });
    const stop = onSessionChange(queuePianoDay);
    saveSession(manual("a", at(12, 20, 9), 4));
    saveSession(manual("b", at(12, 20, 10), 6));
    expect(loadDayLog("2026-12-20").counts).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1600);
    await vi.waitFor(() => expect(loadDayLog("2026-12-20").counts?.[PIANO]).toBe(10));
    stop();
    saveSession(manual("c", at(12, 20, 11), 6));
    await vi.advanceTimersByTimeAsync(1600);
    expect(loadDayLog("2026-12-20").counts?.[PIANO]).toBe(10); // no longer listening
  });
});
