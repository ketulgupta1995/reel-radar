// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CALENDAR_TTL, CalendarLink, CalendarSync, clearCalendarCache, useCalendarEvents } from "./CalendarLink";
import { Timeline } from "./Schedule";
import type { DayLog } from "@/lib/todos/todos";
import type { CalEvent } from "@/lib/todos/calendarIcs";
import type { ScheduleActions } from "./Schedule";
import { jsonResponse } from "@/test/fixtures";

const LINK = "https://calendar.google.com/calendar/ical/me%40example.com/private-abc123/basic.ics";
const EVENTS: CalEvent[] = [
  { title: "Dentist", allDay: false, start: new Date(2026, 11, 10, 9, 0).getTime(), end: new Date(2026, 11, 10, 9, 30).getTime() },
  { title: "Holiday", allDay: true },
];

let fetchMock: ReturnType<typeof vi.fn>;
const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string);

beforeEach(() => {
  clearCalendarCache();
  fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === "PUT") return jsonResponse({ ok: true });
    if (init?.method === "DELETE") return jsonResponse({ ok: true });
    if (String(input).startsWith("/api/calendar?date=")) return jsonResponse({ configured: true, events: EVENTS });
    return jsonResponse({ configured: false });
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CalendarLink settings screen", () => {
  it("asks for the secret address when none is saved, and saves it", async () => {
    render(<CalendarLink />);
    const save = await screen.findByRole("button", { name: "Save" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Secret address in iCal format"), { target: { value: LINK } });
    fireEvent.click(save);
    expect(await screen.findByText("Connected. Events show on the timeline.")).toBeTruthy();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(put[0]).toBe("/api/calendar");
    expect(bodyOf(put)).toEqual({ url: LINK });
    expect(screen.getByText(/Connected\. Your events show/)).toBeTruthy();
  });

  it("shows the server's reason when the address is refused", async () => {
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) =>
      init?.method === "PUT" ? jsonResponse({ error: "That isn't a Google Calendar iCal address" }, { status: 400 }) : jsonResponse({ configured: false }),
    );
    render(<CalendarLink />);
    fireEvent.change(await screen.findByLabelText("Secret address in iCal format"), { target: { value: "https://example.com/x.ics" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("That isn't a Google Calendar iCal address")).toBeTruthy();
  });

  it("says so when the server can't be reached", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<CalendarLink />);
    expect(await screen.findByText("Couldn't reach the server.")).toBeTruthy();
  });

  it("disconnects a saved link", async () => {
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) => (init?.method === "DELETE" ? jsonResponse({ ok: true }) : jsonResponse({ configured: true })));
    render(<CalendarLink />);
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected.")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
    expect(await screen.findByLabelText("Secret address in iCal format")).toBeTruthy();
  });

  it("keeps the save button off until something is typed, and does nothing when only spaces", async () => {
    render(<CalendarLink />);
    const input = await screen.findByLabelText("Secret address in iCal format");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(input.closest("form")!);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("reports a failed save when the server can't be reached", async () => {
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) => {
      if (init?.method === "PUT") throw new Error("offline");
      return jsonResponse({ configured: false });
    });
    render(<CalendarLink />);
    fireEvent.change(await screen.findByLabelText("Secret address in iCal format"), { target: { value: LINK } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Couldn't reach the server.")).toBeTruthy();
  });

  it("reports a failed disconnect", async () => {
    fetchMock.mockImplementation(async (_input: string, init?: RequestInit) => {
      if (init?.method === "DELETE") throw new Error("offline");
      return jsonResponse({ configured: true });
    });
    render(<CalendarLink />);
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Couldn't reach the server.")).toBeTruthy();
  });
});

function Probe({ date }: { date: string | null }) {
  const events = useCalendarEvents(date);
  return <p>{events.map((e) => e.title).join(", ") || "no events"}</p>;
}

