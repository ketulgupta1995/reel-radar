// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { LEFTOVER_HIDDEN_KEY, bedtimeDay, checkInLeft, checkInOpen, dayLine, dayMarks, dayProgress, gapSlots, gapStart, groupMarks, hhmm, hideLeftover, laneMarks, leftFromEarlier, leftoverHidden, stackMarks, timelineFrom, todayCard, type LineItem, withOffers } from "./plannerToday";
import type { Todo } from "./todos";

const t = (id: string, extra: Partial<Todo> = {}): Todo => ({ id, text: id, completed: false, createdAt: "2026-11-08T00:00:00.000Z", ...extra });

describe("todayCard", () => {
  const day = [
    t("gym", { start: 420, duration: 45, completed: true }),
    t("report", { start: 570, duration: 90 }),
    t("call", { start: 720, duration: 15 }),
    t("dentist"),
    t("photos"),
    t("bills"),
    t("plants"),
  ];

  it("shows nothing for an empty day, and all done when everything is", () => {
    expect(todayCard([], 600)).toBeNull();
    expect(todayCard([t("a", { completed: true }), t("b", { completed: true })], 600)).toEqual({ kind: "done", count: 2 });
  });

  it("shows the block under way, with when it ends", () => {
    expect(todayCard(day, 580)).toMatchObject({ kind: "block", end: 660, todo: { id: "report" } });
    expect(todayCard([t("x", { start: 600 })], 600)).toMatchObject({ kind: "block", end: 660 }); // the default hour
  });

  it("between blocks, shows the next one and up to three unscheduled tasks", () => {
    const card = todayCard(day, 675);
    expect(card).toMatchObject({ kind: "free", next: { id: "call" } });
    expect(card?.kind === "free" && card.anytime.map((x) => x.id)).toEqual(["dentist", "photos", "bills"]);
  });

  it("skips a finished block, and a day with no blocks is free time", () => {
    expect(todayCard([t("a", { start: 600, completed: true }), t("b", { start: 700 }), t("c", { start: 900 })], 610)).toMatchObject({ kind: "free", next: { id: "b" } });
    expect(todayCard([t("a"), t("b")], 600)).toMatchObject({ kind: "free", next: null, anytime: [{ id: "a" }, { id: "b" }] });
  });

  it("after the last block, asks to wrap up the day", () => {
    expect(todayCard(day, 1350)).toEqual({ kind: "wrap", open: 6 });
  });
});

describe("dayProgress", () => {
  it("counts tasks and scheduled minutes", () => {
    expect(dayProgress([t("a", { start: 60, duration: 45, completed: true }), t("b", { start: 200 }), t("c", { completed: true }), t("d")])).toEqual({
      done: 2,
      total: 4,
      doneMinutes: 45,
      plannedMinutes: 105,
    });
    expect(dayProgress([])).toEqual({ done: 0, total: 0, doneMinutes: 0, plannedMinutes: 0 });
  });
});

describe("dayMarks", () => {
  const D = "2026-11-08";
  const ms = (h: number, m: number, day = 8) => new Date(2026, 10, day, h, m).getTime();
  it("marks wake, sleep, water by the quarter hour, and what was ticked that day", () => {
    const marks = dayMarks(
      { wake: "06:40", sleep: "23:10", drinks: [{ at: 482, ml: 250 }, { at: 488, ml: 250 }, { at: 600, ml: 500 }] },
      [
        t("Gym", { completed: true, doneAt: ms(7, 50), subtasks: [{ id: "s", text: "Stretch", done: true, doneAt: ms(7, 20) }, { id: "u", text: "Run", done: false }] }),
        t("Old", { completed: true, doneAt: ms(9, 0, 7) }), // ticked the day before
        t("Open"),
      ],
      D
    );
    expect(marks.map((m) => [m.key, m.at, m.text])).toEqual([
      ["wake", 400, "Woke 6:40 AM"],
      ["sleep", 1390, "Sleep 11:10 PM"],
      ["water-480", 480, "250 ml · 8 AM"],
      ["water-495", 495, "250 ml · 8:15 AM"],
      ["water-600", 600, "500 ml · 10 AM"],
      ["done-Gym", 470, "Gym"],
      ["done-Gym-s", 440, "Stretch"],
    ]);
    expect(marks.find((m) => m.key === "done-Gym")).toMatchObject({ time: "7:50 AM", tone: "emerald", title: "Gym · done 7:50 AM" });
    expect(dayMarks({}, [], D)).toEqual([]);
  });

  it("puts a bedtime after midnight at the end of the day, not the start", () => {
    expect(dayMarks({ sleep: "00:30" }, [], D)).toEqual([{ key: "sleep", at: 1425, text: "Sleep 12:30 AM (after midnight)", tone: "violet", clock: 30 }]);
  });
});

