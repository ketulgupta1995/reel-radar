import { describe, expect, it } from "vitest";
import { calendarLinkOk, eventsOn, parseIcs } from "./calendarIcs";

// A feed with the given VEVENT bodies (lines joined by CRLF).
const feed = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e.split("\n"), "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const at = (iso: string) => Date.parse(iso);
const IST = "Asia/Kolkata";

describe("parseIcs and eventsOn", () => {
  it("reads a UTC event and shows it on the viewer's day", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Standup\nDTSTART:20261210T033000Z\nDTEND:20261210T040000Z"));
    expect(eventsOn(raws, "2026-12-10", IST)).toEqual([{ title: "Standup", allDay: false, start: at("2026-12-10T03:30:00Z"), end: at("2026-12-10T04:00:00Z"), id: `a|${at("2026-12-10T03:30:00Z")}` }]);
    expect(eventsOn(raws, "2026-12-11", IST)).toEqual([]);
  });

  it("reads a zoned time with TZID, in that zone", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Gym\nDTSTART;TZID=Asia/Kolkata:20261210T090000\nDTEND;TZID=Asia/Kolkata:20261210T100000"));
    const [e] = eventsOn(raws, "2026-12-10", IST);
    expect(e).toMatchObject({ title: "Gym", allDay: false, start: at("2026-12-10T03:30:00Z"), end: at("2026-12-10T04:30:00Z") });
  });

  it("keeps the same wall-clock time across a daylight-saving change", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Call\nDTSTART;TZID=America/New_York:20260309T090000\nDTEND;TZID=America/New_York:20260309T093000"));
    const [e] = eventsOn(raws, "2026-03-09", "America/New_York");
    expect(e).toMatchObject({ start: at("2026-03-09T13:00:00Z") }); // EDT: 09:00 is 13:00 UTC
    const before = parseIcs(feed("UID:b\nSUMMARY:Call\nDTSTART;TZID=America/New_York:20260307T090000\nDTEND;TZID=America/New_York:20260307T093000"));
    expect(eventsOn(before, "2026-03-07", "America/New_York")[0]).toMatchObject({ start: at("2026-03-07T14:00:00Z") }); // EST
  });

  it("uses one hour when there is no end, and the DURATION when given", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Short\nDTSTART:20261210T030000Z", "UID:b\nSUMMARY:Long\nDTSTART:20261210T030000Z\nDURATION:PT1H30M"));
    const [short, long] = eventsOn(raws, "2026-12-10", "UTC");
    expect(short).toMatchObject({ end: at("2026-12-10T04:00:00Z") });
    expect(long).toMatchObject({ end: at("2026-12-10T04:30:00Z") });
  });

  it("lists all-day events on each day they cover, before timed ones", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Trip\nDTSTART;VALUE=DATE:20261209\nDTEND;VALUE=DATE:20261212", "UID:b\nSUMMARY:Call\nDTSTART:20261210T030000Z\nDTEND:20261210T040000Z"));
    expect(eventsOn(raws, "2026-12-10", IST).map((e) => (e.allDay ? "all day " : "") + e.title)).toEqual(["all day Trip", "Call"]);
    expect(eventsOn(raws, "2026-12-12", IST)).toEqual([]);
  });

  it("shows an event that starts the evening before and runs into the day", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Overnight\nDTSTART:20261209T160000Z\nDTEND:20261210T040000Z"));
    expect(eventsOn(raws, "2026-12-10", IST)).toHaveLength(1);
  });

  it("leaves out cancelled events and gives untitled ones a name", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Gone\nSTATUS:CANCELLED\nDTSTART:20261210T030000Z", "UID:b\nDTSTART:20261210T050000Z"));
    expect(eventsOn(raws, "2026-12-10", IST).map((e) => e.title)).toEqual(["(no title)"]);
  });

  it("unfolds long lines and unescapes the title", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Team\\, planning\n  and review\nDTSTART:20261210T030000Z"));
    expect(eventsOn(raws, "2026-12-10", IST)[0]).toMatchObject({ title: "Team, planning and review" });
  });

  it("repeats daily with COUNT, and skips EXDATE days", () => {
    const series = "UID:a\nSUMMARY:Pill\nDTSTART;TZID=Asia/Kolkata:20261208T090000\nDTEND;TZID=Asia/Kolkata:20261208T091500\nRRULE:FREQ=DAILY;COUNT=3";
    expect(eventsOn(parseIcs(feed(series)), "2026-12-10", IST)).toHaveLength(1);
    expect(eventsOn(parseIcs(feed(series)), "2026-12-11", IST)).toHaveLength(0);
    const skipped = parseIcs(feed(series + "\nEXDATE;TZID=Asia/Kolkata:20261210T090000"));
    expect(eventsOn(skipped, "2026-12-10", IST)).toHaveLength(0);
    expect(eventsOn(skipped, "2026-12-09", IST)).toHaveLength(1);
  });

  it("stops a repeat at UNTIL", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Run\nDTSTART:20261208T030000Z\nDTEND:20261208T040000Z\nRRULE:FREQ=DAILY;UNTIL=20261209T000000Z"));
    expect(eventsOn(raws, "2026-12-09", "UTC")).toHaveLength(0);
    expect(eventsOn(raws, "2026-12-08", "UTC")).toHaveLength(1);
  });

  it("repeats weekly on the BYDAY days and every other week with INTERVAL", () => {
    // 2026-12-10 is a Thursday.
    const thursdays = parseIcs(feed("UID:a\nSUMMARY:Choir\nDTSTART:20261203T030000Z\nDTEND:20261203T040000Z\nRRULE:FREQ=WEEKLY;BYDAY=TH"));
    expect(eventsOn(thursdays, "2026-12-10", "UTC")).toHaveLength(1);
    expect(eventsOn(thursdays, "2026-12-11", "UTC")).toHaveLength(0);
    const alternate = parseIcs(feed("UID:b\nSUMMARY:Club\nDTSTART:20261203T030000Z\nDTEND:20261203T040000Z\nRRULE:FREQ=WEEKLY;INTERVAL=2"));
    expect(eventsOn(alternate, "2026-12-10", "UTC")).toHaveLength(0); // the week after
    expect(eventsOn(alternate, "2026-12-17", "UTC")).toHaveLength(1);
  });

  it("repeats monthly and yearly on the same date", () => {
    const monthly = parseIcs(feed("UID:a\nSUMMARY:Rent\nDTSTART:20261110T030000Z\nDTEND:20261110T040000Z\nRRULE:FREQ=MONTHLY"));
    expect(eventsOn(monthly, "2026-12-10", "UTC")).toHaveLength(1);
    expect(eventsOn(monthly, "2026-12-11", "UTC")).toHaveLength(0);
    const yearly = parseIcs(feed("UID:b\nSUMMARY:Birthday\nDTSTART;VALUE=DATE:20011210\nRRULE:FREQ=YEARLY"));
    expect(eventsOn(yearly, "2026-12-10", "UTC")).toEqual([{ title: "Birthday", allDay: true }]);
    expect(eventsOn(yearly, "2026-12-10", "UTC")).toHaveLength(1);
  });

  it("repeats monthly on the nth or last weekday (BYDAY=2TU, -1FR)", () => {
    // 2026-12-08 is the second Tuesday of December; 2026-12-25 the last Friday.
    const second = parseIcs(feed("UID:a\nSUMMARY:Club\nDTSTART:20261110T030000Z\nDTEND:20261110T040000Z\nRRULE:FREQ=MONTHLY;BYDAY=2TU"));
    expect(eventsOn(second, "2026-12-08", "UTC")).toHaveLength(1);
    expect(eventsOn(second, "2026-12-10", "UTC")).toHaveLength(0); // not the same date as the first
    expect(eventsOn(second, "2026-12-15", "UTC")).toHaveLength(0);
    const last = parseIcs(feed("UID:b\nSUMMARY:Review\nDTSTART:20261127T030000Z\nDTEND:20261127T040000Z\nRRULE:FREQ=MONTHLY;BYDAY=-1FR"));
    expect(eventsOn(last, "2026-12-25", "UTC")).toHaveLength(1);
    expect(eventsOn(last, "2026-12-18", "UTC")).toHaveLength(0);
  });

  it("counts every-other-week repeats from the week start WKST gives", () => {
    // From Sunday 2026-12-06. Weeks starting Sunday: the 6th and 7th share a week, the 13th and 14th are skipped.
    const raws = parseIcs(feed("UID:a\nSUMMARY:Swim\nDTSTART:20261206T030000Z\nDTEND:20261206T040000Z\nRRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=SU"));
    expect(eventsOn(raws, "2026-12-07", "UTC")).toHaveLength(1);
    expect(eventsOn(raws, "2026-12-14", "UTC")).toHaveLength(0);
    expect(eventsOn(raws, "2026-12-20", "UTC")).toHaveLength(1);
  });

  it("reads a repeat rule it doesn't know as one event", () => {
    for (const rule of ["FREQ=DAILY;BYDAY=MO", "FREQ=WEEKLY;BYDAY=2MO", "FREQ=WEEKLY;BYDAY=XX"]) {
      const odd = parseIcs(feed(`UID:b\nSUMMARY:Odd\nDTSTART:20261207T030000Z\nDTEND:20261207T040000Z\nRRULE:${rule}`));
      expect(eventsOn(odd, "2026-12-14", "UTC")).toHaveLength(0);
    }
    const raws = parseIcs(feed("UID:a\nSUMMARY:Odd\nDTSTART:20261201T030000Z\nDTEND:20261201T040000Z\nRRULE:FREQ=MONTHLY;BYMONTHDAY=1,15"));
    expect(eventsOn(raws, "2026-12-01", "UTC")).toHaveLength(1);
    expect(eventsOn(raws, "2026-12-15", "UTC")).toHaveLength(0);
    expect(eventsOn(raws, "2027-01-01", "UTC")).toHaveLength(0);
  });

  it("shows an event from a zone ahead of the viewer's on the viewer's day", () => {
    // 01:00 on the 11th in Tokyo is 16:00 UTC on the 10th.
    const raws = parseIcs(feed("UID:a\nSUMMARY:Sync\nDTSTART;TZID=Asia/Tokyo:20261211T010000\nDTEND;TZID=Asia/Tokyo:20261211T020000"));
    expect(eventsOn(raws, "2026-12-10", "UTC")).toMatchObject([{ start: at("2026-12-10T16:00:00Z") }]);
    const weekly = parseIcs(feed("UID:b\nSUMMARY:Sync\nDTSTART;TZID=Asia/Tokyo:20261204T010000\nDTEND;TZID=Asia/Tokyo:20261204T020000\nRRULE:FREQ=WEEKLY"));
    expect(eventsOn(weekly, "2026-12-10", "UTC")).toMatchObject([{ start: at("2026-12-10T16:00:00Z") }]);
  });

  it("takes the title from the event, not from an alarm inside it", () => {
    const raws = parseIcs(feed("UID:a\nDTSTART:20261210T030000Z\nBEGIN:VALARM\nACTION:EMAIL\nSUMMARY:Alarm notification\nTRIGGER:-PT10M\nEND:VALARM\nSUMMARY:Dentist"));
    expect(eventsOn(raws, "2026-12-10", "UTC")).toMatchObject([{ title: "Dentist" }]);
  });

  it("a moved occurrence leaves its series and shows at its new time", () => {
    const raws = parseIcs(
      feed(
        "UID:a\nSUMMARY:Sync\nDTSTART;TZID=Asia/Kolkata:20261203T090000\nDTEND;TZID=Asia/Kolkata:20261203T093000\nRRULE:FREQ=WEEKLY;BYDAY=TH",
        "UID:a\nSUMMARY:Sync (moved)\nRECURRENCE-ID;TZID=Asia/Kolkata:20261210T090000\nDTSTART;TZID=Asia/Kolkata:20261210T110000\nDTEND;TZID=Asia/Kolkata:20261210T113000",
      ),
    );
    const day = eventsOn(raws, "2026-12-10", IST);
    expect(day).toEqual([{ title: "Sync (moved)", allDay: false, start: at("2026-12-10T05:30:00Z"), end: at("2026-12-10T06:00:00Z"), id: `a|${at("2026-12-10T05:30:00Z")}` }]);
  });

  it("ignores a line without a value and a missing start", () => {
    expect(parseIcs(feed("UID:a\nSUMMARY:No start"))).toEqual([]);
    expect(parseIcs("garbage\nBEGIN:VEVENT\nnot a property\nEND:VEVENT")).toEqual([]);
  });

  it("reads an unknown zone as UTC", () => {
    const raws = parseIcs(feed("UID:a\nSUMMARY:Odd\nDTSTART;TZID=India Standard Time:20261210T033000"));
    expect(eventsOn(raws, "2026-12-10", "UTC")[0]).toMatchObject({ start: at("2026-12-10T03:30:00Z") });
  });
});

describe("calendarLinkOk", () => {
  it("accepts a Google secret iCal address only", () => {
    expect(calendarLinkOk("https://calendar.google.com/calendar/ical/me%40example.com/private-abc123/basic.ics")).toBe(true);
    expect(calendarLinkOk("http://calendar.google.com/calendar/ical/x/private-1/basic.ics")).toBe(false);
    expect(calendarLinkOk("https://example.com/calendar/ical/x/private-1/basic.ics")).toBe(false);
    expect(calendarLinkOk("https://calendar.google.com/calendar/u/0/r")).toBe(false);
    expect(calendarLinkOk("https://user:pw@calendar.google.com/calendar/ical/x/basic.ics")).toBe(false);
    expect(calendarLinkOk("not a url")).toBe(false);
  });
});