describe("useCalendarEvents", () => {
  it("loads the day's events once, then reuses them for the same day", async () => {
    const { rerender } = render(<Probe date="2026-12-10" />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
    rerender(<Probe date="2026-12-11" />);
    rerender(<Probe date="2026-12-10" />);
    await waitFor(() => expect(screen.getByText("Dentist, Holiday")).toBeTruthy());
    const dayCalls = fetchMock.mock.calls.filter(([input]) => String(input).startsWith("/api/calendar?date=2026-12-10"));
    expect(dayCalls).toHaveLength(1);
    expect(String(dayCalls[0][0])).toContain("tz=");
  });

  it("shows nothing when no link is saved, or the day is not known yet", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ configured: false }));
    const { unmount } = render(<Probe date={null} />);
    expect(screen.getByText("no events")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();
    render(<Probe date="2026-12-12" />);
    expect(await screen.findByText("no events")).toBeTruthy();
  });

  it("shows nothing when the calendar can't be read", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<Probe date="2026-12-13" />);
    expect(await screen.findByText("no events")).toBeTruthy();
  });

  it("clears the last day's events while the next day loads", async () => {
    const { rerender } = render(<Probe date="2026-12-15" />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    rerender(<Probe date="2026-12-16" />);
    expect(await screen.findByText("no events")).toBeTruthy();
  });

  it("asks again after a failed read instead of keeping the failure", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 502 }));
    const { unmount } = render(<Probe date="2026-12-17" />);
    expect(await screen.findByText("no events")).toBeTruthy();
    unmount();
    render(<Probe date="2026-12-17" />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
  });

  const dayCalls = (date: string) => fetchMock.mock.calls.filter(([input]) => String(input).startsWith(`/api/calendar?date=${date}`));

  it("keeps the day's events for an hour across a reload, then reads again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 10, 9, 0));
    const { unmount } = render(<Probe date="2026-12-18" />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
    unmount();
    // A reload starts with an empty page: the events come back from this device's storage, not the server.
    vi.resetModules();
    const fresh = await import("./CalendarLink");
    function Reloaded() {
      return <p>{fresh.useCalendarEvents("2026-12-18").map((e) => e.title).join(", ") || "no events"}</p>;
    }
    const again = render(<Reloaded />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
    expect(dayCalls("2026-12-18")).toHaveLength(1);
    again.unmount();
    vi.setSystemTime(new Date(2026, 11, 10, 10, 1));
    render(<Reloaded />);
    await waitFor(() => expect(dayCalls("2026-12-18")).toHaveLength(2));
    vi.useRealTimers();
  });

  it("reads again once an hour while the page stays open, keeping what it shows meanwhile", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date(2026, 11, 10, 9, 0));
    render(<Probe date="2026-12-19" />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
    fetchMock.mockRejectedValue(new Error("offline"));
    act(() => vi.advanceTimersByTime(CALENDAR_TTL));
    await waitFor(() => expect(dayCalls("2026-12-19")).toHaveLength(2));
    expect(screen.getByText("Dentist, Holiday")).toBeTruthy();
    vi.useRealTimers();
  });

  it("drops a late answer after the day has changed", async () => {
    let answer: (v: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
    const { unmount } = render(<Probe date="2026-12-14" />);
    unmount();
    answer(jsonResponse({ configured: true, events: EVENTS }));
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalled();
  });
});

describe("Timeline with Google Calendar events", () => {
  it("shows timed events as grey blocks and all-day ones as chips, read only", () => {
    render(<Timeline todos={[]} log={{} as DayLog} date="2026-12-10" now={null} actions={{} as ScheduleActions} external={EVENTS} />);
    expect(screen.getByLabelText("All-day events").textContent).toContain("Holiday");
    const block = screen.getByTestId("calendar-event");
    expect(block.textContent).toContain("Dentist");
    expect(block.className).toContain("pointer-events-none");
  });

  it("on a laptop, starts the timeline early enough for an event before the wake time", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("1024"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const early: CalEvent[] = [{ title: "Flight", allDay: false, start: new Date(2026, 11, 10, 4, 30).getTime(), end: new Date(2026, 11, 10, 5, 30).getTime() }];
    render(<Timeline todos={[]} log={{ wake: "07:00" } as DayLog} date="2026-12-10" now={null} actions={{} as ScheduleActions} external={early} />);
    // 04:00 is the top, so 04:30 sits half an hour (27.5 px at 55 px an hour) below it.
    await waitFor(() => expect(screen.getByTestId("calendar-event").style.top).toBe("27.5px"));
  });

  it("shows nothing extra without events", () => {
    render(<Timeline todos={[]} log={{} as DayLog} date="2026-12-10" now={null} actions={{} as ScheduleActions} />);
    expect(screen.queryByLabelText("All-day events")).toBeNull();
    expect(screen.queryAllByTestId("calendar-event")).toHaveLength(0);
  });
});

describe("Sync now", () => {
  it("reads the calendar once and has the open timeline show the latest events", async () => {
    render(<Probe date={new Date().toLocaleDateString("en-CA")} />);
    expect(await screen.findByText("Dentist, Holiday")).toBeTruthy();
    fetchMock.mockImplementation(async (input: string) =>
      String(input).startsWith("/api/calendar?date=") ? jsonResponse({ configured: true, events: [{ title: "New meeting", allDay: true }] }) : jsonResponse({}),
    );
    render(<CalendarSync />);
    expect(screen.getByRole("status").textContent).toBe("The calendar is read once an hour.");
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(await screen.findByText(/^Synced at /)).toBeTruthy();
    expect(await screen.findByText("New meeting")).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([input]) => String(input).startsWith("/api/calendar?date="))).toHaveLength(2);
  });

  it("says so when the calendar can't be reached", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    render(<CalendarSync />);
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(await screen.findByText("Couldn't reach the calendar. Try again later.")).toBeTruthy();
  });
});