describe("the Done lane", () => {
  const D = "2026-11-08";
  const at = (h: number, m: number, sec = 0) => new Date(2026, 10, 8, h, m, sec).getTime();
  const done = (id: string, doneAt: number, extra: Partial<Todo> = {}) => t(id, { completed: true, doneAt, ...extra });

  it("leaves a ticked task out when it has its own block, but keeps its checklist items", () => {
    const todos = [done("Gym", at(7, 30), { start: 420 }), done("Call", at(9, 0)), t("Plan", { start: 600, subtasks: [{ id: "s", text: "Draft", done: true, doneAt: at(10, 5) }] })];
    expect(dayMarks({}, todos, D, { lane: true }).map((m) => m.key)).toEqual(["done-Call", "done-Plan-s"]);
    expect(dayMarks({}, todos, D).map((m) => m.key)).toContain("done-Gym");
  });

  it("puts a mark at the time the unscheduled task was ticked, with a short time", () => {
    const [m] = groupMarks(dayMarks({}, [done("Reply to Ana", at(10, 12))], D, { lane: true }));
    expect(m).toMatchObject({ icon: "check", time: "10:12", at: 612, count: 1, text: "Reply to Ana" });
  });

  it("merges ticks within two minutes of the one before, with a count, the first time and how close they were", () => {
    const marks = groupMarks(dayMarks({}, [done("A", at(10, 12, 0)), done("B", at(10, 12, 20)), done("C", at(10, 12, 40)), done("D", at(10, 15, 0))], D, { lane: true }));
    expect(marks).toHaveLength(2);
    expect(marks[0]).toMatchObject({ icon: "check", time: "10:12", count: 3, title: "Ticked 10:12 · within 40 s", items: [{ text: "A", time: "10:12" }, { text: "B", time: "10:12" }, { text: "C", time: "10:12" }] });
    expect(marks[1]).toMatchObject({ icon: "check", time: "10:15", count: 1 });
  });

  it("orders ticks in the same minute by the second they happened, not by name", () => {
    const [m] = groupMarks(dayMarks({}, [done("Zed", at(10, 12, 0)), done("Amy", at(10, 12, 30))], D, { lane: true }));
    expect(m.items.map((i) => i.text)).toEqual(["Zed", "Amy"]);
    expect(m.title).toBe("Ticked 10:12 · within 30 s");
  });

  it("chains ticks: each one counts against the one before it, and a long run reads in minutes", () => {
    const todos = [done("A", at(9, 0)), done("B", at(9, 1, 50)), done("C", at(9, 3, 40)), done("D", at(9, 5, 30))];
    const [m] = groupMarks(dayMarks({}, todos, D, { lane: true }));
    expect(m.count).toBe(4);
    expect(m.title).toBe("Ticked 09:00 · within 6 min");
    // Exactly the same instant still reads as at least a second.
    expect(groupMarks(dayMarks({}, [done("A", at(9, 0)), done("B", at(9, 0))], D, { lane: true }))[0].title).toBe("Ticked 09:00 · within 1 s");
  });

  it("doesn't merge wake, sleep or water, and shows a bedtime after midnight at its real time", () => {
    const marks = groupMarks(dayMarks({ wake: "07:10", sleep: "00:30", drinks: [{ at: 660, ml: 250 }] }, [], D, { lane: true }));
    expect(marks.map((m) => [m.icon, m.time, m.at])).toEqual([["sun", "07:10", 430], ["drop", "11:00", 660], ["moon", "00:30", 1425]]);
  });

  it("pushes a mark down when it would sit closer than one mark's height, and keeps its real time", () => {
    const todos = [done("A", at(10, 0)), done("B", at(10, 10)), done("C", at(10, 20))];
    const marks = laneMarks({}, todos, D, 24);
    expect(marks.map((m) => m.y)).toEqual([600, 624, 648]);
    expect(marks.map((m) => m.time)).toEqual(["10:00", "10:10", "10:20"]);
    expect(marks.map((m) => m.at)).toEqual([600, 610, 620]);
  });

  it("leaves marks that are far enough apart where they are", () => {
    const marks = stackMarks(groupMarks(dayMarks({ wake: "07:00" }, [done("A", at(12, 0))], D, { lane: true })), 24);
    expect(marks.map((m) => m.y)).toEqual([420, 720]);
  });

  it("keeps a mark from before a timeline's start at its top, still apart from the next", () => {
    const marks = stackMarks(groupMarks(dayMarks({ wake: "07:00" }, [done("A", at(5, 30)), done("B", at(5, 40))], D, { lane: true })), 24, 400);
    expect(marks.map((m) => m.y)).toEqual([400, 424, 448]);
    expect(marks.find((m) => m.key === "wake")!.time).toBe("07:00");
  });

  it("formats a short time", () => {
    expect(hhmm(5)).toBe("00:05");
    expect(hhmm(1425)).toBe("23:45");
  });
});

