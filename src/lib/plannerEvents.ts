// Countdown events (pure): when an event next falls, and which to show on Today. Stored in planner-settings
// (see PlannerEvent in plannerSettings.ts).

export type PlannerEvent = { id: string; name: string; date: string; emoji?: string; yearly?: boolean }; // date: YYYY-MM-DD

export const UPCOMING_DAYS = 30;
export const UPCOMING_MAX = 3;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// The event's month and day in `year`; 29 Feb falls on 28 Feb in other years.
const inYear = (date: string, year: number) => {
  const md = date.slice(5);
  return `${year}-${md === "02-29" && !isLeap(year) ? "02-28" : md}`;
};

// Days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier.
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8))) / 86_400_000);
}

// The next day the event falls on, on or after `today`; a one-off keeps its date even once past. A yearly
// event starts on its own date and then comes round each year.
export function nextDate(e: PlannerEvent, today: string): string {
  if (!e.yearly || e.date >= today) return e.date;
  const year = +today.slice(0, 4);
  const thisYear = inYear(e.date, year);
  return thisYear >= today ? thisYear : inYear(e.date, year + 1);
}

export const isPast = (e: PlannerEvent, today: string) => !e.yearly && e.date < today;

export type Upcoming = { event: PlannerEvent; date: string; days: number };

// Every event still to come, soonest first (ties by name).
export function upcoming(events: PlannerEvent[], today: string): Upcoming[] {
  return events
    .filter((e) => !isPast(e, today))
    .map((event) => {
      const date = nextDate(event, today);
      return { event, date, days: daysBetween(today, date) };
    })
    .sort((a, b) => a.days - b.days || a.event.name.localeCompare(b.event.name));
}

// What Today shows: events falling today, and the next few within UPCOMING_DAYS.
export function forToday(events: PlannerEvent[], today: string): { today: Upcoming[]; soon: Upcoming[] } {
  const all = upcoming(events, today);
  return { today: all.filter((u) => u.days === 0), soon: all.filter((u) => u.days > 0 && u.days <= UPCOMING_DAYS).slice(0, UPCOMING_MAX) };
}