describe("leftFromEarlier", () => {
  const T = "2026-11-08";
  const old = (id: string, date: string) => ({ date, todo: t(id) });

  it("on today lists the overdue tasks as given, titled from yesterday when they all are", () => {
    const r = leftFromEarlier(T, T, [old("a", "2026-11-07"), old("b", "2026-11-07")], []);
    expect(r.title).toBe("2 left from yesterday");
    expect(r.items.map((i) => i.todo.id)).toEqual(["a", "b"]);
  });

  it("on today is from earlier when any task is older than yesterday, and keeps the order it was given", () => {
    const r = leftFromEarlier(T, T, [old("a", "2026-11-07"), old("b", "2026-11-03")], []);
    expect(r.title).toBe("2 left from earlier");
    expect(r.items.map((i) => i.todo.id)).toEqual(["a", "b"]);
  });

  it("on another day lists the day before's unfinished tasks, titled by its weekday", () => {
    const r = leftFromEarlier("2026-11-10", T, [old("x", "2026-11-01")], [t("a"), t("b"), t("c")]);
    expect(r.title).toBe("3 left from Monday");
    expect(r.items).toEqual([{ date: "2026-11-09", todo: t("a") }, { date: "2026-11-09", todo: t("b") }, { date: "2026-11-09", todo: t("c") }]);
  });

  it("is empty when nothing is left", () => {
    expect(leftFromEarlier(T, T, [], []).items).toEqual([]);
    expect(leftFromEarlier("2026-11-09", T, [], []).items).toEqual([]);
  });
});

describe("hiding the leftover card", () => {
  it("hides it for today with the tasks it held, until a new one lands in it or the day changes", () => {
    expect(leftoverHidden("2026-11-08", ["a"])).toBe(false);
    hideLeftover("2026-11-08", ["a", "b"]);
    expect(JSON.parse(localStorage.getItem(LEFTOVER_HIDDEN_KEY)!)).toEqual({ date: "2026-11-08", ids: ["a", "b"] });
    expect(leftoverHidden("2026-11-08", ["a", "b"])).toBe(true);
    expect(leftoverHidden("2026-11-08", ["b"])).toBe(true); // fewer is still hidden
    expect(leftoverHidden("2026-11-08", ["a", "b", "c"])).toBe(false); // a new task lands
    expect(leftoverHidden("2026-11-09", ["a"])).toBe(false); // next day
  });

  it("survives bad stored data and a browser that refuses storage", () => {
    localStorage.setItem(LEFTOVER_HIDDEN_KEY, "{oops");
    expect(leftoverHidden("2026-11-08", ["a"])).toBe(false);
    localStorage.setItem(LEFTOVER_HIDDEN_KEY, JSON.stringify({ date: "2026-11-08" }));
    expect(leftoverHidden("2026-11-08", ["a"])).toBe(false);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(() => hideLeftover("2026-11-08", ["a"])).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe("timelineFrom", () => {
  it("is 06:00 with neither a wake time nor a block", () => {
    expect(timelineFrom(undefined, [])).toBe(360);
    expect(timelineFrom(undefined, [t("a")])).toBe(360); // no block with a time
  });

  it("starts at the hour of the earlier of the wake time and the first block", () => {
    expect(timelineFrom("07:10", [])).toBe(420);
    expect(timelineFrom(undefined, [t("a", { start: 585 }), t("b", { start: 840 })])).toBe(540);
    expect(timelineFrom("07:10", [t("a", { start: 585 })])).toBe(420);
    expect(timelineFrom("10:00", [t("a", { start: 585 })])).toBe(540);
  });

  it("ignores a wake time that isn't a time", () => {
    expect(timelineFrom("soon", [])).toBe(360);
  });
});

describe("dayLine", () => {
  const D = "2026-11-08";
  const tick = (h: number, m = 0) => new Date(2026, 10, 8, h, m).getTime();
  const show = (items: LineItem[]) =>
    items.map((i) => (i.kind === "gap" ? `gap ${i.from}-${i.to}${i.first ? " first" : ""}` : i.kind === "now" ? `now ${i.at} ${i.todo?.id ?? "-"}` : i.kind === "event" ? `event ${i.title}` : `${i.kind} ${i.key}`));

  it("runs from what's done, through the block under way, to what's next with the free time between", () => {
    const day = [t("Dentist", { start: 900, duration: 45 }), t("Loose"), t("Report", { start: 630, duration: 90 }), t("Mail", { completed: true, doneAt: tick(9, 50) }), t("Walk", { start: 480, completed: true, doneAt: tick(8, 34) }), t("Missed", { start: 540, duration: 30 })];
    expect(show(dayLine(day, { date: D, now: 680 }))).toEqual(["done Walk", "block Missed", "done Mail", "now 680 Report", "gap 720-900", "block Dentist", "gap 945-1440"]);
  });

  it("puts habits among what's done, at their time", () => {
    const day = [t("Mail", { completed: true, doneAt: tick(9, 50) }), t("Walk", { completed: true, doneAt: tick(8, 34) })];
    const habits = [{ id: "bath", label: "Bath", at: 545 }];
    expect(show(dayLine(day, { date: D, now: 1400, habits }))).toEqual(["done Walk", "habit habit-bath", "done Mail", "now 1400 -"]);
    const marks = laneMarks({}, day, D, 1, 0, [...habits, { id: "read", label: "Read", at: 591, note: "20 min" }]);
    expect(marks.map((m) => `${m.icon} ${m.time}`)).toEqual(["check 08:34", "check 09:05", "check 09:50"]);
    expect(marks[2].items.map((i) => i.text)).toEqual(["Mail", "Read · 20 min"]);
  });

  it("joins drinks with nothing else between them", () => {
    const day = [t("Mail", { completed: true, doneAt: tick(9, 50) })];
    const drinks = [{ at: 480, ml: 250 }, { at: 540, ml: 250 }, { at: 600, ml: 500 }];
    const water = (items: LineItem[]) => items.filter((i) => i.kind === "water");
    const items = dayLine(day, { date: D, now: 1400, drinks });
    expect(items.map((i) => i.kind)).toEqual(["water", "done", "water", "now"]);
    expect(water(items)).toEqual([
      { kind: "water", key: "water-0", at: 480, until: 540, ml: 500, drinks: 2 },
      { kind: "water", key: "water-2", at: 600, until: 600, ml: 500, drinks: 1 },
    ]);
    expect(water(dayLine([], { date: D, now: null, past: true, drinks }))).toMatchObject([{ ml: 1000, drinks: 3, until: 600 }]);
  });

  it("starts with the free time until the first block when nothing is under way", () => {
    expect(show(dayLine([t("Walk", { start: 480, duration: 30 }), t("Mail", { start: 520, duration: 30 })], { date: D, now: 410 }))).toEqual(["now 410 -", "gap 410-480 first", "block Walk", "block Mail", "gap 550-1440"]);
    expect(show(dayLine([], { date: D, now: 1400 }))).toEqual(["now 1400 -"]); // too late for a gap
  });

  it("gives the focused task the place at now and keeps the block under way in the line", () => {
    const day = [t("Report", { start: 630, duration: 90 }), t("Loose"), t("Later", { start: 800 })];
    expect(show(dayLine(day, { date: D, now: 680, focusId: "Loose" })).slice(0, 2)).toEqual(["now 680 Loose", "block Report"]);
    expect(show(dayLine(day, { date: D, now: 680, focusId: "Later" }))).not.toContain("block Later");
  });

  it("keeps a second block that runs at the same time, and counts calendar events as busy", () => {
    const day = [t("A", { start: 600, duration: 120 }), t("B", { start: 660, duration: 60 })];
    expect(show(dayLine(day, { date: D, now: 680, events: [{ title: "Call", start: 720, end: 780 }] }))).toEqual(["now 680 A", "block B", "event Call", "gap 780-1440"]);
  });

  it("has no time now on other days, no free time on past ones, and none while filtered", () => {
    const day = [t("A", { start: 600 }), t("B", { start: 900 }), t("Old", { completed: true }), t("Late", { completed: true, start: 700, doneAt: new Date(2026, 10, 12, 9, 0).getTime() })];
    expect(show(dayLine(day, { date: D, now: null }))).toEqual(["done Old", "block A", "gap 660-900", "done Late", "block B", "gap 960-1440"]);
    expect(show(dayLine(day, { date: D, now: null, past: true }))).toEqual(["done Old", "block A", "done Late", "block B"]);
    expect(show(dayLine(day, { date: D, now: 610, gaps: false }))).toEqual(["done Old", "done Late", "now 610 A", "block B"]);
  });

  it("puts goals' offers into the free time they're in", () => {
    const offer = (id: string, start: number | null, minutes = 30) => ({ goal: { id, name: id, createdAt: 1 }, work: { id: "w", text: id, minutes, times: 1 }, minutes, why: "", start });
    const day = [t("Dentist", { start: 900, duration: 45 })];
    const kinds = (items: LineItem[]) => items.map((i) => (i.kind === "gap" ? `gap ${i.from}-${i.to}${i.first ? " first" : ""}` : i.kind === "goal" ? `goal ${i.offer.goal.id} ${i.at}` : i.kind));
    const items = dayLine(day, { date: D, now: 680 });
    expect(kinds(withOffers(items, [offer("a", 690), offer("b", 945), offer("none", null)]))).toEqual(["now", "goal a 690", "gap 720-900", "block", "goal b 945", "gap 975-1440"]);
    expect(kinds(withOffers(items, [offer("a", 780)]))).toEqual(["now", "gap 680-780 first", "goal a 780", "gap 810-900", "block", "gap 945-1440"]);
    // Late, or between two blocks, there is no gap in the line: it goes by its time.
    expect(kinds(withOffers(dayLine([], { date: D, now: 1390 }), [offer("a", 1395)]))).toEqual(["now", "goal a 1395"]);
    const tight = dayLine([t("A", { start: 700 }), t("B", { start: 770 })], { date: D, now: 690 });
    expect(kinds(withOffers(tight, [offer("a", 760, 10)]))).toEqual(["now", "block", "goal a 760", "block", "gap 830-1440"]);
  });

  it("offers times in a gap: the next quarter hour, then half hours, or hours in a long one", () => {
    expect(gapStart(727, 780)).toBe(735);
    expect(gapStart(727, 734)).toBe(727);
    expect(gapSlots(720, 780)).toEqual([720, 750]);
    expect(gapSlots(727, 1000)).toEqual([735, 780, 840, 900, 960]);
  });
});

describe("the check-in's rules", () => {
  const [D, B] = ["2026-11-08", "2026-11-07"];

  it("asks for last night's bedtime by day and tonight's from 6 PM", () => {
    expect(bedtimeDay({}, D, D, 410)).toBe(B);
    expect(bedtimeDay({}, D, D, 18 * 60)).toBe(D);
    expect(bedtimeDay({ [D]: { sleep: "00:30" } }, D, D, 410)).toBe(D); // went to bed after midnight, logged on today
    expect(bedtimeDay({ [D]: { sleep: "23:10" } }, D, D, 410)).toBe(B);
    expect(bedtimeDay({}, B, D, 410)).toBe(B); // another day has its own
  });

  it("counts what's missing: woke up, last night's bedtime, weight", () => {
    expect(checkInLeft({}, D)).toBe(3);
    expect(checkInLeft({ [D]: { sleep: "23:10" } }, D)).toBe(3); // that's tonight's
    expect(checkInLeft({ [D]: { sleep: "00:30", wake: "07:00" } }, D)).toBe(1);
    expect(checkInLeft({ [B]: { sleep: "23:10" }, [D]: { wake: "07:00", weight: 70 } }, D)).toBe(0);
  });

  it("stands open until the first block starts, or noon without blocks", () => {
    expect(checkInOpen(3, [t("a", { start: 480 })], 410)).toBe(true);
    expect(checkInOpen(3, [t("a", { start: 480 })], 480)).toBe(false);
    expect(checkInOpen(3, [t("a")], 700)).toBe(true);
    expect(checkInOpen(1, [], 720)).toBe(false);
    expect(checkInOpen(0, [], 410)).toBe(false);
  });
});
